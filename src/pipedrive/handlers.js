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
    setDocumentDownloadStatus,
    getDealFileNamesInPipedrive,
    transferPandaDocDocuments,
} from "./download-file-utils.js";
import { DOCUMENT_DOWNLOAD_STATUSES } from "./static.js";
import {
    searchInPandaDocDocuments,
    getDealDocumentsInPandaDoc,
} from "../panda-doc/utils.js";

export async function handlePipedriveWebhook(payload) {
    try {
        const { data, meta, previous } = payload;
        const action = meta?.action;

        console.log(`[DEAL ${action}] #${data?.id} ${data?.title}`);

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

export async function handlePandaDocDownloadWebhook(payload) {
    const { meta, data, previous } = payload;

    const isValidated = await validateWebhookPayload(meta, data, previous);

    if (!isValidated) {
        console.log("[PANDADOC] Invalid webhook payload");
        return;
    }

    const dealId = data?.id ?? meta?.entity_id;

    console.log("[PANDADOC] Deal changed:", dealId);

    await setDocumentDownloadStatus(
        dealId,
        DOCUMENT_DOWNLOAD_STATUSES.Pendiente
    );
    console.log(" STATUS UPDATED TO: Pendiente");
    try {
        // const files = await getDealFileNamesInPipedrive(dealId, data);
        // console.log(files);

        // for (let file in files) {
        //     const result = await searchInPandaDocDocuments(file);

        //     console.log(`[PANDADOC] Deal ${dealId}:`, result.documents);
        //     const transfer = await transferPandaDocDocuments(
        //         result.documents,
        //         process.env.GOOGLE_DRIVE_FOLDER_ID
        //     );
        //     console.log("[PANDADOC] Transfer result:", transfer);
        // }

        const documents = await getDealDocumentsInPandaDoc(dealId);

        console.log(
            "[PIPEDRIVE] Found",
            documents.length,
            "documents for deal",
            dealId
        );

        const transfer = await transferPandaDocDocuments(
            documents,
            process.env.GOOGLE_DRIVE_FOLDER_ID
        );
        console.log("[PANDADOC] Transfer result:", transfer);
        await setCSCreatedTrue(dealId);
        await setDocumentDownloadStatus(
            dealId,
            DOCUMENT_DOWNLOAD_STATUSES.Descargado
        );
    } catch (error) {
        console.error(
            "Error in handling PandaDoc download webhook:",
            error.message
        );
        await setDocumentDownloadStatus(
            dealId,
            DOCUMENT_DOWNLOAD_STATUSES.Error
        );
        throw error;
    }
}
