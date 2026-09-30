const apiToken = process.env.PIPEDRIVE_API_TOKEN;
const publicBaseUrl = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "");

const apiBaseUrl = (
    process.env.PIPEDRIVE_API_BASE_URL || "https://api.pipedrive.com/v1"
).replace(/\/$/, "");

const webhookUser = process.env.WEBHOOK_USER;
const webhookPassword = process.env.WEBHOOK_PASSWORD;

if (!apiToken) {
    console.error("Missing PIPEDRIVE_API_TOKEN in .env");
    process.exit(1);
}

if (!publicBaseUrl || !publicBaseUrl.startsWith("https://")) {
    console.error("PUBLIC_BASE_URL must be a public HTTPS URL");

    process.exit(1);
}

const subscriptionUrl = `${publicBaseUrl}/webhooks/pipedrive`;

async function createWebhook(action) {
    const url = new URL(`${apiBaseUrl}/webhooks`);

    const body = {
        subscription_url: subscriptionUrl,
        event_action: action,
        event_object: "deal",
        name: `Deal ${action} logger`,
        version: "2.0",
    };

    if (webhookUser && webhookPassword) {
        body.http_auth_user = webhookUser;
        body.http_auth_password = webhookPassword;
    }

    const response = await fetch(url, {
        method: "POST",

        headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "x-api-token": apiToken,
        },

        body: JSON.stringify(body),
    });

    const text = await response.text();

    let data;

    try {
        data = JSON.parse(text);
    } catch {
        data = text;
    }

    if (!response.ok) {
        throw new Error(
            `Failed to create ${action}.deal webhook (${
                response.status
            }): ${JSON.stringify(data)}`
        );
    }

    return data;
}

const actions = ["create", "change", "delete"];

for (const action of actions) {
    try {
        const result = await createWebhook(action);

        const id = result?.data?.id ?? "unknown";

        console.log(`✅ Created ${action}.deal webhook, id=${id}`);
    } catch (error) {
        console.error(`❌ ${error.message}`);

        process.exitCode = 1;
    }
}
