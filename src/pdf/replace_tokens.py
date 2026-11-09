
import sys
import json
import re
from collections import defaultdict

import pymupdf


TOKEN_RE = re.compile(r"\[[A-Za-z_][A-Za-z0-9_.]*\]")

# Білий колір для очищення області токена
WHITE = (1, 1, 1)
BLACK = (0, 0, 0)


def normalize_values(values):
    """Normalize JSON keys to [Token.Name]."""
    result = {}

    for key, value in values.items():
        key = str(key).strip()

        if not (key.startswith("[") and key.endswith("]")):
            key = f"[{key.strip('[]')}]"

        result[key] = "" if value is None else str(value)

    return result


def get_page_lines(page):
    """Extract text lines, spans and individual characters."""
    raw = page.get_text("rawdict", sort=True)
    lines = []

    for block_index, block in enumerate(raw["blocks"]):
        if "lines" not in block:
            continue

        for line_index, line in enumerate(block["lines"]):
            chars = []
            sizes = []

            for span in line["spans"]:
                for char in span["chars"]:
                    chars.append({
                        "c": char["c"],
                        "rect": pymupdf.Rect(char["bbox"]),
                        "size": span["size"],
                    })
                    sizes.append(span["size"])

            if chars:
                lines.append({
                    "block": block_index,
                    "line": line_index,
                    "chars": chars,
                    "text": "".join(c["c"] for c in chars),
                })

    return lines

def find_page_tokens(page, expected_tokens):
    raw = page.get_text("rawdict", sort=False)
    lines = []

    for block in raw["blocks"]:
        if "lines" not in block:
            continue

        for line in block["lines"]:
            chars = []

            for span in line["spans"]:
                for char in span["chars"]:
                    chars.append({
                        "c": char["c"],
                        "rect": pymupdf.Rect(char["bbox"]),
                        "size": span["size"],
                    })

            if chars:
                lines.append(chars)

    # Перевіряємо токени всередині кожного рядка
    # та між вертикально сусідніми рядками.
    sequences = []

    for i, line in enumerate(lines):
        sequences.append(line)

        combined = list(line)
        previous_rect = line[-1]["rect"]

        for next_line in lines[i + 1:i + 4]:
            next_rect = next_line[0]["rect"]

            # Перенесення має бути поруч вертикально
            if not (
                0 <= next_rect.y0 - previous_rect.y0 <= 35
                and abs(next_rect.x0 - line[0]["rect"].x0) <= 25
            ):
                break

            combined.extend(next_line)
            sequences.append(list(combined))
            previous_rect = next_rect

    results = []
    seen = set()

    for sequence in sequences:
        text = "".join(c["c"] for c in sequence)

        for token in expected_tokens:
            start = 0

            while True:
                position = text.find(token, start)

                if position == -1:
                    break

                token_chars = sequence[
                    position:position + len(token)
                ]

                signature = (
                    token,
                    round(token_chars[0]["rect"].x0, 2),
                    round(token_chars[0]["rect"].y0, 2),
                )

                if signature not in seen:
                    seen.add(signature)
                    results.append({
                        "token": token,
                        "chars": token_chars,
                    })

                start = position + len(token)

    return results

def get_line_rectangles(chars):
    """
    Group token characters by their visual line
    and return one rectangle per line.
    """
    groups = defaultdict(list)

    for char in chars:
        rect = char["rect"]

        # Characters on the same visual line have
        # approximately the same vertical position.
        key = round(rect.y0 / 3) * 3
        groups[key].append(rect)

    rectangles = []

    for rects in groups.values():
        merged = pymupdf.Rect(rects[0])

        for rect in rects[1:]:
            merged |= rect

        rectangles.append(merged)

    return rectangles


def insert_replacement(page, token_chars, value):
    if not value:
        return

    first = token_chars[0]
    rect = first["rect"]

    original_size = first["size"]

    x = rect.x0
    baseline = rect.y1 - original_size * 0.2

    fontsize = min(original_size, 10)

    # Використовуємо Unicode-шрифт
    font = pymupdf.Font("cjk")

    available_width = max(
        10,
        page.rect.width - x - 10
    )

    while fontsize > 4:
        width = font.text_length(
            value,
            fontsize=fontsize
        )

        if width <= available_width:
            break

        fontsize -= 0.5

    page.insert_font(
        fontname="unicode",
        fontbuffer=font.buffer
    )

    page.insert_text(
        (x, baseline),
        value,
        fontsize=fontsize,
        fontname="unicode",
        color=BLACK,
        overlay=True
    )

def replace_tokens(input_path, output_path, values):
    values = normalize_values(values)

    doc = pymupdf.open(input_path)

    used_tokens = set()
    detected_tokens = set()
    unresolved_tokens = set()
    total_replacements = 0

    try:
        # First pass: validate all detected tokens.
        page_matches = []

        for page_index, page in enumerate(doc):
            matches = find_page_tokens(page, values.keys())
            page_matches.append(matches)

            for match in matches:
                detected_tokens.add(match["token"])

        print(
            "[PDF] Detected tokens:",
            sorted(detected_tokens),
            flush=True,
        )

        unresolved_tokens = detected_tokens - set(values.keys())

        if unresolved_tokens:
            raise ValueError(
                "Tokens without values: "
                + ", ".join(sorted(unresolved_tokens))
            )

        if not detected_tokens:
            raise ValueError(
                "No tokens detected in PDF. "
                "Check whether the PDF contains selectable text."
            )

        # Second pass: replace tokens.
        for page_index, page in enumerate(doc):
            matches = page_matches[page_index]
            replacements = []

            for match in matches:
                token = match["token"]

                if token not in values:
                    continue

                token_chars = match["chars"]
                rects = get_line_rectangles(token_chars)

                replacements.append({
                    "token": token,
                    "chars": token_chars,
                    "value": values[token],
                })

                # Redact only token character regions.
                for rect in rects:
                    page.add_redact_annot(
                        rect,
                        fill=False,
                        cross_out=False,
                    )

                used_tokens.add(token)
                total_replacements += 1

            if not replacements:
                continue

            # Preserve page images and vector drawings.
            page.apply_redactions(
                images=0,
                graphics=0,
                text=0,
            )

            for replacement in replacements:
                insert_replacement(
                    page,
                    replacement["chars"],
                    replacement["value"],
                )

        unused_values = set(values.keys()) - used_tokens

        if unused_values:
            print(
                "[PDF] Unused JSON values:",
                sorted(unused_values),
                flush=True,
            )

        print(
            f"[PDF] Total replacements: {total_replacements}",
            flush=True,
        )

        # Save to a new PDF.
        doc.save(
            output_path,
            garbage=4,
            deflate=True,
        )

        print(
            f"[PDF] Generated: {output_path}",
            flush=True,
        )

    finally:
        doc.close()


if __name__ == "__main__":
    if len(sys.argv) != 4:
        print(
            "Usage: python replace_tokens.py "
            "<input.pdf> <output.pdf> <tokens.json>",
            file=sys.stderr,
        )
        sys.exit(1)

    input_path = sys.argv[1]
    output_path = sys.argv[2]
    tokens_path = sys.argv[3]

    with open(tokens_path, "r", encoding="utf-8") as f:
        values = json.load(f)

    replace_tokens(input_path, output_path, values)
