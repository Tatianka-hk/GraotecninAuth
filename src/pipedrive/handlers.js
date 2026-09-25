import { parseDealData } from "./utils.js";
import {
    appendDealRow,
    updateDealRow,
    findRowByDealId,
} from "../google-sheets/utils.js";

export async function handlePipedriveWebhook(payload) {
    try {
        const { data, meta } = payload;

        const action = meta?.action;

        console.log(`[DEAL ${action}] #${data?.id} ${data?.title}`);

        if (action === "create") {
            await handleDealCreated(data);
        }

        if (action === "change") {
            handleDealChanged(data);
        }
    } catch (error) {
        console.error("Error handling Pipedrive webhook:", error.message);
    }
}

async function handleDealCreated(deal) {
    try {
        // const existingRow = await findRowByDealId(deal.id);

        // if (existingRow) {
        //     console.log(`Deal #${deal.id} already exists in row ${existingRow}`);

        //     return;
        // }
        const parsedDeal = await parseDealData(deal);

        await appendDealRow(parsedDeal);

        console.log(`✅ Created Google Sheet row for Deal #${deal.id}`);
    } catch (error) {
        console.error("Error handling deal create:", error.message);
    }
}

async function handleDealChanged(deal) {
    try {
        // if (!generalInformationChanged(previous)) {
        //     console.log(`Deal #${deal.id}: General Information not changed`);

        //     return;
        // }
        const rowNumber = await findRowByDealId(deal.id);

        if (!rowNumber) {
            console.log(`Deal #${deal.id}: row not found in Google Sheet`);

            return;
        }

        const parsedDeal = await parseDealData(deal);
        await updateDealRow({
            rowNumber,
            ...parsedDeal,
        });

        console.log(
            `✅ Updated Google Sheet row ${rowNumber} for Deal #${deal.id}`
        );
    } catch (error) {
        console.error("Error handling deal change:", error.message);
    }
}
