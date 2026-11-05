const apiBaseUrl = (
    process.env.PIPEDRIVE_API_BASE_URL || "https://api.pipedrive.com/v1"
).replace(/\/$/, "");

const apiToken = process.env.PIPEDRIVE_API_TOKEN;

export const request = async (path, options = {}) => {
    const response = await fetch(`${apiBaseUrl}${path}`, {
        ...options,
        method: options.method || "GET",
        headers: {
            "x-api-token": apiToken,
            Accept: "application/json",
            "Content-Type": "application/json",
            ...options.headers,
        },
    });

    const result = await response.json();

    if (!response.ok || result.success === false) {
        throw new Error(`Pipedrive API error: ${JSON.stringify(result)}`);
    }

    return result;
};
