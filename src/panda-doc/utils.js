import { pandaDocRequest } from "./integrations.js";

export const searchInPandaDocDocuments = async (query) => {
    if (!query?.trim()) {
        throw new Error("Missing document search query");
    }

    const params = new URLSearchParams({
        q: query.trim(),
        count: "100",
        page: "1",
    });

    const result = await pandaDocRequest(`/documents?${params.toString()}`);

    return {
        documents: (result.results || []).map((doc) => ({
            id: doc.id,
            name: doc.name,
            status: doc.status,
            date_created: doc.date_created,
        })),
        total: result.count ?? 0,
        next: result.next ?? null,
    };
};

export const downloadPandaDocPdf = async (documentId, status) => {
    if (!documentId) {
        throw new Error("Missing PandaDoc document ID");
    }

    const apiBaseUrl = (
        process.env.PANDADOC_API_BASE_URL ||
        "https://api.pandadoc.com/public/v1"
    ).replace(/\/$/, "");

    const isCompleted = status === "document.completed";

    const endpoint = isCompleted ? "download-protected" : "download";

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

export const getDealDocumentsInPandaDoc = async (dealId) => {
    if (!dealId) {
        throw new Error("Missing dealId");
    }

    const params = new URLSearchParams({
        entity_id: String(dealId),
        entity_type: "deal",
        provider: "pipedrive",
    });

    const result = await pandaDocRequest(
        `/documents/linked-objects?${params.toString()}`
    );

    const documents = Array.isArray(result) ? result : result.results ?? [];

    console.log(
        `[PANDADOC] Found ${documents.length} documents for deal ${dealId}`
    );

    // Get document details to retrieve the name
    const documentsWithNames = await Promise.all(
        documents.map(async (doc) => {
            const details = await pandaDocRequest(
                `/documents/${encodeURIComponent(doc.id)}/details`
            );

            if (!details.name) {
                throw new Error(`Document name missing: ${doc.id}`);
            }

            return {
                id: doc.id,
                name: details.name,
                status: details.status ?? doc.status,
                date_created: doc.date_created,
                template_id: doc.template_id,
            };
        })
    );

    console.log(`[PANDADOC] Documents with names:`, documentsWithNames);

    return documentsWithNames;
};
