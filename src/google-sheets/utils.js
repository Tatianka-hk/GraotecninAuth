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

const DEAL_ID_COLUMN = "AR";

export async function findRowByDealId(dealId) {
    const startRow = 4;

    const response = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `'${sheetName}'!${DEAL_ID_COLUMN}${startRow}:${DEAL_ID_COLUMN}`,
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
export async function appendDealRow({ dealId, ...dealData }) {
    try {
        const rowNumber = await getFirstVisuallyEmptyRow();

        const data = buildDealRowData({
            rowNumber,
            ...dealData,
        });

        // додаємо technical Deal ID у BE
        data.push({
            range: `'${sheetName}'!${DEAL_ID_COLUMN}${rowNumber}`,
            values: [[dealId]],
        });

        const response = await sheets.spreadsheets.values.batchUpdate({
            spreadsheetId,

            requestBody: {
                valueInputOption: "USER_ENTERED",
                data,
            },
        });

        console.log(`✅ Created Google Sheet row ${rowNumber}`);

        return response.data;
    } catch (error) {
        console.error(
            "google-sheets/utils: Error creating deal row:",
            error.message
        );

        throw error;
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

export async function updateDealRow({ rowNumber, ...dealData }) {
    try {
        const response = await sheets.spreadsheets.values.batchUpdate({
            spreadsheetId,

            requestBody: {
                valueInputOption: "USER_ENTERED",
                data: buildDealRowData({
                    rowNumber,
                    ...dealData,
                }),
            },
        });

        console.log(`✅ Updated Google Sheet row ${rowNumber}`);

        return response.data;
    } catch (error) {
        console.error(
            "google-sheets/utils: Error updating deal row:",
            error.message
        );

        throw error;
    }
}

function buildDealRowData({
    rowNumber,
    nombreStand,
    feria,
    hall,
    numStand,
    title,
    ddCalculista,
    ddProfesion,
    ddSuperficie,
    cbe,
    icn,
    pem,
}) {
    return [
        {
            range: `'${sheetName}'!A${rowNumber}:D${rowNumber}`,
            values: [
                [nombreStand ?? "", feria ?? "", hall ?? "", numStand ?? ""],
            ],
        },

        {
            range: `'${sheetName}'!O${rowNumber}:Q${rowNumber}`,
            values: [
                [ddSuperficie ?? "", ddCalculista ?? "", ddProfesion ?? ""],
            ],
        },
        {
            range: `'${sheetName}'!M${rowNumber}:N${rowNumber}`,
            values: [[cbe ?? false, icn ?? false]],
        },
        {
            range: `'${sheetName}'!R${rowNumber}`,
            values: [[`=O${rowNumber}*641*224/1000`]],
        },
    ];
}
