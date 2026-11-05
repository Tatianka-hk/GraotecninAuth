import { PIPEDRIVE_FIELDS } from "./static.js";
import { request } from "./integration.js";
import { getOptionId } from "./utils.js";

const PAYMENT_STATUS_FIELD_KEY = PIPEDRIVE_FIELDS["Payment Status"];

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

    const newOptionId = await getOptionId(
        PAYMENT_STATUS_FIELD_KEY,
        paymentStatus
    );
    console.log(`[PAYMENT STATUS] Option ID: ${newOptionId}`);

    await request(`/deals/${dealId}`, {
        method: "PUT",
        body: JSON.stringify({
            [PAYMENT_STATUS_FIELD_KEY]: newOptionId,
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
