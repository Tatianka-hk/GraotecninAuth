import http from "node:http";
import { parseJsonBody } from "./parse-json.js";
import {
    handlePipedriveWebhook,
    handlePandaDocDownloadWebhook,
} from "./pipedrive/handlers.js";
import { handleGoogleSheetsWebhook } from "./google-sheets/handlers.js";
import { isWebhookAuthorized } from "./webhook-auth.js";

const port = Number(process.env.PORT || 3000);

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
            const payload = await parseJsonBody(req);
            await handlePandaDocDownloadWebhook(payload);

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
