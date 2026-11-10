import { google } from "googleapis";

import { request } from "../src/pipedrive/integration.js";
import { getFieldLabels, parseDealData } from "../src/pipedrive/utils.js";
import {
    ALLOWED_FERIAS,
    EXCLUDED_PREFIXES,
    YEAR,
} from "../src/pipedrive/static.js";

import { SHEETS } from "../src/google-sheets/static.js";
import {
    appendDealRow,
    updatePaymentStatusInSheet,
} from "../src/google-sheets/utils.js";

const DRY_RUN = !process.argv.includes("--execute");

const auth = new google.auth.GoogleAuth({
    keyFile: process.env.GOOGLE_SERVICE_ACCOUNT_FILE,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
});

const sheets = google.sheets({
    version: "v4",
    auth,
});

function isExcludedTitle(title) {
    return EXCLUDED_PREFIXES.some((prefix) =>
        String(title ?? "")
            .trim()
            .toUpperCase()
            .startsWith(prefix)
    );
}

async function isAllowedDeal(data) {
    const feria = data.feria;
    const year = data.year;
    // console.log("feria:", feria, "year:", year);

    return (
        String(year).trim() == String(YEAR) &&
        feria !== null &&
        ALLOWED_FERIAS.has(feria) &&
        !isExcludedTitle(data.title)
    );
}

// Fetch all deals with pagination.
async function getAllDeals() {
    const deals = [];
    const limit = 100;
    let start = 0;

    while (true) {
        const result = await request(
            `/deals?status=all_not_deleted&start=${start}&limit=${limit}`
        );

        const batch = result.data ?? [];

        deals.push(...batch);

        console.log(`[PIPEDRIVE] Loaded ${deals.length} deals`);

        const pagination = result.additional_data?.pagination;

        if (!pagination?.more_items_in_collection) {
            break;
        }

        const nextStart = pagination.next_start;

        if (nextStart == null || Number(nextStart) <= start) {
            throw new Error("Invalid Pipedrive pagination response");
        }

        start = Number(nextStart);
    }

    return deals;
}

// Fetch full deal details, including custom fields.
async function getFullDeal(dealId) {
    const result = await request(`/deals/${dealId}`);

    if (!result.data) {
        throw new Error(`Deal #${dealId} returned no data`);
    }

    return result.data;
}
async function prepareDeals() {
    const deals = await getAllDeals();
    // console.log(deals);
    const selected = [];

    let processed = 0;
    let skipped = 0;

    for (const deal of deals) {
        processed++;
        console.log(`[PROGRESS] ${processed}/${deals.length}`);

        if (isExcludedTitle(deal.title)) {
            skipped++;
            continue;
        }

        try {
            // const fullDeal = await getFullDeal(deal.id);
            const data = await parseDealData(deal); //TODO: getFieldLabels delete custom_fields

            if (!(await isAllowedDeal(data))) {
                skipped++;
                continue;
            }

            selected.push(data);

            console.log(`[MATCH] Deal #${data.dealId}`);
        } catch (error) {
            // Не приховуємо помилки API
            throw new Error(
                `Failed processing Deal #${deal.id}: ${error.message}`,
                { cause: error }
            );
        }

        if (processed % 50 === 0) {
            console.log(
                `[PROGRESS] ${processed}/${deals.length} | ` +
                    `Selected: ${selected.length} | ` +
                    `Skipped: ${skipped}`
            );
        }
    }

    selected.sort((a, b) => Number(a.dealId) - Number(b.dealId));

    console.log(`[FILTER] Finished: ${selected.length} deals for 2027`);

    return selected;
}

function quoteSheetName(name) {
    return `'${String(name).replace(/'/g, "''")}'`;
}

// Clear existing values, preserving formatting.
async function clearSheet(type, sheetName) {
    const config = SHEETS[type];

    if (!config?.spreadsheetId) {
        throw new Error(`Missing spreadsheet ID for ${type}`);
    }

    const endColumn = type === "controlVisados" ? "AX" : "AN";

    const range =
        `${quoteSheetName(sheetName)}!` + `A${config.startRow}:${endColumn}`;

    await sheets.spreadsheets.values.clear({
        spreadsheetId: config.spreadsheetId,
        range,
        requestBody: {},
    });

    console.log(`[CLEAR] ${type}: ${sheetName}`);
}

async function getExistingTabs(type) {
    const config = SHEETS[type];

    const response = await sheets.spreadsheets.get({
        spreadsheetId: config.spreadsheetId,
        fields: "sheets.properties.title",
    });

    return new Set(
        (response.data.sheets ?? []).map((sheet) => sheet.properties.title)
    );
}

async function prepareSheets() {
    console.log(`[SHEETS] Loading existing tabs...`);
    const controlTabs = [];

    const existingTabs = await getExistingTabs("controlVisados");

    for (const feria of ALLOWED_FERIAS) {
        const sheetName = `${feria} 27`;

        // if (!existingTabs.has(sheetName)) {
        //     if (!DRY_RUN) {
        //         await ensureSheetExists("controlVisados", sheetName);
        //     }
        // }

        controlTabs.push(sheetName);
    }

    const principalName = SHEETS.principalAdmin.sheetName;

    if (!principalName) {
        throw new Error("PRINCIPAL_ADMIN_SHEET_NAME is missing");
    }

    const principalTabs = await getExistingTabs("principalAdmin");

    if (!principalTabs.has(principalName)) {
        throw new Error(`Principal tab "${principalName}" does not exist`);
    }

    return { controlTabs, principalName };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isQuotaError(error) {
    const message = String(error?.message ?? "");

    return (
        error?.code === 429 ||
        error?.status === 429 ||
        /quota exceeded|rate limit exceeded|RESOURCE_EXHAUSTED/i.test(message)
    );
}

async function withRetry(fn, maxRetries = 6) {
    for (let attempt = 0; ; attempt++) {
        try {
            return await fn();
        } catch (error) {
            if (!isQuotaError(error) || attempt >= maxRetries) {
                throw error;
            }

            const delay =
                Math.min(60000, 2000 * 2 ** attempt) +
                Math.floor(Math.random() * 1000);

            console.warn(
                `[QUOTA] Retry ${attempt + 1}/${maxRetries} ` + `in ${delay}ms`
            );

            await sleep(delay);
        }
    }
}

async function rebuildSheets(deals, targets) {
    const { controlTabs, principalName } = targets;

    console.log(`[SHEETS] Clearing existing data...`);

    // Clear old data only after all deals are prepared.
    await clearSheet("principalAdmin", principalName);

    for (const sheetName of controlTabs) {
        await clearSheet("controlVisados", sheetName);
    }

    const stats = {
        principalAdmin: 0,
        controlVisados: 0,
        failed: [],
    };
    console.log(`[SHEETS] Writing new data...`);

    for (const data of deals) {
        const feria = data.feria;
        const controlSheet = `${feria} 27`;

        try {
            await withRetry(() =>
                appendDealRow("principalAdmin", principalName, data)
            );

            stats.principalAdmin++;

            if (data.paymentStatus) {
                const rowNumber =
                    SHEETS.principalAdmin.startRow + stats.principalAdmin - 1;

                await withRetry(() =>
                    updatePaymentStatusInSheet({
                        sheetName: principalName,
                        rowNumber,
                        complexStructures: data.complexStructures,
                        paymentStatus: data.paymentStatus,
                    })
                );
            }

            await withRetry(() =>
                appendDealRow("controlVisados", controlSheet, data)
            );

            stats.controlVisados++;

            console.log(`[SYNC] Deal #${data.dealId} -> ${controlSheet}`);
        } catch (error) {
            stats.failed.push({
                dealId: data.dealId,
                error: error.message,
            });

            console.error(`[ERROR] Deal #${data.dealId}:`, error.message);
            await sleep(5000);
        }

        // Temporary rate limiting
        await sleep(5000);
    }

    return stats;
}

async function main() {
    try {
        console.log(`[REBUILD] Starting ${YEAR} synchronization`);

        console.log(DRY_RUN ? "[MODE] DRY RUN" : "[MODE] EXECUTE");

        const deals = await prepareDeals();
        const targets = await prepareSheets();

        const counts = {};

        for (const deal of deals) {
            const feria = deal.feria;
            counts[feria] = (counts[feria] ?? 0) + 1;
        }

        console.table(counts);

        if (DRY_RUN) {
            console.log("[DRY RUN] No Google Sheets data was modified.");
            return;
        }

        const stats = await rebuildSheets(deals, targets);

        console.log("[REBUILD] Finished");
        console.log(JSON.stringify(stats, null, 2));

        if (stats.failed.length) {
            process.exitCode = 1;
        }
    } catch (error) {
        console.error("[FATAL]", error);
        process.exitCode = 1;
    }
}

main().catch((error) => {
    console.error("[FATAL]", error);
    process.exitCode = 1;
});
