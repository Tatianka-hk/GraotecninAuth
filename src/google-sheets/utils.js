import { google } from "googleapis";
import { SHEETS, templateNameSheet, paymentStatusMap } from "./static.js";
import { ALLOWED_FERIAS } from "../pipedrive/static.js";

const auth = new google.auth.GoogleAuth({
    keyFile: process.env.GOOGLE_SERVICE_ACCOUNT_FILE,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
});

const sheets = google.sheets({
    version: "v4",
    auth,
});

export async function findRowByDealId(type, dealId, sheetName) {
    const config = SHEETS[type];

    const { spreadsheetId, dealIdColumn, startRow } = config;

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

export async function appendDealRow(type, sheetName, { dealId, ...dealData }) {
    try {
        const config = SHEETS[type];

        const { spreadsheetId, dealIdColumn } = config;

        const rowNumber = await getFirstVisuallyEmptyRow(type, sheetName);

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

async function getFirstVisuallyEmptyRow(type, sheetName) {
    try {
        const config = SHEETS[type];

        if (!config) {
            throw new Error(`Unknown sheet type: ${type}`);
        }

        const { spreadsheetId, startRow, endColumn = "BD" } = config;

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

export async function updateDealRow(
    type,
    sheetName,
    { rowNumber, ...dealData }
) {
    try {
        const config = SHEETS[type];

        if (!config) {
            throw new Error(`Unknown sheet type: ${type}`);
        }

        const { spreadsheetId } = config;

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
    title,
    nombreStand,
    feria,
    hall,
    numStand,

    ddCalculista,
    ddProfesion,
    ddSuperficie,
    cbe,
    icn,
    pem,
    complexStructures,
}) {
    return [
        {
            range: `'${sheetName}'!A${rowNumber}:D${rowNumber}`,
            values: [
                [title ?? "", feria ?? "", numStand ?? "", nombreStand ?? ""],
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
        {
            range: `'${sheetName}'!E${rowNumber}`,
            values: [[complexStructures?.includes("Rigging") ? "R-CS" : ""]],
        },
        {
            range: `'${sheetName}'!F${rowNumber}`,
            values: [
                [complexStructures?.includes("Double Deck") ? "D-CS" : ""],
            ],
        },
        {
            range: `'${sheetName}'!K${rowNumber}`,
            values: [[complexStructures?.includes("Outdoor") ? "E-CS" : ""]],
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
    billingContact,
    riggingPoints,
    ddSuperficie,
    outdoorSurface,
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
                    billingContact ?? "",
                ],
            ],
        },
        {
            range: `'${sheetName}'!G${rowNumber}`,
            values: [[riggingPoints ? riggingPoints : ""]],
        },
        {
            range: `'${sheetName}'!H${rowNumber}`,
            values: [[ddSuperficie ? ddSuperficie : ""]],
        },
        {
            range: `'${sheetName}'!M${rowNumber}`,
            values: [[outdoorSurface ? outdoorSurface : ""]],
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
export async function markDealDeleted(type, sheetName, dealId) {
    const config = SHEETS[type];

    if (!config) {
        throw new Error(`Unknown sheet type: ${type}`);
    }

    const { spreadsheetId } = config;

    const rowNumber = await findRowByDealId(type, dealId, sheetName);

    if (!rowNumber) {
        console.log(`Deal #${dealId}: row not found in ${type}`);
        return null;
    }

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

    await sheets.spreadsheets.batchUpdate({
        spreadsheetId,

        requestBody: {
            requests: [
                {
                    repeatCell: {
                        range: {
                            sheetId,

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

export function getTargetSheetName(feria, year = new Date().getFullYear()) {
    if (!feria) return null;

    const feriaCode = String(feria)
        .trim()
        .toUpperCase()
        .replace(/\s+\d{2,4}$/, "");
    if (!ALLOWED_FERIAS.has(feriaCode) || Number(year) !== 2027) {
        return null;
    }

    const shortYear = String(year).slice(-2);

    return `${feriaCode} ${shortYear}`;
}

export async function ensureSheetExists(type, sheetName) {
    const config = SHEETS[type];
    if (!config) {
        throw new Error(`Unknown sheet type: ${type}`);
    }

    if (type === "principalAdmin") {
        console.log(`✅ Sheet "${sheetName}" in principalAdmin already exists`);
        return config.sheetName;
    }

    const { spreadsheetId } = config;

    const spreadsheet = await sheets.spreadsheets.get({
        spreadsheetId,
        fields: "sheets.properties",
    });

    const existingSheet = spreadsheet.data.sheets?.find(
        (sheet) => sheet.properties.title === sheetName
    );

    if (existingSheet) {
        console.log(`✅ Sheet "${sheetName}" already exists`);
        return sheetName;
    }

    const templateSheet = spreadsheet.data.sheets?.find(
        (sheet) => sheet.properties.title === templateNameSheet
    );
    if (!templateSheet) {
        throw new Error(`Template sheet "${templateNameSheet}" not found`);
    }
    await sheets.spreadsheets.batchUpdate({
        spreadsheetId,

        requestBody: {
            requests: [
                {
                    duplicateSheet: {
                        sourceSheetId: templateSheet.properties.sheetId,

                        newSheetName: sheetName,
                    },
                },
            ],
        },
    });

    console.log(`✅ Created new tab: ${sheetName}`);

    return sheetName;
}

export async function setCSCreatedTrue(dealId) {
    const type = "principalAdmin";
    const config = SHEETS[type];
    if (!config) {
        throw new Error(`Unknown sheet type: ${type}`);
    }

    const { spreadsheetId, sheetName } = config;

    const row = await findRowByDealId(type, dealId, sheetName);

    if (!row) {
        throw new Error(`Deal #${dealId} not found in ${sheetName}`);
    }

    const range = `'${sheetName.replace(/'/g, "''")}'!P${row}`;

    await sheets.spreadsheets.values.update({
        spreadsheetId,
        range,
        valueInputOption: "USER_ENTERED",
        requestBody: {
            values: [[true]],
        },
    });

    console.log(
        `[GOOGLE SHEETS] CS CREADO = TRUE, deal #${dealId}, row ${row}`
    );

    return { dealId, row, column: "P", value: true };
}

const STRUCTURE_COLUMNS = {
    Rigging: "Z",
    "Double Deck": "AA",
    Over4: "AB",
    Grandstand: "AC",
    Tarima: "AD",
    Carpa: "AE",
    Exterior: "AF",
    Special: "AG",
    "CBE/ICN": "AH",
};

export function getPaymentStatusColumns(complexStructures = []) {
    const structures = Array.isArray(complexStructures)
        ? complexStructures
        : [complexStructures];

    return [
        ...new Set(
            structures
                .map((structure) => STRUCTURE_COLUMNS[structure])
                .filter(Boolean)
        ),
    ];
}
function getSheetsStatus(pipedriveValue) {
    const foundEntry = Object.entries(paymentStatusMap).find(
        ([sheetVal, pipedriveVal]) => pipedriveVal === pipedriveValue
    );

    return foundEntry ? foundEntry[0] : "Carrito pendiente";
}
export async function updatePaymentStatusInSheet({
    sheetName,
    rowNumber,
    complexStructures,
    paymentStatus,
}) {
    if (!paymentStatus) {
        console.log("Payment Status is empty. Skipping.");
        return;
    }

    const columns = getPaymentStatusColumns(complexStructures);

    if (!columns.length) {
        console.log("No matching Complex Structures.");
        return;
    }

    const { spreadsheetId } = SHEETS.principalAdmin;

    const data = columns.map((column) => ({
        range: `'${sheetName.replace(/'/g, "''")}'!${column}${rowNumber}`,
        values: [[getSheetsStatus(paymentStatus)]],
    }));

    const response = await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId,
        requestBody: {
            valueInputOption: "RAW",
            data,
        },
    });

    console.log(
        `✅ Payment Status updated in ${columns.join(", ")}${rowNumber}`
    );

    return response.data;
}
