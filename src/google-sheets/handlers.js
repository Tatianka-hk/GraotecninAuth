import { updateDealFacturacion } from "../pipedrive/utils.js";

import { syncPaymentStatusToPipedrive } from "./payment-status.js";

const PAYMENT_COLUMNS = {
    26: "Rigging",
    27: "Double Deck",
    28: "Over4",
    29: "Grada",
    30: "Tarima",
    31: "Carpa",
    32: "Exterior",
    33: "Special",
    34: "CBE/ICN",
};

export async function handlePaymentStatusWebhook(payload) {
    const { dealId, paymentStatus, column, sheetName, rowNumber } =
        payload ?? {};

    if (
        !/^[1-9]\d*$/.test(String(dealId)) ||
        typeof paymentStatus !== "string" ||
        !paymentStatus.trim() ||
        !Number.isInteger(column) ||
        !PAYMENT_COLUMNS[column] ||
        typeof sheetName !== "string" ||
        !Number.isInteger(rowNumber) ||
        rowNumber < 4
    ) {
        const error = new Error("Invalid Payment Status payload");
        error.statusCode = 400;
        throw error;
    }

    const structure = PAYMENT_COLUMNS[column];

    console.log("[PAYMENT STATUS] Incoming Google Sheets edit:", {
        dealId,
        paymentStatus,
        structure,
        sheetName,
        rowNumber,
    });

    const result = await syncPaymentStatusToPipedrive({
        dealId: Number(dealId),
        paymentStatus: paymentStatus.trim(),
        structure,
    });

    return {
        ignored: false,
        ...result,
    };
}

export async function handleGoogleSheetsWebhook(payload) {
    try {
        const { event, dealId, pipedriveValue, eventType } = payload;

        if (eventType === "payment_status_changed") {
            return handlePaymentStatusWebhook(payload);
        }

        if (event !== "billing_status_changed") {
            return {
                ignored: true,
            };
        }

        if (!dealId || !pipedriveValue) {
            throw new Error("dealId or pipedriveValue missing");
        }

        const allowedStatuses = ["Carrito hecho", "Pagado"];

        if (!allowedStatuses.includes(pipedriveValue)) {
            return {
                ignored: true,
            };
        }

        console.log(
            `Google Sheets → Pipedrive: Deal #${dealId}, Facturación = ${pipedriveValue}`
        );

        await updateDealFacturacion(dealId, pipedriveValue);

        console.log(`Google Sheets → Pipedrive: Deal #${dealId} updated`);
        return {
            ignored: false,
        };
    } catch (error) {
        console.error("Error handling Google Sheets webhook:", error.message);
        return {
            ignored: true,
        };
    }
}
