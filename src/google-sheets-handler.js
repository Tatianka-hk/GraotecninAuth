const allowedEventTypes = new Set(["edit", "change"]);

export function buildGoogleSheetsLogEntry(payload) {
    if (!payload || !allowedEventTypes.has(payload.eventType)) {
        return null;
    }

    return {
        receivedAt: new Date().toISOString(),
        source: "google_sheets",
        eventType: payload.eventType,
        spreadsheetId: payload.spreadsheetId ?? null,
        spreadsheetName: payload.spreadsheetName ?? null,
        sheetId: payload.sheetId ?? null,
        sheetName: payload.sheetName ?? null,
        range: payload.range ?? null,
        row: payload.row ?? null,
        column: payload.column ?? null,
        numRows: payload.numRows ?? null,
        numColumns: payload.numColumns ?? null,
        oldValue: payload.oldValue ?? null,
        value: payload.value ?? null,
        values: payload.values ?? null,
        displayValues: payload.displayValues ?? null,
        formulas: payload.formulas ?? null,
        changeType: payload.changeType ?? null,
        eventTimestamp: payload.timestamp ?? null,
        payload,
    };
}

export async function handleGoogleSheetsWebhook(payload) {
    const entry = buildGoogleSheetsLogEntry(payload);

    if (!entry) {
        return { ignored: true };
    }

    if (entry.eventType === "edit") {
        console.log(
            `\n[SHEET EDIT] ${entry.spreadsheetName ?? ""} / ${
                entry.sheetName ?? ""
            } ${entry.range ?? ""}`.trim()
        );
        console.log(
            JSON.stringify(
                {
                    eventType: entry.eventType,
                    sheetName: entry.sheetName,
                    range: entry.range,
                    oldValue: entry.oldValue,
                    value: entry.value,
                    values: entry.values,
                },
                null,
                2
            )
        );
    } else {
        console.log(
            `\n[SHEET CHANGE] ${entry.spreadsheetName ?? ""} ${
                entry.changeType ?? ""
            }`.trim()
        );
        console.log(
            JSON.stringify(
                {
                    eventType: entry.eventType,
                    changeType: entry.changeType,
                    spreadsheetName: entry.spreadsheetName,
                },
                null,
                2
            )
        );
    }

    return { ignored: false, entry };
}
