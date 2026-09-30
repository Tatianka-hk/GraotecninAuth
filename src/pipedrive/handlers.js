import { parseDealData } from "./utils.js";
import {
    appendDealRow,
    updateDealRow,
    findRowByDealId,
    markDealDeleted,
} from "../google-sheets/utils.js";
import { sheetTypes } from "../google-sheets/static.js";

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

        await appendDealRow("controlVisados", parsedDeal);
        await appendDealRow("principalAdmin", parsedDeal);

        console.log(`✅ Created Google Sheet row for Deal #${deal.id}`);
    } catch (error) {
        console.error("Error handling deal create:", error.message);
    }
}

async function handleDealChanged(deal) {
    try {
        console.log(`Updating Google Sheet row for Deal #${deal.id}`);
        const parsedDeal = await parseDealData(deal);

        for (const type of sheetTypes) {
            const rowNumber = await findRowByDealId(type, deal.id);

            if (!rowNumber) {
                console.log(`Deal #${deal.id}: row not found in ${type}`);

                continue;
            }

            await updateDealRow(type, {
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

        for (const type of sheetTypes) {
            await markDealDeleted(type, dealId);
        }
    } catch (error) {
        console.error("Error handling deal delete:", error.message);
    }
}
