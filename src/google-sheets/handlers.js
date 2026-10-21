import { updateDealFacturacion } from "../pipedrive/utils.js";

export async function handleGoogleSheetsWebhook(payload) {
    try {
        const { event, dealId, pipedriveValue } = payload;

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
