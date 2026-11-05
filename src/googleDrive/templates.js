import { google } from "googleapis";

export async function getRequiredGoogleDriveTemplates(
    drive,
    requiredSuffixes,
    templatesFolderId
) {
    const allFiles = [];
    let pageToken;

    do {
        const response = await drive.files.list({
            q: `'${templatesFolderId}' in parents and mimeType = 'application/pdf' and trashed = false`,
            fields: "nextPageToken, files(id,name,mimeType)",
            pageSize: 1000,
            pageToken,
            supportsAllDrives: true,
            includeItemsFromAllDrives: true,
        });

        allFiles.push(...(response.data.files ?? []));
        pageToken = response.data.nextPageToken;
    } while (pageToken);

    const templates = [];

    for (const suffix of requiredSuffixes) {
        const matches = allFiles.filter((file) =>
            file.name.toUpperCase().includes(suffix.toUpperCase())
        );

        const dynamicMatches = matches.filter(
            (file) =>
                file.name.includes("[Deal.Feria]") &&
                file.name.includes("[Deal.A_o]")
        );

        const filtered = dynamicMatches.length ? dynamicMatches : matches;

        if (filtered.length !== 1) {
            throw new Error(
                `[GOOGLE DRIVE] Expected one template for ${suffix}, found ${filtered.length}: `
            );
        }

        templates.push({
            id: filtered[0].id,
            name: filtered[0].name,
            type: suffix,
        });
    }

    return templates;
}
