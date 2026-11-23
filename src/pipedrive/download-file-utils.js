import {
    CS_GENERATED_STAGE_ID,
    ALLOWED_FERIAS,
    FERIA_FIELD,
    STRUCTURE_TEMPLATE_MAPPING,
    ROOM_TEMPLATE_MAPPING,
} from "./static.js";
import {
    uploadPdfToGoogleDrive,
    findGoogleDriveFolder,
} from "../googleDrive/utils.js";
import { getFieldLabels } from "./utils.js";
import {
    searchPandaDocTemplates,
    downloadPandaDocPdf,
} from "../panda-doc/utils.js";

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
        console.log("[PANDADOC] Deal is not in CS Generated");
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
    const feriaLabels = await getFieldLabels(FERIA_FIELD, data);
    const feria = feriaLabels[0];

    if (!feria || !ALLOWED_FERIAS.has(feria)) {
        console.log("[PANDADOC] Feria not allowed:", feria);
        return false;
    }

    return feria;
};

export const getRequiredPandaDocTemplates = async (deal) => {
    if (!deal?.id) {
        throw new Error("Missing Pipedrive deal");
    }

    // 1. Get selected options
    const structures = await getFieldLabels("Complex Structures", deal);

    const roomTypes = await getFieldLabels("Tipo Salas", deal);

    console.log("[PIPEDRIVE] Structures:", structures);
    console.log("[PIPEDRIVE] Room types:", roomTypes);

    // 2. Resolve required suffixes
    const requiredSuffixes = new Set();

    const ignoredStructures = new Set(["None"]);

    for (const structure of structures) {
        if (ignoredStructures.has(structure)) {
            continue;
        }

        const suffixes = STRUCTURE_TEMPLATE_MAPPING[structure];

        if (!suffixes) {
            console.log(`No template mapping for structure: ${structure}`);
            // throw new Error(`No template mapping for structure: ${structure}`);
        } else {
            suffixes.forEach((suffix) => requiredSuffixes.add(suffix));
        }
    }

    for (const roomType of roomTypes) {
        const suffixes = ROOM_TEMPLATE_MAPPING[roomType];

        if (!suffixes) {
            throw new Error(`No template mapping for room type: ${roomType}`);
        }

        suffixes.forEach((suffix) => requiredSuffixes.add(suffix));
    }

    if (requiredSuffixes.size === 0) {
        throw new Error(`No required PandaDoc templates for deal ${deal.id}`);
    }

    // 3. Find templates in PandaDoc
    const templates = [];

    for (const suffix of requiredSuffixes) {
        const found = await searchPandaDocTemplates(suffix);

        const matches = found.filter(
            (template) =>
                typeof template.name === "string" &&
                template.name.toUpperCase().includes(suffix.toUpperCase())
        );

        if (matches.length === 0) {
            throw new Error(`[PANDADOC] Template not found: ${suffix}`);
        }

        // Prefer dynamic templates using Deal.Feria
        // instead of old templates tied to MWC 2026.
        const dynamicMatches = matches.filter(
            (template) =>
                template.name.includes("[Deal.Feria]") &&
                template.name.includes("[Deal.A_o]")
        );

        const candidates = dynamicMatches.length ? dynamicMatches : matches;

        const isCopy = (template) => /\bcopy\b/i.test(template.name);

        let filtered;

        if (suffix === "_DD_PEM") {
            // TEMPORARY: use copy for DD_PEM
            filtered = candidates.filter(isCopy);
        } else {
            // For all other templates, exclude copies
            filtered = candidates.filter((template) => !isCopy(template));
        }

        if (filtered.length !== 1) {
            throw new Error(
                `[PANDADOC] Ambiguous template ${suffix}: ` +
                    candidates.map((t) => t.name).join(", ")
            );
        }

        const template = filtered[0];

        templates.push({
            id: template.id,
            name: template.name,
            type: suffix,
        });
    }

    console.log("[PANDADOC] Required templates:", templates);

    return templates;
};

const FERIA_FOLDERS = {
    ICE: "ICE / IGBA 27",
    iGBA: "ICE / IGBA 27",
    ISE: "ISE 27",
    MWC: "MWC 27",
    "4YFN": "4YFN 27",
};

export const transferPandaDocDocuments = async (documents, folderId, feria) => {
    // await debugGoogleDrive(folderId);
    if (!Array.isArray(documents) || !documents.length) {
        throw new Error("No PandaDoc documents to transfer");
    }

    if (!feria) {
        throw new Error("Missing feria");
    }

    const folderName = FERIA_FOLDERS[feria];

    if (!folderName) {
        throw new Error(`Unsupported feria: ${feria}`);
    }

    // Find target folder inside Para visar 2027
    const targetFolderId = await findGoogleDriveFolder(folderId, folderName);

    // console.log(`[GOOGLE DRIVE] Feria: ${feria}, Folder: ${folderName}`);

    const uploadedFiles = [];
    const errors = [];

    for (const document of documents) {
        try {
            // console.log(`[PANDADOC] Document: ${document.id}`);
            // console.log(`[PANDADOC] Processing: ${document.name}`);
            // console.log(document);

            if (!document.id) {
                throw new Error("Missing document ID");
            }

            const pdfBuffer = await downloadPandaDocPdf(
                document.id,
                document.status
            );
            const documentName = document.name
                ?.replace(/^\s*(?:\[(?:DEV)\]|\{DEV\})\s*/i, "")
                .replace(/\.pdf$/i, "")
                .trim();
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
