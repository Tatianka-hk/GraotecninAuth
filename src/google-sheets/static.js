export const SHEETS = {
    controlVisados: {
        spreadsheetId: process.env.CONTROL_VISADOS_SPREADSHEET_ID,
        sheetName: process.env.CONTROL_VISADOS_SHEET_NAME,
        dealIdColumn: "AX",
        statusColumn: "AS",
        startRow: 6,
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
export const templateNameSheet = "Template";

export const paymentStatusMap = {
    "Carrito hecho": "Carrito hecho",
    "Carrito parcialmente hecho": "Carrito parcialmente pagado",
    "Carrito pendiente": "(Ninguno)",
    "Carrito pagado": "Pagado",
    Facturado: "Cliente Histórico",
};
