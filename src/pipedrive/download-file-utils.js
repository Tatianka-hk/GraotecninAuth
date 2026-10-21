import { getCustomFieldValue, getOptionLabel } from "./utils.js";

import {
    PIPEDRIVE_FIELDS,
    CS_GENERATED_STAGE_ID,
    ALLOWED_FERIAS,
    FERIA_FIELD,
    ROOM_MAPPING,
    DOCUMENT_MAPPING,
} from "./static.js";

import { downloadPandaDocPdf } from "../panda-doc/utils.js";
import {
    uploadPdfToGoogleDrive,
    findGoogleDriveFolder,
    debugGoogleDrive,
} from "../googleDrive/utils.js";

export const validateWebhookPayload = async (meta, data, previous) => {
    if (meta?.action !== "change") {
        return false;
    }

    const dealId = data?.id ?? meta?.entity_id;

    if (!dealId) {
        console.log("[PANDADOC] Deal ID missing");
        return false;
    }

    // Validate stage configuration
    if (
        !Number.isInteger(CS_GENERATED_STAGE_ID) ||
        CS_GENERATED_STAGE_ID <= 0
    ) {
        throw new Error("Invalid CS_GENERATED_STAGE_ID");
    }

    // Validate current stage
    const currentStageId = data?.stage_id;

    if (Number(currentStageId) !== CS_GENERATED_STAGE_ID) {
        console.log("[PANDADOC] Deal is not in CS Created");
        return false;
    }

    // Check that the stage was actually changed
    const previousStageId = previous?.stage_id;

    if (previousStageId == null) {
        console.log("[PANDADOC] Stage was not changed");
        return false;
    }

    if (Number(previousStageId) === CS_GENERATED_STAGE_ID) {
        console.log("[PANDADOC] Deal already in CS Created");
        return false;
    }

    // Validate feria
    const feriaFieldKey = PIPEDRIVE_FIELDS[FERIA_FIELD];

    if (!feriaFieldKey) {
        console.log("[PANDADOC] Feria field key missing");
        return false;
    }

    const feriaOptionId = data?.custom_fields?.[feriaFieldKey]?.id;

    if (feriaOptionId == null) {
        console.log("[PANDADOC] Feria option missing");
        return false;
    }

    const feria = await getOptionLabel(feriaFieldKey, feriaOptionId);

    if (!feria || !ALLOWED_FERIAS.has(feria)) {
        console.log("[PANDADOC] Feria not allowed:", feria);
        return false;
    }

    console.log(
        `[PANDADOC] Deal ${dealId} moved to CS Created. Feria: ${feria}`
    );

    return feria;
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

const FERIA_FOLDERS = {
    ICE: "ICE / IGBA 27",
    IGBA: "ICE / IGBA 27",
    ISE: "ISE 27",
    MWC: "MWC 27",
    "4YFN": "4YFN 27",
};

export const transferPandaDocDocuments = async (documents, folderId, feria) => {
    await debugGoogleDrive(folderId);
    if (!Array.isArray(documents) || !documents.length) {
        throw new Error("No PandaDoc documents to transfer");
    }
    console.log(`[PANDADOC] feria: ${feria} documents`);

    if (!feria) {
        throw new Error("Missing feria");
    }

    const folderName = FERIA_FOLDERS[feria];

    if (!folderName) {
        throw new Error(`Unsupported feria: ${feria}`);
    }

    // Find target folder inside Para visar 2027
    const targetFolderId = await findGoogleDriveFolder(folderId, folderName);

    console.log(`[GOOGLE DRIVE] Feria: ${feria}, Folder: ${folderName}`);

    const uploadedFiles = [];
    const errors = [];

    for (const document of documents) {
        try {
            console.log(`[PANDADOC] Document: ${document.id}`);
            console.log(`[PANDADOC] Processing: ${document.name}`);
            console.log(document);

            if (!document.id) {
                throw new Error("Missing document ID");
            }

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
                targetFolderId
            );

            uploadedFiles.push({
                documentId: document.id,
                fileId: file.id,
                name: file.name,
                url: file.webViewLink,
                feria,
                folder: folderName,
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
        feria,
        folder: folderName,
        uploadedFiles,
        errors,
    };
};

export const moveDealToStage = async (dealId, stageId) => {
    if (!dealId || !stageId) {
        throw new Error("Missing dealId or stageId");
    }

    const apiBaseUrl = (
        process.env.PIPEDRIVE_API_BASE_URL || "https://api.pipedrive.com/v1"
    ).replace(/\/$/, "");

    const response = await fetch(`${apiBaseUrl}/deals/${dealId}`, {
        method: "PUT",
        headers: {
            "Content-Type": "application/json",
            "x-api-token": process.env.PIPEDRIVE_API_TOKEN,
        },
        body: JSON.stringify({
            stage_id: Number(stageId),
        }),
    });

    const result = await response.json();

    if (!response.ok || result.success === false) {
        throw new Error(
            `Failed to move deal ${dealId}: ${JSON.stringify(result)}`
        );
    }

    console.log(`[PIPEDRIVE] Deal ${dealId} moved to stage ${stageId}`);

    return result.data;
};
