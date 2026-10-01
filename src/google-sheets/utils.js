import { google } from "googleapis";
import { SHEETS } from "./static.js";

const auth = new google.auth.GoogleAuth({
    keyFile: process.env.GOOGLE_SERVICE_ACCOUNT_FILE,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
});

const sheets = google.sheets({
    version: "v4",
    auth,
});

export async function findRowByDealId(type, dealId) {
    const config = SHEETS[type];

    const { spreadsheetId, sheetName, dealIdColumn, startRow } = config;

    const response = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `'${sheetName}'!${dealIdColumn}${startRow}:${dealIdColumn}`,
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

export async function appendDealRow(type, { dealId, ...dealData }) {
    try {
        const config = SHEETS[type];
        console.log("config");
        console.log(config);

        const { spreadsheetId, sheetName, dealIdColumn } = config;
        console.log(sheetName);

        const rowNumber = await getFirstVisuallyEmptyRow(type);

        const data = buildRowData(type, {
            sheetName,
            rowNumber,
            ...dealData,
        });

        data.push({
            range: `'${sheetName}'!${dealIdColumn}${rowNumber}`,
            values: [[dealId]],
        });

        const response = await sheets.spreadsheets.values.batchUpdate({
            spreadsheetId,

            requestBody: {
                valueInputOption: "USER_ENTERED",
                data,
            },
        });

        console.log(`✅ ${type}: created row ${rowNumber}`);

        return response.data;
    } catch (error) {
        console.error("Error appending deal row:", error.message);
    }
}

async function getFirstVisuallyEmptyRow(type) {
    try {
        const config = SHEETS[type];

        if (!config) {
            throw new Error(`Unknown sheet type: ${type}`);
        }

        const { spreadsheetId, sheetName, startRow, endColumn = "BD" } = config;

        console.log("getFirstVisuallyEmptyRow");
        console.log(spreadsheetId);
        console.log(sheetName);
        console.log(startRow);
        console.log(endColumn);

        const response = await sheets.spreadsheets.values.get({
            spreadsheetId,
            range: `'${sheetName}'!A${startRow}:${endColumn}`,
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

        return startRow + rows.length;
    } catch (error) {
        console.error(
            `google-sheets/utils: Error getting first visually empty row:`,
            error.message
        );
    }
}

export async function updateDealRow(type, { rowNumber, ...dealData }) {
    try {
        const config = SHEETS[type];

        if (!config) {
            throw new Error(`Unknown sheet type: ${type}`);
        }

        const { spreadsheetId, sheetName } = config;

        const data = buildRowData(type, {
            sheetName,
            rowNumber,
            ...dealData,
        });

        const response = await sheets.spreadsheets.values.batchUpdate({
            spreadsheetId,

            requestBody: {
                valueInputOption: "USER_ENTERED",
                data,
            },
        });

        console.log(`✅ Updated Google Sheet row ${rowNumber} in ${type}`);

        return response.data;
    } catch (error) {
        console.error(
            `google-sheets/utils: Error updating ${type} deal row:`,
            error.message
        );

        throw error;
    }
}

function buildControlVisadosRowData({
    sheetName,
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
function buildPrincipalAdministrationRowData({
    sheetName,
    rowNumber,
    nombreStand,
    feria,
    hall,
    numStand,
    title,
}) {
    return [
        {
            range: `'${sheetName}'!A${rowNumber}:F${rowNumber}`,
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
    ];
}

function buildRowData(type, data) {
    switch (type) {
        case "controlVisados":
            return buildControlVisadosRowData(data);

        case "principalAdmin":
            return buildPrincipalAdministrationRowData(data);

        default:
            throw new Error(`Unknown sheet type: ${type}`);
    }
}
export async function markDealDeleted(type, dealId) {
    const config = SHEETS[type];

    if (!config) {
        throw new Error(`Unknown sheet type: ${type}`);
    }

    const { spreadsheetId, sheetName } = config;

    const rowNumber = await findRowByDealId(type, dealId);

    if (!rowNumber) {
        console.log(`Deal #${dealId}: row not found in ${type}`);
        return null;
    }

    // Отримуємо sheetId і кількість колонок
    const spreadsheet = await sheets.spreadsheets.get({
        spreadsheetId,
        fields: "sheets.properties",
    });

    const sheet = spreadsheet.data.sheets.find(
        (item) => item.properties.title === sheetName
    );

    if (!sheet) {
        throw new Error(`Sheet "${sheetName}" not found`);
    }

    const sheetId = sheet.properties.sheetId;
    const columnCount = sheet.properties.gridProperties.columnCount;

    // Фарбуємо весь рядок у червоний
    await sheets.spreadsheets.batchUpdate({
        spreadsheetId,

        requestBody: {
            requests: [
                {
                    repeatCell: {
                        range: {
                            sheetId,

                            // Google API використовує index з 0
                            startRowIndex: rowNumber - 1,
                            endRowIndex: rowNumber,

                            startColumnIndex: 0,
                            endColumnIndex: columnCount,
                        },

                        cell: {
                            userEnteredFormat: {
                                backgroundColor: {
                                    red: 1,
                                    green: 0,
                                    blue: 0,
                                },

                                textFormat: {
                                    foregroundColor: {
                                        red: 1,
                                        green: 1,
                                        blue: 1,
                                    },
                                },
                            },
                        },

                        fields: "userEnteredFormat.backgroundColor,userEnteredFormat.textFormat.foregroundColor",
                    },
                },
            ],
        },
    });

    console.log(`🗑️ Deal #${dealId} marked red in ${type}, row ${rowNumber}`);

    return rowNumber;
}
