import http from "node:http";
import { parseJsonBody } from "./parse-json.js";
import {
    handlePipedriveWebhook,
    handlePandaDocDownloadWebhook,
} from "./pipedrive/handlers.js";
import { handleGoogleSheetsWebhook } from "./google-sheets/handlers.js";
import { isWebhookAuthorized } from "./webhook-auth.js";
import { google } from "googleapis";
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const port = Number(process.env.PORT || 3000);

const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
);

const oauthStates = new Map();

const GOOGLE_DRIVE_TOKEN_FILE = resolve(
    process.env.GOOGLE_DRIVE_TOKEN_FILE ||
        "./credentials/google-drive-token.json"
);

function sendJson(res, statusCode, body) {
    res.writeHead(statusCode, {
        "content-type": "application/json; charset=utf-8",
    });
    res.end(JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

    if (req.method === "GET" && url.pathname === "/health") {
        return sendJson(res, 200, {
            ok: true,
            service: "pipedrive-deal-webhook-logger",
            logFile: getLogFilePath(),
        });
    }

    if (req.method === "POST" && url.pathname === "/webhooks/pipedrive") {
        if (!isWebhookAuthorized(req, "pipedrive")) {
            res.writeHead(401, {
                "Content-Type": "application/json",
            });

            res.end(
                JSON.stringify({
                    error: "Unauthorized",
                })
            );

            return;
        }
        try {
            const payload = await parseJsonBody(req);
            await handlePipedriveWebhook(payload);

            // Pipedrive needs a successful 2xx response after delivery.
            return sendJson(res, 200, {
                ok: true,
            });
        } catch (error) {
            console.error("[WEBHOOK ERROR]", error);
            return sendJson(res, error.statusCode || 500, {
                ok: false,
                error: error.message || "Internal Server Error",
            });
        }
    }

    if (
        req.method === "POST" &&
        url.pathname === "/webhooks/pipedrive/descargar"
    ) {
        try {
            console.log("[PANDADOC] Received download webhook");
            const payload = await parseJsonBody(req);
            await handlePandaDocDownloadWebhook(payload);

            // Pipedrive needs a successful 2xx response after delivery.
            return sendJson(res, 200, {
                ok: true,
            });
        } catch (error) {
            console.error("[WEBHOOK ERROR]", error);
            return sendJson(res, 200, {
                ok: true,
            });
            // return sendJson(res, error.statusCode || 500, {
            //     ok: false,
            //     error: error.message || "Internal Server Error",
            // });
        }
    }

    if (req.method === "POST" && url.pathname === "/webhooks/google-sheets") {
        if (!isWebhookAuthorized(req, "googleSheets")) {
            res.writeHead(401, {
                "Content-Type": "application/json",
            });

            res.end(
                JSON.stringify({
                    error: "Unauthorized",
                })
            );

            return;
        }
        try {
            const payload = await parseJsonBody(req);
            const result = await handleGoogleSheetsWebhook(payload);

            return sendJson(res, 200, {
                ok: true,
                ignored: result.ignored,
            });
        } catch (error) {
            console.error("[GOOGLE SHEETS WEBHOOK ERROR]", error);
            return sendJson(res, error.statusCode || 500, {
                ok: false,
                error: error.message || "Internal Server Error",
            });
        }
    }
    if (req.method === "GET" && url.pathname === "/oauth/google/start") {
        // Protect setup endpoint with a secret
        const setupSecret = process.env.GOOGLE_OAUTH_SETUP_SECRET;

        if (
            !setupSecret ||
            req.headers.authorization !== `Bearer ${setupSecret}`
        ) {
            return sendJson(res, 403, {
                ok: false,
                error: "Forbidden",
            });
        }

        const state = randomBytes(32).toString("hex");

        oauthStates.set(state, Date.now());

        const authUrl = oauth2Client.generateAuthUrl({
            access_type: "offline",
            prompt: "consent",
            scope: ["https://www.googleapis.com/auth/drive"],
            state,
        });

        console.log("[GOOGLE OAUTH] Authorization URL generated");

        return sendJson(res, 200, {
            ok: true,
            authUrl,
        });
    }

    // Handle Google OAuth callback
    if (req.method === "GET" && url.pathname === "/oauth/google/callback") {
        const code = url.searchParams.get("code");
        const state = url.searchParams.get("state");
        const googleError = url.searchParams.get("error");

        if (googleError) {
            return sendJson(res, 400, {
                ok: false,
                error: "Google authorization was denied",
            });
        }

        const createdAt = oauthStates.get(state);

        // One-time state validation, expires in 10 minutes
        if (!createdAt || Date.now() - createdAt > 600000) {
            oauthStates.delete(state);

            return sendJson(res, 403, {
                ok: false,
                error: "Invalid or expired OAuth state",
            });
        }

        oauthStates.delete(state);

        if (!code) {
            return sendJson(res, 400, {
                ok: false,
                error: "Missing authorization code",
            });
        }

        try {
            const { tokens } = await oauth2Client.getToken(code);

            if (!tokens.refresh_token) {
                throw new Error("Google did not return refresh_token");
            }

            await mkdir(dirname(GOOGLE_DRIVE_TOKEN_FILE), {
                recursive: true,
            });

            await writeFile(
                GOOGLE_DRIVE_TOKEN_FILE,
                JSON.stringify(
                    {
                        refresh_token: tokens.refresh_token,
                    },
                    null,
                    2
                ),
                { mode: 0o600 }
            );

            console.log("[GOOGLE DRIVE] OAuth authorization successful");
            console.log("[GOOGLE DRIVE] Token saved:", GOOGLE_DRIVE_TOKEN_FILE);

            return sendJson(res, 200, {
                ok: true,
                message: "Google Drive connected successfully",
            });
        } catch (error) {
            console.error("[GOOGLE OAUTH ERROR]", error.message);

            return sendJson(res, 500, {
                ok: false,
                error: "Google authorization failed",
            });
        }
    }

    return sendJson(res, 404, { ok: false, error: "Not found" });
});

server.listen(port, () => {
    console.log(
        `Pipedrive webhook logger listening on http://localhost:${port}`
    );
    console.log(`Webhook endpoint: POST /webhooks/pipedrive`);
    console.log("Google Sheets endpoint: POST /webhooks/google-sheets");
    console.log(`Health check: GET /health`);
});
