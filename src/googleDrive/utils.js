import { google } from "googleapis";
import { Readable } from "node:stream";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Google OAuth 2.0
const tokenPath = resolve(
    process.env.GOOGLE_DRIVE_TOKEN_FILE ||
        "./credentials/google-drive-token.json"
);

console.log(`[GOOGLE DRIVE] Using token file: ${tokenPath}`);

const { refresh_token } = JSON.parse(readFileSync(tokenPath, "utf8"));

console.log(`[GOOGLE DRIVE] Using refresh token: ${refresh_token}`);

if (!refresh_token) {
    throw new Error("[GOOGLE DRIVE] Missing refresh token");
}

const auth = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
);

auth.setCredentials({
    refresh_token,
});

const drive = google.drive({
    version: "v3",
    auth,
});

export const uploadPdfToGoogleDrive = async (
    buffer,
    fileName,
    folderId = process.env.GOOGLE_DRIVE_FOLDER_ID
) => {
    if (!buffer?.length) {
        throw new Error("Missing PDF data");
    }

    if (!fileName || !folderId) {
        throw new Error("Missing fileName or folderId");
    }

    console.log(`[GOOGLE DRIVE] Uploading: ${fileName}`);
    console.log(`[GOOGLE DRIVE] Folder: ${folderId}`);

    const response = await drive.files.create({
        requestBody: {
            name: fileName,
            mimeType: "application/pdf",
            parents: [folderId],
        },
        media: {
            mimeType: "application/pdf",
            body: Readable.from(buffer),
        },
        fields: "id,name,webViewLink",
        supportsAllDrives: true,
    });

    console.log(`[GOOGLE DRIVE] Uploaded: ${response.data.name}`);

    return response.data;
};

export const findGoogleDriveFolder = async (parentFolderId, folderName) => {
    const response = await drive.files.list({
        q: `'${parentFolderId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
        fields: "nextPageToken,files(id,name)",
        pageSize: 1000,
        supportsAllDrives: true,
        includeItemsFromAllDrives: true,
    });

    const folder = response.data.files?.find(
        (file) => file.name === folderName
    );

    if (!folder) {
        throw new Error(`Google Drive folder not found: ${folderName}`);
    }

    return folder.id;
};
