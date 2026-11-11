const apiBaseUrl = (
    process.env.PANDADOC_API_BASE_URL || "https://api.pandadoc.com/public/v1"
).replace(/\/$/, "");

export const pandaDocRequest = async (path, options = {}) => {
    const apiKey = process.env.PANDADOC_API_KEY;

    if (!apiKey) {
        throw new Error("Missing PANDADOC_API_KEY");
    }

    const response = await fetch(`${apiBaseUrl}${path}`, {
        ...options,
        headers: {
            Accept: "application/json",
            Authorization: `API-Key ${apiKey}`,
            ...options.headers,
        },
    });

    const result = await response.json();

    if (!response.ok) {
        throw new Error(
            `[PANDADOC] API error ${response.status}: ${JSON.stringify(result)}`
        );
    }

    return result;
};
