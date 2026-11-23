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
    getRequiredPandaDocTemplates,
    transferPandaDocDocuments,
    moveDealToStage,
} from "./download-file-utils.js";
import { createPandaDocDocumentFromTemplate } from "./docs.js";
import {
    mkdir,
    readFile,
    rename,
    writeFile,
    open,
    unlink,
} from "node:fs/promises";

import { resolve, join } from "node:path";
import { randomUUID } from "node:crypto";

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
        // await updateSmartsheetFromDeal(deal);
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

const JOB_DIR = resolve(process.env.PANDADOC_JOB_DIR || "./data/pandadoc-jobs");

const activePandaDocJobs = new Set();

// Read saved processing state
async function loadJob(path) {
    try {
        return JSON.parse(await readFile(path, "utf8"));
    } catch (error) {
        if (error.code === "ENOENT") return null;
        throw error;
    }
}

// Save processing state atomically
async function saveJob(path, state) {
    const tempPath = `${path}.${randomUUID()}.tmp`;

    try {
        await writeFile(
            tempPath,
            JSON.stringify(
                {
                    ...state,
                    updatedAt: new Date().toISOString(),
                },
                null,
                2
            ),
            { mode: 0o600 }
        );

        await rename(tempPath, path);
    } catch (error) {
        await unlink(tempPath).catch(() => {});
        throw error;
    }
}

export async function handlePandaDocDownloadWebhook(payload) {
    const { meta, data, previous } = payload ?? {};

    const dealId = data?.id ?? meta?.entity_id;

    if (!dealId) {
        console.log("[PANDADOC] Missing deal ID");
        return { ignored: true, reason: "missing_deal_id" };
    }

    // Validate trigger before creating anything
    const feria = await validateWebhookPayload(meta, data, previous);

    if (!feria) {
        console.log(`[PANDADOC] Deal ${dealId}: invalid trigger`);

        return {
            ignored: true,
            reason: "not_generate_cs_transition",
        };
    }

    const jobKey = String(dealId);

    if (!/^[a-zA-Z0-9_-]+$/.test(jobKey)) {
        throw new Error("Invalid deal ID");
    }

    // Prevent concurrent processing in one Node.js process
    if (activePandaDocJobs.has(jobKey)) {
        console.log(`[PANDADOC] Deal ${dealId} already processing`);

        return {
            ignored: true,
            reason: "in_progress",
        };
    }

    activePandaDocJobs.add(jobKey);

    let lockHandle = null;
    let lockPath = null;
    let jobPath = null;
    let job = null;

    try {
        await mkdir(JOB_DIR, { recursive: true });

        jobPath = join(JOB_DIR, `${jobKey}.json`);
        lockPath = join(JOB_DIR, `${jobKey}.lock`);

        // Lock across processes sharing this directory
        try {
            lockHandle = await open(lockPath, "wx", 0o600);
        } catch (error) {
            if (error.code === "EEXIST") {
                console.log(`[PANDADOC] Deal ${dealId} locked`);

                return {
                    ignored: true,
                    reason: "locked",
                };
            }

            throw error;
        }

        // Check whether this deal was processed before
        job = await loadJob(jobPath);

        if (job?.status === "completed") {
            console.log(`[PANDADOC] Deal ${dealId} already completed`);

            return {
                ignored: true,
                reason: "already_completed",
            };
        }

        // Failed/interrupted jobs must be reviewed.
        // Do not automatically recreate documents.
        if (job) {
            console.warn(
                `[PANDADOC] Deal ${dealId} needs review`,
                job.status,
                job.step
            );

            return {
                ignored: true,
                reason: "needs_review",
            };
        }

        // Create persistent job before external API calls
        job = {
            dealId: jobKey,
            feria,
            status: "processing",
            step: "finding_templates",
            documents: [],
            startedAt: new Date().toISOString(),
        };

        await saveJob(jobPath, job);

        const templates = await getRequiredPandaDocTemplates(data);

        if (!Array.isArray(templates) || !templates.length) {
            throw new Error("No PandaDoc templates found");
        }

        job.templateNames = templates.map((template) => template.name);

        await saveJob(jobPath, job);

        // Create PandaDoc documents sequentially
        for (const template of templates) {
            job.step = `creating_document:${template.name}`;

            await saveJob(jobPath, job);

            console.log(`[PANDADOC] Creating ${template.name}`);

            const document = await createPandaDocDocumentFromTemplate(
                data,
                template
            );

            if (!document?.id) {
                throw new Error(`Document creation failed: ${template.name}`);
            }

            job.documents.push(document);

            job.step = `created_document:${template.name}`;

            await saveJob(jobPath, job);
        }

        // Transfer documents to Google Drive
        job.step = "transferring_to_drive";

        await saveJob(jobPath, job);

        const transfer = await transferPandaDocDocuments(
            job.documents,
            process.env.GOOGLE_DRIVE_FOLDER_ID,
            feria
        );

        if (
            !transfer?.success ||
            transfer.uploadedFiles?.length !== job.documents.length
        ) {
            throw new Error(
                `[GOOGLE DRIVE] Transfer failed: ${JSON.stringify(
                    transfer?.errors
                )}`
            );
        }

        job.uploadedFiles = transfer.uploadedFiles;
        job.step = "transferred_to_drive";

        await saveJob(jobPath, job);

        // Move deal only after successful transfer
        job.step = "moving_deal_to_saved_stage";

        await saveJob(jobPath, job);

        await moveDealToStage(dealId, process.env.PIPEDRIVE_CS_SAVED_STAGE_ID);

        job.step = "moved_to_saved_stage";

        await saveJob(jobPath, job);

        // Update Google Sheets
        job.step = "updating_sheet";

        await saveJob(jobPath, job);

        await setCSCreatedTrue(dealId);

        // Mark successful completion
        job.status = "completed";
        job.step = "completed";

        await saveJob(jobPath, job);

        console.log(`[PANDADOC] Deal ${dealId} completed successfully`);

        return {
            ignored: false,
            completed: true,
        };
    } catch (error) {
        console.error(`[PANDADOC] Deal ${dealId} failed:`, error);

        if (job && jobPath) {
            job.status = "needs_review";
            job.error = error.message;

            await saveJob(jobPath, job).catch((saveError) => {
                console.error(
                    "[PANDADOC] Failed to save job state:",
                    saveError
                );
            });
        }

        throw error;
    } finally {
        // Release filesystem lock
        if (lockHandle) {
            await lockHandle.close();

            await unlink(lockPath).catch((error) => {
                console.error("[PANDADOC] Failed to remove lock:", error);
            });
        }

        activePandaDocJobs.delete(jobKey);
    }
}
