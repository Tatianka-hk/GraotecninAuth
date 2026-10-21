import { PIPEDRIVE_FIELDS } from "./static.js";

let dealFieldsCache = null;

async function getDealFields() {
    if (dealFieldsCache) {
        return dealFieldsCache;
    }

    const apiToken = process.env.PIPEDRIVE_API_TOKEN;

    const response = await fetch(
        "https://api.pipedrive.com/api/v2/dealFields?limit=500",
        {
            headers: {
                Accept: "application/json",
                "x-api-token": apiToken,
            },
        }
    );

    if (!response.ok) {
        throw new Error(
            `Failed to get deal fields: ${
                response.status
            } ${await response.text()}`
        );
    }

    const result = await response.json();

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

export async function parseDealData(deal) {
    // ================= GENERAL INFORMATION =================

    const title = deal.title;

    const nombreStand = getCustomFieldValue(deal, PIPEDRIVE_FIELDS.nombreStand);

    const numStand = getCustomFieldValue(deal, PIPEDRIVE_FIELDS.numStand);

    const feriaField = deal.custom_fields?.[PIPEDRIVE_FIELDS.feria];

    let feria = "";

    if (feriaField?.id) {
        feria = await getOptionLabel(PIPEDRIVE_FIELDS.feria, feriaField.id);
    }

    const hallField = deal.custom_fields?.[PIPEDRIVE_FIELDS.hall];

    let hall = "";

    if (hallField?.values?.length) {
        const hallLabels = await Promise.all(
            hallField.values.map((option) =>
                getOptionLabel(PIPEDRIVE_FIELDS.hall, option.id)
            )
        );

        hall = hallLabels.filter(Boolean).join(", ");
    }

    const billingContact = getCustomFieldValue(
        deal,
        PIPEDRIVE_FIELDS["Billing Contact"]
    );

    // ================= DOUBLE DECK =================

    let ddCalculista = "";
    let ddCalculistaField =
        deal.custom_fields?.[PIPEDRIVE_FIELDS["DD Calculista"]];
    if (ddCalculistaField?.id) {
        ddCalculista = await getOptionLabel(
            PIPEDRIVE_FIELDS["DD Calculista"],
            ddCalculistaField.id
        );
    }

    const ddProfesionField =
        deal.custom_fields?.[PIPEDRIVE_FIELDS["DD Profesión"]];

    let ddProfesion = "";

    if (ddProfesionField?.id) {
        ddProfesion = await getOptionLabel(
            PIPEDRIVE_FIELDS["DD Profesión"],
            ddProfesionField.id
        );
    }

    const ddSuperficie = getCustomFieldValue(
        deal,
        PIPEDRIVE_FIELDS["DD Superficie"]
    );

    // ================= ENCLOSED ROOMS / SALAS =================

    const enclosedRoomsTypeField =
        deal.custom_fields?.[PIPEDRIVE_FIELDS["Tipo Sala Total"]];

    let enclosedRoomsType = "";

    if (enclosedRoomsTypeField?.id) {
        enclosedRoomsType = await getOptionLabel(
            PIPEDRIVE_FIELDS["Tipo Sala Total"],
            enclosedRoomsTypeField.id
        );
    }

    let cbe = false;
    let icn = false;

    if (enclosedRoomsType === "Tipo A" || enclosedRoomsType === "Tipo B") {
        cbe = true;
        icn = true;
    }

    if (enclosedRoomsType === "Tipo C") {
        cbe = false;
        icn = true;
    }

    const yearField = deal.custom_fields?.[PIPEDRIVE_FIELDS.año];

    // ================= YEAR =================
    let year = "";
    if (yearField?.id) {
        year = await getOptionLabel(PIPEDRIVE_FIELDS.año, yearField.id);
    }

    // ================= COMPLEX STRUCTURES =================

    const complexStructuresField =
        deal.custom_fields?.[PIPEDRIVE_FIELDS["Complex Structures"]];

    let complexStructures = "";

    if (complexStructuresField?.values?.length) {
        complexStructures = await Promise.all(
            complexStructuresField.values.map((option) =>
                getOptionLabel(
                    PIPEDRIVE_FIELDS["Complex Structures"],
                    option.id
                )
            )
        );
    }

    const riggingPoints = getCustomFieldValue(
        deal,
        PIPEDRIVE_FIELDS["R Rigging Points"]
    );

    const outdoorSurface = getCustomFieldValue(
        deal,
        PIPEDRIVE_FIELDS["O Superfície"]
    );

    // console.log(
    //     "\n",
    //     "title:",
    //     title,
    //     "\n",
    //     "nombreStand: ",
    //     nombreStand,
    //     "\n",
    //     "feria:",
    //     feria,
    //     "\n",
    //     "hall:",
    //     hall,
    //     "\n",
    //     "numStand:",
    //     numStand,
    //     "\n",
    //     "ddCalculista:",
    //     ddCalculista,
    //     "\n",
    //     "ddProfesion:",
    //     ddProfesion,
    //     "\n",
    //     "ddSuperficie:",
    //     ddSuperficie,
    //     "\n",
    //     "cbe:",
    //     cbe,
    //     "\n",
    //     "icn:",
    //     icn,
    //     "\n",
    //     "year:",
    //     year,
    //     "\n",

    //     "complexStructures:",
    //     complexStructures,
    //     "\n",
    //     "billingContact:",
    //     billingContact,
    //     "\n",

    //     "riggingPoints:",
    //     riggingPoints,
    //     "\n",
    //     "outdoorSurface:",
    //     outdoorSurface
    // );

    return {
        dealId: deal.id,
        title,
        nombreStand,
        feria,
        hall,
        numStand,
        title: deal.title,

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
