export const SHEETS = {
    controlVisados: {
        spreadsheetId: process.env.CONTROL_VISADOS_SPREADSHEET_ID,
        sheetName: process.env.CONTROL_VISADOS_SHEET_NAME,
        dealIdColumn: "AR",
        statusColumn: "AS",
        startRow: 4,
    },

    principalAdmin: {
        spreadsheetId: process.env.PRINCIPAL_ADMIN_SPREADSHEET_ID,
        sheetName: process.env.PRINCIPAL_ADMIN_SHEET_NAME,
        dealIdColumn: "AM",
        statusColumn: "AN",
        startRow: 4,
    },
};

export const sheetTypes = ["controlVisados", "principalAdmin"];
