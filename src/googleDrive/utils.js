import { google } from "googleapis";
import { Readable } from "node:stream";

const auth = new google.auth.GoogleAuth({
    keyFile: process.env.GOOGLE_SERVICE_ACCOUNT_FILE,
    scopes: ["https://www.googleapis.com/auth/drive"],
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
