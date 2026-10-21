import { google } from "googleapis";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const redirectUri = process.env.GOOGLE_REDIRECT_URI;
const tokenPath = resolve(
    process.env.GOOGLE_DRIVE_TOKEN_FILE ||
        "./credentials/google-drive-token.json"
);

const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    redirectUri
);

const callbackUrl = new URL(redirectUri);

const state = randomBytes(32).toString("hex");

const authUrl = oauth2Client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: ["https://www.googleapis.com/auth/drive"],
    state,
});

const server = createServer(async (req, res) => {
    const url = new URL(req.url, redirectUri);

    if (url.pathname !== callbackUrl.pathname) {
        res.writeHead(404).end("Not found");
        return;
    }

    if (url.searchParams.get("state") !== state) {
        res.writeHead(403).end("Invalid OAuth state");
        return;
    }

    const code = url.searchParams.get("code");

    if (!code) {
        res.writeHead(400).end(
            url.searchParams.get("error") || "Missing authorization code"
        );
        server.close();
        return;
    }

    try {
        const { tokens } = await oauth2Client.getToken(code);

        if (!tokens.refresh_token) {
            throw new Error("Google did not return refresh_token");
        }

        await mkdir(dirname(tokenPath), { recursive: true });
        await writeFile(
            tokenPath,
            JSON.stringify({ refresh_token: tokens.refresh_token }, null, 2),
            { mode: 0o600 }
        );

        res.writeHead(200, {
            "Content-Type": "text/plain; charset=utf-8",
        });
        res.end("Google Drive connected. You can close this tab.");

        console.log("[GOOGLE] OAuth authorization successful");
        console.log("[GOOGLE] Token saved to:", tokenPath);
    } catch (error) {
        console.error("[GOOGLE] OAuth error:", error.message);
        res.writeHead(500).end("OAuth authorization failed");
    } finally {
        server.close();
    }
});

server.listen(Number(callbackUrl.port || 80), "127.0.0.1", () => {
    console.log("Open this URL in your browser:");
    console.log(authUrl);
});
