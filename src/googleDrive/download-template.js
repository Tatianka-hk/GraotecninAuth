export async function downloadGoogleDrivePdf(drive, fileId) {
    const response = await drive.files.get(
        {
            fileId,
            alt: "media",
            supportsAllDrives: true,
        },
        {
            responseType: "arraybuffer",
        }
    );

    return Buffer.from(response.data);
}
