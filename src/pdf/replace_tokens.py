
import sys
import json
import re
import os
from pathlib import Path

import pymupdf


TOKEN_RE = re.compile(r"\[[A-Za-z_][A-Za-z0-9_.]*\]")

BLACK = (0, 0, 0)
MIN_FONT_SIZE = 7

FONT_CANDIDATES = [
    os.environ.get("PDF_FONT_PATH", ""),
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf",
    "C:/Windows/Fonts/arial.ttf",
]


def find_font():
    for path in FONT_CANDIDATES:
        if path and Path(path).is_file():
            return path

    raise FileNotFoundError(
        "No Unicode font found. Install fonts-dejavu-core "
        "or configure PDF_FONT_PATH."
    )


def normalize_values(values):
    result = {}

    for key, value in values.items():
        key = str(key).strip()

        if not (key.startswith("[") and key.endswith("]")):
            key = f"[{key.strip('[]')}]"

        result[key] = "" if value is None else str(value)

    return result


def get_block_lines(block):
    lines = []

    for line in block.get("lines", []):
        spans = line.get("spans", [])

        if not spans:
            continue

        text = "".join(span.get("text", "") for span in spans)

        if text.strip():
            lines.append({
                "text": text,
                "rect": pymupdf.Rect(line["bbox"]),
                "spans": spans,
            })

    return lines


def get_block_text(lines, is_paragraph):
    texts = [line["text"] for line in lines]

    if is_paragraph:
        return " ".join(text.strip() for text in texts)

    return "\n".join(texts)


def replace_values(text, values):
    def substitute(match):
        token = match.group(0)
        return values.get(token, token)

    return TOKEN_RE.sub(substitute, text)


def get_original_font_size(lines):
    sizes = []

    for line in lines:
        for span in line["spans"]:
            if span.get("text", "").strip():
                sizes.append(float(span["size"]))

    if not sizes:
        return 10

    # Most common original font size
    rounded = [round(size, 1) for size in sizes]

    return max(
        set(rounded),
        key=rounded.count
    )


def get_original_color(lines):
    colors = []

    for line in lines:
        for span in line["spans"]:
            if span.get("text", "").strip():
                colors.append(span.get("color", 0))

    if not colors:
        return BLACK

    integer = max(set(colors), key=colors.count)

    return (
        ((integer >> 16) & 255) / 255,
        ((integer >> 8) & 255) / 255,
        (integer & 255) / 255,
    )


def is_paragraph_block(lines, block_rect, page):
    if len(lines) < 2:
        return False

    # Wide blocks are treated as flowing paragraphs.
    if block_rect.width >= page.rect.width * 0.52:
        return True

    return False


def get_available_rect(page, block, all_blocks, is_paragraph):
    rect = pymupdf.Rect(block["bbox"])

    left = rect.x0
    top = rect.y0

    margin_right = max(20, page.rect.width * 0.05)

    if is_paragraph:
        right = page.rect.width - margin_right
    else:
        right = page.rect.width - margin_right

        # Avoid text belonging to another column
        # on the same horizontal row.
        for other in all_blocks:
            if other is block or "lines" not in other:
                continue

            other_rect = pymupdf.Rect(other["bbox"])

            vertically_overlaps = (
                other_rect.y0 < rect.y1
                and other_rect.y1 > rect.y0
            )

            if (
                vertically_overlaps
                and other_rect.x0 > rect.x1
            ):
                right = min(right, other_rect.x0 - 5)

    right = max(right, rect.x1 + 2)

    # Find next text block below the current block
    bottom = page.rect.height - 20

    for other in all_blocks:
        if other is block or "lines" not in other:
            continue

        other_rect = pymupdf.Rect(other["bbox"])

        horizontally_overlaps = (
            other_rect.x0 < right
            and other_rect.x1 > left
        )

        if (
            horizontally_overlaps
            and other_rect.y0 >= rect.y1 - 0.5
        ):
            bottom = min(bottom, other_rect.y0 - 2)

    # Keep at least the original block's height.
    bottom = max(bottom, rect.y1 + 2)

    return pymupdf.Rect(
        left,
        top,
        right,
        bottom
    )


def fit_text(page, rect, text, font_name, original_size,
             color, align, is_paragraph):
    fontsize = original_size

    while fontsize >= MIN_FONT_SIZE:
        # insert_textbox returns negative when text
        # does not fit in the rectangle.
        result = page.insert_textbox(
            rect,
            text,
            fontname=font_name,
            fontsize=fontsize,
            color=color,
            align=align,
            lineheight=1.12 if is_paragraph else 1.0,
            overlay=True,
        )

        if result >= 0:
            return fontsize

        fontsize -= 0.25

    raise ValueError(
        f"Replacement text does not fit: {text[:100]!r}. "
        f"Available rectangle: {rect}"
    )


def prepare_replacements(page, values):
    raw = page.get_text("dict", sort=False)
    blocks = raw["blocks"]

    replacements = []

    for block in blocks:
        if "lines" not in block:
            continue

        lines = get_block_lines(block)

        if not lines:
            continue

        block_rect = pymupdf.Rect(block["bbox"])

        paragraph = is_paragraph_block(
            lines,
            block_rect,
            page
        )

        original_text = get_block_text(
            lines,
            paragraph
        )

        tokens = TOKEN_RE.findall(original_text)

        if not tokens:
            continue

        matched = [t for t in tokens if t in values]

        if not matched:
            continue

        missing = [t for t in tokens if t not in values]

        if missing:
            raise ValueError(
                "Missing token values: " + ", ".join(sorted(set(missing)))
            )

        new_text = replace_values(original_text, values)

        original_size = get_original_font_size(lines)
        original_color = get_original_color(lines)

        target_rect = get_available_rect(
            page,
            block,
            blocks,
            paragraph
        )

        replacements.append({
            "original_rect": block_rect,
            "target_rect": target_rect,
            "text": new_text,
            "fontsize": original_size,
            "color": original_color,
            "paragraph": paragraph,
            "tokens": tokens,
        })

    return replacements


def replace_tokens(input_path, output_path, values):
    values = normalize_values(values)

    font_path = find_font()

    doc = pymupdf.open(input_path)

    used_tokens = set()
    total_replacements = 0

    try:
        for page_number, page in enumerate(doc, start=1):

            replacements = prepare_replacements(page, values)

            if not replacements:
                continue

            # Register Unicode-compatible font
            font_name = "ReplacementUnicode"

            page.insert_font(
                fontname=font_name,
                fontfile=font_path
            )

            # Remove complete original text blocks.
            for item in replacements:
                rect = pymupdf.Rect(item["original_rect"])

                # Small padding avoids leftover glyphs.
                rect.x0 -= 0.3
                rect.y0 -= 0.3
                rect.x1 += 0.3
                rect.y1 += 0.3

                page.add_redact_annot(
                    rect,
                    fill=False,
                    cross_out=False
                )

            # Keep images and vector elements.
            page.apply_redactions(
                images=0,
                graphics=0,
                text=0
            )

            # Restore text with new values and layout.
            for item in replacements:
                align = (
                    pymupdf.TEXT_ALIGN_JUSTIFY
                    if item["paragraph"]
                    else pymupdf.TEXT_ALIGN_LEFT
                )

                fontsize = fit_text(
                    page=page,
                    rect=item["target_rect"],
                    text=item["text"],
                    font_name=font_name,
                    original_size=item["fontsize"],
                    color=item["color"],
                    align=align,
                    is_paragraph=item["paragraph"],
                )

                used_tokens.update(item["tokens"])
                total_replacements += len(item["tokens"])

                print(
                    f"[PDF] Page {page_number}: "
                    f"replaced {item['tokens']} "
                    f"(font {item['fontsize']} -> {fontsize})",
                    flush=True
                )

        if not total_replacements:
            raise ValueError(
                "No tokens replaced. Check that the PDF "
                "contains selectable text and matching tokens."
            )

        unused = set(values) - used_tokens

        if unused:
            print(
                "[PDF] Unused values:",
                sorted(unused),
                flush=True
            )

        doc.save(
            output_path,
            garbage=4,
            deflate=True
        )

        print(
            f"[PDF] Total replacements: {total_replacements}",
            flush=True
        )

        print(
            f"[PDF] Generated: {output_path}",
            flush=True
        )

    finally:
        doc.close()


if __name__ == "__main__":
    if len(sys.argv) != 4:
        print(
            "Usage: python replace_tokens.py "
            "<input.pdf> <output.pdf> <tokens.json>",
            file=sys.stderr
        )
        sys.exit(1)

    input_path = sys.argv[1]
    output_path = sys.argv[2]
    tokens_path = sys.argv[3]

    with open(tokens_path, "r", encoding="utf-8") as file:
        values = json.load(file)

    replace_tokens(
        input_path,
        output_path,
        values
    )
