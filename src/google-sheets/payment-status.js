import { PIPEDRIVE_FIELDS } from "../panda-doc/static.js";

const PIPEDRIVE_BASE_URL = process.env.PIPEDRIVE_BASE_URL;
const PIPEDRIVE_API_TOKEN = process.env.PIPEDRIVE_API_BASE_URL;

const PAYMENT_STATUS_FIELD_KEY = PIPEDRIVE_FIELDS["Payment Status"];

async function pipedriveRequest(path, options = {}) {
    if (!PIPEDRIVE_BASE_URL || !PIPEDRIVE_API_TOKEN) {
        throw new Error("Missing Pipedrive API configuration");
    }

    const url = `${PIPEDRIVE_BASE_URL.replace(/\/$/, "")}${path}`;

    const response = await fetch(url, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            "x-api-token": PIPEDRIVE_API_TOKEN,
            ...options.headers,
        },
    });

    const result = await response.json();

    if (!response.ok || result.success === false) {
        throw new Error(
            `Pipedrive API error: ${response.status} - ${
                result.error || JSON.stringify(result)
            }`
        );
    }

    return result.data;
}

function normalizeLabel(value) {
    return String(value ?? "")
        .trim()
        .replace(/\s+/g, " ")
        .toLocaleLowerCase();
}

export async function syncPaymentStatusToPipedrive({
    dealId,
    paymentStatus,
    structure,
}) {
    if (!Number.isSafeInteger(Number(dealId)) || Number(dealId) <= 0) {
        throw new Error("Invalid Deal ID");
    }

    if (!paymentStatus?.trim()) {
        throw new Error("Payment Status is empty");
    }

    if (!PAYMENT_STATUS_FIELD_KEY) {
        throw new Error("Missing Payment Status field key");
    }

    console.log(`[PAYMENT STATUS] Syncing Deal #${dealId}: ${paymentStatus}`);

    // 1. Retrieve Payment Status field metadata
    const field = await pipedriveRequest(
        `/api/v2/dealFields/${encodeURIComponent(PAYMENT_STATUS_FIELD_KEY)}`
    );

    if (field.field_type !== "enum") {
        throw new Error(`Expected enum field, received: ${field.field_type}`);
    }

    // 2. Find option ID by label
    const option = field.options?.find(
        (item) => normalizeLabel(item.label) === normalizeLabel(paymentStatus)
    );

    if (!option) {
        throw new Error(`Payment Status option not found: "${paymentStatus}"`);
    }

    const newOptionId = Number(option.id);

    // 3. Retrieve current Deal
    const deal = await pipedriveRequest(
        `/api/v2/deals/${dealId}?custom_fields=${PAYMENT_STATUS_FIELD_KEY}`
    );

    if (!deal) {
        throw new Error(`Deal #${dealId} not found`);
    }

    // Filter excluded deals
    if (/^(FPA|CAL|GEN)/i.test(deal.title?.trim() || "")) {
        console.log(`[PAYMENT STATUS] Skipping excluded Deal #${dealId}`);

        return {
            ignored: true,
            reason: "Excluded deal prefix",
        };
    }

    const currentOptionId = deal.custom_fields?.[PAYMENT_STATUS_FIELD_KEY];

    // 4. Skip unchanged values
    if (Number(currentOptionId) === newOptionId) {
        console.log(`[PAYMENT STATUS] Deal #${dealId} already synchronized`);

        return {
            updated: false,
            dealId,
            reason: "Already synchronized",
        };
    }

    // 5. Update Payment Status in Pipedrive
    await pipedriveRequest(`/api/v2/deals/${dealId}`, {
        method: "PATCH",
        body: JSON.stringify({
            custom_fields: {
                [PAYMENT_STATUS_FIELD_KEY]: newOptionId,
            },
        }),
    });

    console.log(`[PAYMENT STATUS] ✅ Deal #${dealId}: ${paymentStatus}`);

    return {
        updated: true,
        dealId,
        paymentStatus,
        structure,
        optionId: newOptionId,
    };
}
