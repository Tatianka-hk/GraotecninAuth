import { parseDealData } from "./utils.js";
import {
    appendDealRow,
    updateDealRow,
    findRowByDealId,
    markDealDeleted,
    getTargetSheetName,
    ensureSheetExists,
    setCSCreatedTrue,
} from "../google-sheets/utils.js";
import { sheetTypes } from "../google-sheets/static.js";
import {
    validateWebhookPayload,
    getRequiredPandaDocTemplates,
    transferPandaDocDocuments,
    moveDealToStage,
} from "./download-file-utils.js";
import { createPandaDocDocumentFromTemplate } from "./docs.js";

export async function handlePipedriveWebhook(payload) {
    try {
        const { data, meta, previous } = payload;
        const action = meta?.action;

        console.log(`[DEAL ${action}] #${data?.id} ${data?.title}`);

        if (!/^(FPA|CAL|GEN)/i.test(data.title?.trim() || "")) {
            throw new Error("Invalid deal title");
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
const STRUCTURE_COLUMNS = {
    Rigging: "Z",
    "Double Deck": "AA",
    Over4: "AB",
    Grada: "AC",
    Tarima: "AD",
    Carpa: "AE",
    Exterior: "AF",
    Special: "AG",
    "CBE/ICN": "AH",
};

export function getPaymentStatusColumns(complexStructures = []) {
    const structures = Array.isArray(complexStructures)
        ? complexStructures
        : [complexStructures];

    return [
        ...new Set(
            structures
                .map((structure) => STRUCTURE_COLUMNS[structure])
                .filter(Boolean)
        ),
    ];
}
export async function updatePaymentStatusInSheet({
    sheetName,
    rowNumber,
    complexStructures,
    paymentStatus,
}) {
    if (!paymentStatus) {
        console.log("Payment Status is empty. Skipping.");
        return;
    }

    const columns = getPaymentStatusColumns(complexStructures);

    if (!columns.length) {
        console.log("No matching Complex Structures.");
        return;
    }

    const { spreadsheetId } = SHEETS.principalAdmin;

    const data = columns.map((column) => ({
        range: `'${sheetName.replace(/'/g, "''")}'!${column}${rowNumber}`,
        values: [[paymentStatus]],
    }));

    const response = await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId,
        requestBody: {
            valueInputOption: "RAW",
            data,
        },
    });

    console.log(
        `✅ Payment Status updated in ${columns.join(", ")}${rowNumber}`
    );

    return response.data;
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

        const templates = await getRequiredPandaDocTemplates(data);

        console.log(`[PANDADOC] ${templates.length} templates required`);

        const documents = [];

        // Sequential processing to reduce API pressure
        for (const template of templates) {
            console.log(`[PANDADOC] Creating ${template.name}`);

            const document = await createPandaDocDocumentFromTemplate(
                data,
                template
            );

            if (!document?.id) {
                throw new Error(`Document creation failed: ${template.name}`);
            }

            documents.push(document);
        }

        if (documents.length !== templates.length) {
            throw new Error("Not all PandaDoc documents were created");
        }

        // Transfer only after all documents are created
        const transfer = await transferPandaDocDocuments(
            documents,
            process.env.GOOGLE_DRIVE_FOLDER_ID,
            feria
        );

        if (
            !transfer.success ||
            transfer.uploadedFiles.length !== documents.length
        ) {
            throw new Error(
                `[GOOGLE DRIVE] Transfer failed: ${JSON.stringify(
                    transfer.errors
                )}`
            );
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
