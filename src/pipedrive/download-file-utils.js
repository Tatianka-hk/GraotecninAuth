import { getCustomFieldValue, getOptionLabel } from "./utils.js";

import {
    PIPEDRIVE_FIELDS,
    TO_DOWNLOAD_STATUS,
    TO_DOWNLOAD_FIELD,
    ALLOWED_FERIAS,
    FERIA_FIELD,
    ROOM_MAPPING,
    DOCUMENT_MAPPING,
} from "./static.js";

import { downloadPandaDocPdf } from "../panda-doc/utils.js";
import { uploadPdfToGoogleDrive } from "../googleDrive/utils.js";

export const validateWebhookPayload = async (meta, data, previous) => {
    if (meta?.action !== "change") {
        return false;
    }
    const dealId = data?.id ?? meta?.entity_id;

    if (!dealId) {
        console.log("[PANDADOC] Deal ID missing");
        return false;
    }

    // Validate download status
    const fieldDownloadKey = PIPEDRIVE_FIELDS[TO_DOWNLOAD_FIELD];

    if (!fieldDownloadKey) {
        console.log("[PANDADOC] Field key missing");
        return false;
    }

    const fieldDownloadOptionId =
        data.custom_fields?.[PIPEDRIVE_FIELDS[TO_DOWNLOAD_FIELD]].id;
    console.log(fieldDownloadOptionId);
    const status = await getOptionLabel(
        fieldDownloadKey,
        fieldDownloadOptionId
    );

    if (!status || status !== TO_DOWNLOAD_STATUS) {
        console.log("[PANDADOC] Field value not correct");
        return false;
    }

    // Check that the download field was changed
    const previousValue =
        previous.custom_fields?.[PIPEDRIVE_FIELDS[TO_DOWNLOAD_FIELD]].id ||
        null;

    if (previousValue === undefined) {
        console.log("[PANDADOC] Download field was not changed");
        return true;
    }

    const previousStatus = await getOptionLabel(
        fieldDownloadKey,
        previousValue
    );

    if (previousStatus === TO_DOWNLOAD_STATUS) {
        console.log("[PANDADOC] Download already requested");
        return false;
    }
    //Validate feria

    const feriaFieldKey = PIPEDRIVE_FIELDS[FERIA_FIELD];
    const feriaOptionId = data.custom_fields?.[feriaFieldKey].id;
    const feria = await getOptionLabel(feriaFieldKey, feriaOptionId);

    if (!feria || !ALLOWED_FERIAS.has(feria)) {
        console.log("[PANDADOC] Feria not allowed");
        return false;
    }

    return true;
};

export const setDocumentDownloadStatus = async (dealId, statusOptionId) => {
    const fieldKey = PIPEDRIVE_FIELDS[TO_DOWNLOAD_FIELD];

    if (!dealId || !fieldKey) {
        throw new Error("Missing dealId or fieldKey");
    }

    const response = await fetch(
        `https://api.pipedrive.com/v1/deals/${dealId}`,
        {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                "x-api-token": process.env.PIPEDRIVE_API_TOKEN,
            },
            body: JSON.stringify({
                [fieldKey]: statusOptionId,
            }),
        }
    );

    const result = await response.json();

    if (!response.ok || result.success === false) {
        throw new Error(
            `Failed to update download status: ${JSON.stringify(result)}`
        );
    }

    console.log(`[PANDADOC] Deal ${dealId}: ${statusOptionId}`);

    return result.data;
};

// export const getDealFileNamesInPipedrive = async (dealId) => {
//     if (!dealId) {
//         throw new Error("Missing dealId");
//     }

//     const apiBaseUrl = (
//         process.env.PIPEDRIVE_API_BASE_URL || "https://api.pipedrive.com/v1"
//     ).replace(/\/$/, "");

//     const files = [];
//     const limit = 100;
//     let start = 0;
//     let hasMore = true;

//     while (hasMore) {
//         const response = await fetch(
//             `${apiBaseUrl}/deals/${dealId}/files?start=${start}&limit=${limit}`,
//             {
//                 headers: {
//                     "x-api-token": process.env.PIPEDRIVE_API_TOKEN,
//                     Accept: "application/json",
//                 },
//             }
//         );

//         const result = await response.json();

//         if (!response.ok || result.success === false) {
//             throw new Error(
//                 `Failed to get deal files: ${JSON.stringify(result)}`
//             );
//         }

//         files.push(
//             ...(result.data || []).map((file) => ({
//                 id: file.id,
//                 name: file.name,
//             }))
//         );

//         hasMore =
//             result.additional_data?.pagination?.more_items_in_collection ===
//             true;
//         start = result.additional_data?.pagination?.next_start ?? start + limit;
//     }

//     console.log(`[PIPEDRIVE] Found ${files.length} files for deal ${dealId}`);

//     return files;
// };

export const getDealFileNamesInPipedrive = async (dealId, deal) => {
    if (!dealId) {
        throw new Error("Missing dealId");
    }

    // 2. Resolve Pipedrive option labels

    const structures = await getFieldLabels("Complex Structures", deal);
    const roomTypes = await getFieldLabels("Tipo Sala Total", deal);

    // 3. Determine required documents
    const requiredDocuments = new Set();

    for (const structure of structures) {
        for (const suffix of DOCUMENT_MAPPING[structure] || []) {
            requiredDocuments.add(suffix);
        }
    }

    for (const roomType of roomTypes) {
        for (const suffix of ROOM_MAPPING[roomType] || []) {
            requiredDocuments.add(suffix);
        }
    }

    // 4. Calculate PEM for Double Deck
    let pem = null;

    if (structures.includes("Double Deck")) {
        const superficieValue = getCustomFieldValue(
            deal,
            PIPEDRIVE_FIELDS["DD Superficie"]
        );

        const superficie = Number(
            String(superficieValue ?? "")
                .replace(/\s/g, "")
                .replace(",", ".")
        );

        if (!superficieValue || !Number.isFinite(superficie)) {
            throw new Error("Invalid DD Superficie for PEM calculation");
        }

        pem = superficie * 641 * 0.224;
    }

    // 5. Get all files attached to the deal
    const files = [];
    const limit = 100;
    let start = 0;
    let hasMore = true;

    while (hasMore) {
        const result = await request(
            `/deals/${dealId}/files?start=${start}&limit=${limit}`
        );

        files.push(...(result.data || []));

        const pagination = result.additional_data?.pagination;

        hasMore = pagination?.more_items_in_collection === true;
        start = pagination?.next_start ?? start + limit;
    }

    console.log(`[PIPEDRIVE] Found ${files.length} files for deal ${dealId}`);

    // 6. Match file names against required suffixes
    const matchedFiles = [];
    const missingDocuments = [];

    for (const suffix of requiredDocuments) {
        const matches = files.filter((file) =>
            file.name?.toUpperCase().includes(suffix.toUpperCase())
        );

        if (matches.length > 0) {
            for (const file of matches) {
                matchedFiles.push({
                    id: file.id,
                    name: file.name,
                    documentType: suffix,
                });
            }
        } else {
            missingDocuments.push(suffix);
        }
    }

    console.log(`[PIPEDRIVE] Deal ${dealId}`, {
        structures,
        roomTypes,
        requiredDocuments: [...requiredDocuments],

        found: matchedFiles.length,
        // missing: missingDocuments,
        pem,
    });

    return matchedFiles;
};

const getFieldLabels = async (fieldName, deal) => {
    const fieldKey = PIPEDRIVE_FIELDS[fieldName];
    if (!fieldKey) return [];

    const value = getCustomFieldValue(deal, fieldKey);
    if (value == null || value === "") return [];

    const ids = (Array.isArray(value) ? value : String(value).split(","))
        .map((id) => String(id).trim())
        .filter(Boolean);

    const labels = await Promise.all(
        ids.map((id) => getOptionLabel(fieldKey, id))
    );

    return labels.filter(Boolean);
};

const apiBaseUrl = (
    process.env.PIPEDRIVE_API_BASE_URL || "https://api.pipedrive.com/v1"
).replace(/\/$/, "");

const apiToken = process.env.PIPEDRIVE_API_TOKEN;

const request = async (path) => {
    const response = await fetch(`${apiBaseUrl}${path}`, {
        headers: {
            "x-api-token": apiToken,
            Accept: "application/json",
        },
    });

    const result = await response.json();

    if (!response.ok || result.success === false) {
        throw new Error(`Pipedrive API error: ${JSON.stringify(result)}`);
    }

    return result;
};

export const transferPandaDocDocuments = async (documents, folderId) => {
    if (!Array.isArray(documents) || !documents.length) {
        throw new Error("No PandaDoc documents to transfer");
    }

    const uploadedFiles = [];
    const errors = [];

    for (const document of documents) {
        try {
            console.log(`[PANDADOC] Processing: ${document.name}`);

            const pdfBuffer = await downloadPandaDocPdf(
                document.id,
                document.status
            );

            const documentName =
                document.name?.replace(/\.pdf$/i, "") || "undefined";

            const fileName = `${documentName}.pdf`;

            const file = await uploadPdfToGoogleDrive(
                pdfBuffer,
                fileName,
                folderId
            );

            uploadedFiles.push({
                documentId: document.id,
                fileId: file.id,
                name: file.name,
                url: file.webViewLink,
            });
        } catch (error) {
            console.error(`[PANDADOC] Failed: ${document.name}`, error);

            errors.push({
                documentId: document.id,
                name: document.name,
                error: error.message,
            });
        }
    }

    return {
        success: errors.length === 0,
        uploadedFiles,
        errors,
    };
};
