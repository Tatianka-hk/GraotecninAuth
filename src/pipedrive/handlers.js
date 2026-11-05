import { parseDealData } from "./utils.js";
import {
    appendDealRow,
    updateDealRow,
    findRowByDealId,
    markDealDeleted,
    getTargetSheetName,
    ensureSheetExists,
    setCSCreatedTrue,
    updatePaymentStatusInSheet,
} from "../google-sheets/utils.js";
import { sheetTypes } from "../google-sheets/static.js";
import {
    validateWebhookPayload,
    moveDealToStage,
    getRequiredTemplateSuffixes,
} from "./download-file-utils.js";
import {
    findGoogleDriveFolder,
    uploadPdfToGoogleDrive,
} from "../googleDrive/utils.js";
import { downloadGoogleDrivePdf } from "../googleDrive/download-template.js";
import { buildTokenValues } from "./docs.js";
import { createPdfFromTemplate } from "../pdf/create-document.js";
import { getRequiredGoogleDriveTemplates } from "../googleDrive/templates.js";
import { drive } from "../googleDrive/auth.js";

export async function handlePipedriveWebhook(payload) {
    try {
        const { data, meta, previous } = payload;
        const action = meta?.action;

        const title = data?.title ? String(data.title) : "";

        if (!title.trim() || /^(FPA|CAL|GEN)/i.test(title.trim())) {
            throw new Error(`Invalid deal title: "${title}"`);
        }
        if (action === "create") {
            await handleDealCreated(data);
        }

        if (action === "change") {
            handleDealChanged(data);
        }
        if (action === "delete") {
            await handleDealDeleted(meta, previous);
        }
    } catch (error) {
        console.error("Error handling Pipedrive webhook:", error.message);
    }
}

async function handleDealCreated(deal) {
    try {
        console.log(`Creating Google Sheet row for Deal #${deal.id}`);

        const parsedDeal = await parseDealData(deal);
        const dynamicSheetName = getTargetSheetName(
            parsedDeal.feria,
            parsedDeal.year
        );
        if (!dynamicSheetName) {
            throw new Error("Invalid feria or year");
        }

        const sheetName1 = await ensureSheetExists(
            "controlVisados",
            dynamicSheetName
        );
        const sheetName2 = await ensureSheetExists(
            "principalAdmin",
            dynamicSheetName
        );

        const existingRow = await findRowByDealId(
            "controlVisados",
            deal.id,
            sheetName1
        );

        if (existingRow) {
            throw new Error(
                `Deal #${deal.id} already exists in Google Sheet "${sheetName1}"`
            );
        }

        await appendDealRow("controlVisados", sheetName1, parsedDeal);
        await appendDealRow("principalAdmin", sheetName2, parsedDeal);

        console.log(`✅ Created Google Sheet row for Deal #${deal.id}`);
    } catch (error) {
        console.error("Error handling deal create:", error.message);
    }
}

async function handleDealChanged(deal) {
    try {
        console.log(`Updating Google Sheet row for Deal #${deal.id}`);
        const parsedDeal = await parseDealData(deal);
        const dynamicSheetName = getTargetSheetName(
            parsedDeal.feria,
            parsedDeal.year
        );
        if (!dynamicSheetName) {
            throw new Error("Invalid feria or year");
        }
        for (const type of sheetTypes) {
            const sheetName = await ensureSheetExists(type, dynamicSheetName);
            const rowNumber = await findRowByDealId(type, deal.id, sheetName);
            console.log(`Updating ${type}, row ${rowNumber}, Deal #${deal.id}`);

            if (!rowNumber) {
                console.log(`Deal #${deal.id}: row not found in ${type}`);

                continue;
            }

            await updateDealRow(type, sheetName, {
                rowNumber,
                ...parsedDeal,
            });

            if (type === "principalAdmin") {
                await updatePaymentStatusInSheet({
                    sheetName,
                    rowNumber,
                    complexStructures: parsedDeal.complexStructures,
                    paymentStatus: parsedDeal.paymentStatus,
                });
            }

            console.log(
                `✅ Updated ${type}, row ${rowNumber}, Deal #${deal.id}`
            );
        }
    } catch (error) {
        console.error("Error handling deal change:", error.message);
    }
}

async function handleDealDeleted(meta, previous) {
    try {
        console.log(`Deleting Google Sheet row for Deal #${meta?.entity_id}`);
        const dealId = previous?.id ?? meta?.entity_id;

        if (!dealId) {
            throw new Error("Deleted Deal ID not found");
        }

        const parsedDeal = await parseDealData(previous);

        const dynamicSheetName = getTargetSheetName(
            parsedDeal.feria,
            parsedDeal.year
        );
        if (!dynamicSheetName) {
            throw new Error("Invalid feria or year");
        }
        for (const type of sheetTypes) {
            const sheetName = await ensureSheetExists(type, dynamicSheetName);
            await markDealDeleted(type, sheetName, dealId);
        }
    } catch (error) {
        console.error("Error handling deal delete:", error.message);
    }
}

const activePandaDocJobs = new Set();

const FERIA_FOLDERS = {
    ICE: "ICE / IGBA 27",
    iGBA: "ICE / IGBA 27",
    ISE: "ISE 27",
    MWC: "MWC 27",
    "4YFN": "4YFN 27",
};

export async function handlePandaDocDownloadWebhook(payload) {
    const { meta, data, previous } = payload;

    const dealId = data?.id ?? meta?.entity_id;

    if (!dealId) {
        console.log("[PANDADOC] Missing deal ID");
        return;
    }

    // Prevent simultaneous jobs for the same deal
    const jobKey = String(dealId);

    if (activePandaDocJobs.has(jobKey)) {
        console.log(
            `[PANDADOC] Deal ${dealId} is already processing. Skipping.`
        );
        return;
    }

    // Acquire lock before any await
    activePandaDocJobs.add(jobKey);

    try {
        console.log(`[PANDADOC] Processing deal #${dealId}`);

        const feria = await validateWebhookPayload(meta, data, previous);

        if (!feria) {
            console.log("[PANDADOC] Invalid webhook payload");
            return;
        }

        const requiredSuffixes = await getRequiredTemplateSuffixes(data);

        const templates = await getRequiredGoogleDriveTemplates(
            drive,
            requiredSuffixes,
            process.env.GOOGLE_DRIVE_TEMPLATES_FOLDER_ID
        );

        // 3. Find destination folder
        const folderName = FERIA_FOLDERS[feria];

        if (!folderName) {
            throw new Error(`Unsupported feria: ${feria}`);
        }

        const targetFolderId = await findGoogleDriveFolder(
            process.env.GOOGLE_DRIVE_FOLDER_ID,
            folderName
        );

        if (!targetFolderId) {
            throw new Error(`Destination folder not found: ${folderName}`);
        }

        // 4. Generate and upload each PDF
        for (const template of templates) {
            const pdfBuffer = await downloadGoogleDrivePdf(drive, template.id);

            const tokenValues = await buildTokenValues(data, template.type);

            const completedPdf = await createPdfFromTemplate(
                pdfBuffer,
                tokenValues
            );

            let fileName = template.name;

            for (const [token, value] of Object.entries(tokenValues)) {
                fileName = fileName.replaceAll(`[${token}]`, String(value));
            }

            if (/\[Deal\.[^\]]+\]/.test(fileName)) {
                throw new Error(`Unresolved tokens in filename: ${fileName}`);
            }

            if (!fileName.toLowerCase().endsWith(".pdf")) {
                fileName += ".pdf";
            }

            await uploadPdfToGoogleDrive(
                completedPdf,
                fileName,
                targetFolderId
            );

            console.log(`[PDF] Uploaded: ${fileName}`);
        }

        // Move to final stage only after all operations succeed
        await moveDealToStage(dealId, process.env.PIPEDRIVE_CS_SAVED_STAGE_ID);
        // Update sheet only after successful transfer
        await setCSCreatedTrue(dealId);

        console.log(`[PANDADOC] Deal ${dealId} completed successfully`);
    } catch (error) {
        console.error(`[PANDADOC] Deal ${dealId} failed:`, error);

        // Keep deal in Generate CS on failure
        throw error;
    } finally {
        activePandaDocJobs.delete(jobKey);

        console.log(`[PANDADOC] Lock released for deal ${dealId}`);
    }
}
