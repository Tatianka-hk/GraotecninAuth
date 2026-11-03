import { PIPEDRIVE_FIELDS } from "./static.js";
import { request } from "./integration.js";

let dealFieldsCache = null;
async function getDealFields() {
    if (dealFieldsCache) {
        return dealFieldsCache;
    }

    const result = await request("/dealFields?limit=500");

    dealFieldsCache = result.data ?? [];

    return dealFieldsCache;
}

export async function getOptionLabel(key, optionId) {
    const fields = await getDealFields();

    const field = fields.find((field) => {
        const fieldKey = field.key ?? field.field_code;

        return fieldKey === key;
    });

    if (!field) {
        return null;
    }

    const option = field.options?.find(
        (option) => Number(option.id) === Number(optionId)
    );

    return option?.label ?? null;
}

export async function getOptionId(key, label) {
    const fields = await getDealFields();

    const field = fields.find((field) => {
        const fieldKey = field.key ?? field.field_code;

        return fieldKey === key;
    });

    if (!field) {
        return null;
    }

    const option = field.options?.find(
        (option) =>
            String(option.label).trim().toLowerCase() ===
            String(label).trim().toLowerCase()
    );

    return option?.id ?? null;
}

export function getCustomFieldValue(deal, key) {
    const field = deal.custom_fields?.[key];

    if (!field) {
        return null;
    }

    if (typeof field === "object" && "value" in field) {
        return field.value;
    }

    return field;
}

export const getFieldLabels = async (fieldName, deal) => {
    const fieldKey = PIPEDRIVE_FIELDS[fieldName];
    if (!fieldKey) return [];

    const fieldData = deal.custom_fields?.[fieldKey];
    if (fieldData == null) return [];

    // Визначаємо структуру даних залежно від типу поля в Pipedrive
    let rawItems = [];

    if (Array.isArray(fieldData)) {
        rawItems = fieldData;
    } else if (fieldData.values && Array.isArray(fieldData.values)) {
        // Для множинних полів (тип "set")
        rawItems = fieldData.values;
    } else if (typeof fieldData === "object" && fieldData !== null) {
        // Для одиночних полів (тип "enum" / об'єкт з id)
        rawItems = [fieldData.id ?? fieldData.value ?? fieldData];
    } else {
        // Для простих рядків чи чисел
        rawItems = String(fieldData).split(",");
    }

    // Збираємо та очищуємо всі ID
    const ids = rawItems
        .flatMap((item) => {
            if (typeof item === "object" && item !== null) {
                return String(item.id ?? item.value ?? "").trim();
            }
            return String(item).trim();
        })
        .filter(Boolean);

    if (ids.length === 0) return [];

    const labels = await Promise.all(
        ids.map((id) => getOptionLabel(fieldKey, id))
    );

    return labels.filter(Boolean);
};

export async function parseDealData(deal) {
    // Паралельно отримуємо всі мітки по полях за допомогою getFieldLabels
    const [
        feriaLabels,
        hallLabels,
        ddCalculistaLabels,
        ddProfesionLabels,
        enclosedRoomsTypeLabels,
        yearLabels,
        complexStructures,
        paymentStatusLabels,
    ] = await Promise.all([
        getFieldLabels("feria", deal),
        getFieldLabels("hall", deal),
        getFieldLabels("DD Calculista", deal),
        getFieldLabels("DD Profesión", deal),
        getFieldLabels("Tipo Sala Total", deal),
        getFieldLabels("año", deal),
        getFieldLabels("Complex Structures", deal),
        getFieldLabels("Payment Status", deal),
    ]);

    // Витягуємо одиночні значення (якщо мітка є — беремо першу, інакше пустий рядок)
    const feria = feriaLabels[0] || "";
    const hall = hallLabels.join(", ");
    const ddCalculista = ddCalculistaLabels[0] || "";
    const ddProfesion = ddProfesionLabels[0] || "";
    const enclosedRoomsType = enclosedRoomsTypeLabels[0] || "";
    const year = yearLabels[0] || "";
    const paymentStatus = paymentStatusLabels[0] || "";

    // Логіка для enclosed rooms
    let cbe = false;
    let icn = false;

    if (enclosedRoomsType === "Tipo A" || enclosedRoomsType === "Tipo B") {
        cbe = true;
        icn = true;
    } else if (enclosedRoomsType === "Tipo C") {
        cbe = false;
        icn = true;
    }

    // Синхронні поля
    const title = deal.title;
    const nombreStand = getCustomFieldValue(deal, PIPEDRIVE_FIELDS.nombreStand);
    const numStand = getCustomFieldValue(deal, PIPEDRIVE_FIELDS.numStand);
    const billingContact = getCustomFieldValue(
        deal,
        PIPEDRIVE_FIELDS["Billing Contact"]
    );
    const ddSuperficie = getCustomFieldValue(
        deal,
        PIPEDRIVE_FIELDS["DD Superficie"]
    );
    const riggingPoints = getCustomFieldValue(
        deal,
        PIPEDRIVE_FIELDS["R Rigging Points"]
    );
    const outdoorSurface = getCustomFieldValue(
        deal,
        PIPEDRIVE_FIELDS["O Superfície"]
    );

    return {
        dealId: deal.id,
        title,
        nombreStand,
        feria,
        hall,
        numStand,
        ddCalculista,
        ddProfesion,
        ddSuperficie,
        cbe,
        icn,
        year,
        complexStructures,
        billingContact,
        riggingPoints,
        outdoorSurface,
        paymentStatus,
    };
}

export async function updateDealFacturacion(dealId, status) {
    const apiToken = process.env.PIPEDRIVE_API_TOKEN;

    const fieldKey = PIPEDRIVE_FIELDS["Payment Status"];

    const optionId = await getOptionId(fieldKey, status);

    if (!optionId) {
        throw new Error(`Payment Status option "${status}" not found`);
    }

    console.log(
        `Updating Deal #${dealId}: Payment Status → ${status} (${optionId})`
    );

    const response = await fetch(
        `https://api.pipedrive.com/api/v2/deals/${dealId}`,
        {
            method: "PATCH",

            headers: {
                Accept: "application/json",
                "Content-Type": "application/json",
                "x-api-token": apiToken,
            },

            body: JSON.stringify({
                custom_fields: {
                    [fieldKey]: optionId,
                },
            }),
        }
    );

    const result = await response.json();

    if (!response.ok || !result.success) {
        throw new Error(`Pipedrive update failed: ${JSON.stringify(result)}`);
    }

    console.log(`✅ Deal #${dealId}: Payment Status = ${status}`);

    return result.data;
}
