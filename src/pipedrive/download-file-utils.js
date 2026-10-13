import { getCustomFieldValue, getOptionLabel } from "./utils.js";

import {
    PIPEDRIVE_FIELDS,
    TO_DOWNLOAD_STATUS,
    TO_DOWNLOAD_FIELD,
    ALLOWED_FERIAS,
    FERIA_FIELD,
    DOCUMENT_DOWNLOAD_STATUSES,
} from "./static.js";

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

    if (!fieldKey) {
        console.log("[PANDADOC] Field key missing");
        return false;
    }

    const fielddDownloadOptionId = getCustomFieldValue(data, fieldDownloadKey);
    const status = await getOptionLabel(
        fieldDownloadKey,
        fielddDownloadOptionId
    );

    if (!status || status !== TO_DOWNLOAD_STATUS) {
        console.log("[PANDADOC] Field value not correct");
        return false;
    }

    // Check that the download field was changed
    const previousValue = getCustomFieldValue(previous, fieldDownloadKey);

    if (previousValue === undefined) {
        console.log("[PANDADOC] Download field was not changed");
        return false;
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
    const feriaOptionId = getCustomFieldValue(data, feriaFieldKey);
    const feria = await getOptionLabel(feriaFieldKey, feriaOptionId);

    if (!feria || !ALLOWED_FERIAS.has(feria)) {
        console.log("[PANDADOC] Feria not allowed");
        return false;
    }

    return true;
};

export const setDocumentDownloadStatus = async (dealId, status) => {
    const fieldKey = PIPEDRIVE_FIELDS[TO_DOWNLOAD_FIELD];

    if (!dealId || !fieldKey) {
        throw new Error("Missing dealId or fieldKey");
    }

    const optionId = DOCUMENT_DOWNLOAD_STATUSES[status];

    if (optionId == null) {
        throw new Error(`Invalid document download status: ${status}`);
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
                [fieldKey]: optionId,
            }),
        }
    );

    const result = await response.json();

    if (!response.ok || result.success === false) {
        throw new Error(
            `Failed to update download status: ${JSON.stringify(result)}`
        );
    }

    console.log(`[PANDADOC] Deal ${dealId}: ${status}`);

    return result.data;
};

export const getDealFileNamesInPipedrive = async (dealId) => {
    if (!dealId) {
        throw new Error("Missing dealId");
    }

    const apiBaseUrl = (
        process.env.PIPEDRIVE_API_BASE_URL || "https://api.pipedrive.com/v1"
    ).replace(/\/$/, "");

    const files = [];
    const limit = 100;
    let start = 0;
    let hasMore = true;

    while (hasMore) {
        const response = await fetch(
            `${apiBaseUrl}/deals/${dealId}/files?start=${start}&limit=${limit}`,
            {
                headers: {
                    "x-api-token": process.env.PIPEDRIVE_API_TOKEN,
                    Accept: "application/json",
                },
            }
        );

        const result = await response.json();

        if (!response.ok || result.success === false) {
            throw new Error(
                `Failed to get deal files: ${JSON.stringify(result)}`
            );
        }

        files.push(
            ...(result.data || []).map((file) => ({
                id: file.id,
                name: file.name,
            }))
        );

        hasMore =
            result.additional_data?.pagination?.more_items_in_collection ===
            true;
        start = result.additional_data?.pagination?.next_start ?? start + limit;
    }

    console.log(`[PIPEDRIVE] Found ${files.length} files for deal ${dealId}`);

    return files;
};
