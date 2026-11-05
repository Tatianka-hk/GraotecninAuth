import { paymentStatusMap } from "./static.js";

import { syncPaymentStatusToPipedrive } from "../pipedrive/payment-status.js";

const PAYMENT_COLUMNS = {
    26: "Rigging",
    27: "Double Deck",
    28: "Over4",
    29: "Grandstand",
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
        paymentStatus: paymentStatusMap[paymentStatus],
        structure,
    });

    return {
        ignored: false,
        ...result,
    };
}

export async function handleGoogleSheetsWebhook(payload) {
    try {
        console.log("[GOOGLE SHEETS] Incoming Google Sheets edit:");
        handlePaymentStatusWebhook(payload);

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
