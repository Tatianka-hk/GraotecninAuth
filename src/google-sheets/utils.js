import { google } from "googleapis";

const auth = new google.auth.GoogleAuth({
    keyFile: process.env.GOOGLE_SERVICE_ACCOUNT_FILE,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
});

const sheets = google.sheets({
    version: "v4",
    auth,
});

const spreadsheetId = process.env.GOOGLE_SPREADSHEET_ID;

const sheetName = process.env.GOOGLE_SHEET_NAME;

export async function findRowByDealId(dealId) {
    const startRow = 4;

    const response = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `'${sheetName}'!BE${startRow}:BE`,
    });

    const rows = response.data.values ?? [];

    const index = rows.findIndex(
        (row) => String(row[0] ?? "").trim() === String(dealId ?? "").trim()
    );

    if (index === -1) {
        return null;
    }

    return index + startRow;
}
export async function appendDealRow({
    dealId,
    nombreStand,
    feria,
    hall,
    numStand,
    title,
}) {
    try {
        /*
        A  = index 0
        B  = 1
        C  = 2
        D  = 3
        E  = 4

        BE = column 57 => index 56
    */

        const row = Array(57).fill("");

        row[0] = nombreStand ?? "";
        row[1] = feria ?? "";
        row[2] = hall ?? "";
        row[3] = numStand ?? "";
        row[4] = title ?? "";

        // technical ID
        row[56] = dealId;

        const rowNumber = await getFirstVisuallyEmptyRow();

        const response = await sheets.spreadsheets.values.append({
            spreadsheetId,

            range: `'${sheetName}'!A${rowNumber}:BE${rowNumber}`,

            valueInputOption: "USER_ENTERED",

            insertDataOption: "INSERT_ROWS",

            requestBody: {
                values: [row],
            },
        });

        return response.data;
    } catch (error) {
        console.error(
            "google-sheets/utils: Error appending deal row:",
            error.message
        );
    }
}

async function getFirstVisuallyEmptyRow() {
    const startRow = 4;

    const response = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `'${sheetName}'!A${startRow}:BD`,
        majorDimension: "ROWS",
        valueRenderOption: "FORMATTED_VALUE",
    });

    const rows = response.data.values ?? [];

    for (let i = 0; i < rows.length; i++) {
        const row = rows[i] ?? [];

        const isVisuallyEmpty = row.every(
            (value) => String(value ?? "").trim() === ""
        );

        if (isVisuallyEmpty) {
            return startRow + i;
        }
    }

    // якщо серед отриманих рядків немає порожнього,
    // беремо наступний
    return startRow + rows.length;
}

export async function updateDealRow({
    rowNumber,
    nombreStand,
    feria,
    hall,
    numStand,
    title,
}) {
    try {
        const response = await sheets.spreadsheets.values.update({
            spreadsheetId,

            range: `'${sheetName}'!A${rowNumber}:E${rowNumber}`,

            valueInputOption: "USER_ENTERED",

            requestBody: {
                values: [
                    [
                        nombreStand ?? "",
                        feria ?? "",
                        hall ?? "",
                        numStand ?? "",
                        title ?? "",
                    ],
                ],
            },
        });

        return response.data;
    } catch (error) {
        console.error(
            "google-sheets/utils: Error updating deal row:",
            error.message
        );

        throw error;
    }
}
