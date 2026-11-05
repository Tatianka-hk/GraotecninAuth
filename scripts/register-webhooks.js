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

const webhooks = [
    // {
    //     action: "create",
    //     name: "Deal create logger",
    //     path: "/webhooks/pipedrive",
    // },
    // {
    //     action: "change",
    //     name: "Deal change logger",
    //     path: "/webhooks/pipedrive",
    // },
    // {
    //     action: "delete",
    //     name: "Deal delete logger",
    //     path: "/webhooks/pipedrive",
    // },
    {
        action: "change",
        name: "Deal descargar PandaDoc",
        path: "/webhooks/pipedrive/descargar",
    },
];

async function createWebhook(config) {
    const body = {
        subscription_url: `${publicBaseUrl}${config.path}`,
        event_action: config.action,
        event_object: "deal",
        name: config.name,
        version: "2.0",
    };

    if (webhookUser && webhookPassword) {
        body.http_auth_user = webhookUser;
        body.http_auth_password = webhookPassword;
    }

    const response = await fetch(`${apiBaseUrl}/webhooks`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "x-api-token": apiToken,
        },
        body: JSON.stringify(body),
    });

    const data = await response.json();

    if (!response.ok || data.success === false) {
        throw new Error(JSON.stringify(data));
    }

    return data;
}

// Register webhooks
for (const config of webhooks) {
    try {
        const result = await createWebhook(config);

        console.log(`✅ Created ${config.name}, id=${result?.data?.id}`);
    } catch (error) {
        console.error(`❌ ${config.name}: ${error.message}`);
        process.exitCode = 1;
    }
}
