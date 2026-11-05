import { execFile } from "node:child_process";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const scriptPath = fileURLToPath(
    new URL("./replace_tokens.py", import.meta.url)
);

export async function createPdfFromTemplate(pdfBuffer, tokenValues) {
    if (!pdfBuffer || !Object.keys(tokenValues ?? {}).length) {
        throw new Error("Missing PDF or token values");
    }

    const workDir = await mkdtemp(path.join(tmpdir(), "pipedrive-pdf-"));

    const inputPath = path.join(workDir, "template.pdf");
    const outputPath = path.join(workDir, "completed.pdf");
    const valuesPath = path.join(workDir, "tokens.json");

    try {
        await Promise.all([
            writeFile(inputPath, pdfBuffer),
            writeFile(valuesPath, JSON.stringify(tokenValues), "utf8"),
        ]);

        const python = process.env.PYTHON_BIN || "python";

        await execFileAsync(
            python,
            [scriptPath, inputPath, outputPath, valuesPath],
            {
                windowsHide: true,
                timeout: 60000,
                maxBuffer: 1024 * 1024,
                env: process.env,
            }
        );

        return await readFile(outputPath);
    } catch (err) {
        throw new Error(
            `[PDF] Token replacement failed: ${err.stderr || err.message}`,
            { cause: err }
        );
    } finally {
        await rm(workDir, {
            recursive: true,
            force: true,
        });
    }
}
