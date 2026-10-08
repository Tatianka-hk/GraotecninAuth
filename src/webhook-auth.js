import crypto from "node:crypto";

function safeEqual(a, b) {
    const left = Buffer.from(String(a ?? ""));
    const right = Buffer.from(String(b ?? ""));

    if (left.length !== right.length) return false;

    return crypto.timingSafeEqual(left, right);
}

/**
 * Pipedrive authentication
 * Uses HTTP Basic Auth
 */
function authorizePipedrive(req) {
    const expectedUser = process.env.WEBHOOK_USER;
    const expectedPassword = process.env.WEBHOOK_PASSWORD;

    // Optional during local development
    if (!expectedUser || !expectedPassword) {
        return true;
    }

    const header = req.headers.authorization;

    if (!header?.startsWith("Basic ")) {
        return false;
    }

    try {
        const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");

        const separator = decoded.indexOf(":");

        if (separator < 0) {
            return false;
        }

        const user = decoded.slice(0, separator);
        const password = decoded.slice(separator + 1);

        return (
            safeEqual(user, expectedUser) &&
            safeEqual(password, expectedPassword)
        );
    } catch {
        return false;
    }
}

/**
 * Google Sheets authentication
 * Uses x-google-sheets-secret header
 */
function authorizeGoogleSheets(req) {
    const expectedSecret = process.env.GOOGLE_SHEETS_WEBHOOK_SECRET;

    // Optional during local development
    if (!expectedSecret) {
        return true;
    }

    const receivedSecret = req.headers["authorization"].split(" ")[1];

    return safeEqual(receivedSecret, expectedSecret);
}

const authStrategies = {
    pipedrive: authorizePipedrive,
    googleSheets: authorizeGoogleSheets,
};

export function isWebhookAuthorized(req, source) {
    const strategy = authStrategies[source];

    if (!strategy) {
        return false;
    }

    return strategy(req);
}
