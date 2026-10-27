import { pandaDocRequest } from "./integrations.js";

export const downloadPandaDocPdf = async (documentId, status) => {
    if (!documentId) {
        throw new Error("Missing PandaDoc document ID");
    }

    const apiBaseUrl = (
        process.env.PANDADOC_API_BASE_URL ||
        "https://api.pandadoc.com/public/v1"
    ).replace(/\/$/, "");

    const isCompleted = status === "document.completed";

    const endpoint = "download"; //isCompleted ? "download-protected" :

    // const url = new URL(
    //     `https://api.pandadoc.com/public/v1/documents/${documentId}/download`
    //   );
    // url.searchParams.set("watermark_opacity", "0");

    const response = await fetch(
        `${apiBaseUrl}/documents/${encodeURIComponent(documentId)}/${endpoint}`,
        {
            headers: {
                Authorization: `API-Key ${process.env.PANDADOC_API_KEY}`,
                Accept: "application/pdf",
            },
        }
    );

    if (response.status === 202) {
        throw new Error(`PandaDoc PDF not ready yet: ${documentId}`);
    }

    if (!response.ok) {
        throw new Error(
            `PandaDoc download failed (${
                response.status
            }): ${await response.text()}`
        );
    }

    const contentType = response.headers.get("content-type");

    if (!contentType?.includes("application/pdf")) {
        throw new Error(`Unexpected PandaDoc response type: ${contentType}`);
    }

    const buffer = Buffer.from(await response.arrayBuffer());

    console.log(`[PANDADOC] PDF downloaded: ${documentId}`);

    return buffer;
};

export const searchPandaDocTemplates = async (query) => {
    if (typeof query !== "string" || !query.trim()) {
        throw new Error("Missing template search query");
    }

    const templates = [];
    const count = 100;
    let page = 1;

    while (true) {
        const params = new URLSearchParams({
            q: query.trim(),
            count: String(count),
            page: String(page),
        });

        const result = await pandaDocRequest(`/templates?${params.toString()}`);

        const items = result.results ?? [];

        if (!Array.isArray(items)) {
            throw new Error("Invalid PandaDoc templates response");
        }

        templates.push(
            ...items.map((template) => ({
                id: template.id,
                name: template.name,
                date_created: template.date_created,
                date_modified: template.date_modified,
            }))
        );

        if (items.length < count) {
            break;
        }

        page++;
    }

    console.log(
        `[PANDADOC] Found ${templates.length} templates for "${query}"`
    );

    return templates;
};
