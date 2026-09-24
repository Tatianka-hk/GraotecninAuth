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
