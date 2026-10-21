import { google } from "googleapis";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const tokenPath = resolve(
    process.env.GOOGLE_DRIVE_TOKEN_FILE ||
        "./credentials/google-drive-token.json"
);

const { refresh_token } = JSON.parse(readFileSync(tokenPath, "utf8"));

if (!refresh_token) {
    throw new Error("Missing Google Drive refresh token");
}

const auth = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
);

auth.setCredentials({ refresh_token });

export const drive = google.drive({
    version: "v3",
    auth,
});
