const allowedActions = new Set(["create", "change"]);

export function buildDealLogEntry(payload) {
    const { meta = {}, data = null, previous = null } = payload ?? {};

    if (meta.entity !== "deal" || !allowedActions.has(meta.action)) {
        return null;
    }

    const changedFields =
        meta.action === "change" && previous && typeof previous === "object"
            ? Object.keys(previous)
            : [];

    return {
        receivedAt: new Date().toISOString(),
        eventId: meta.id ?? null,
        action: meta.action,
        entity: meta.entity,
        dealId: data?.id ?? meta.entity_id ?? null,
        title: data?.title ?? null,
        pipelineId: data?.pipeline_id ?? null,
        stageId: data?.stage_id ?? null,
        status: data?.status ?? null,
        value: data?.value ?? null,
        currency: data?.currency ?? null,
        changedFields,
        previous,
        data,
        meta,
    };
}

export async function handlePipedriveWebhook(payload) {
    const entry = buildDealLogEntry(payload);

    if (!entry) {
        return { ignored: true };
    }

    const label = entry.action === "create" ? "DEAL CREATED" : "DEAL CHANGED";
    console.log(
        `\n[${label}] #${entry.dealId ?? "unknown"} ${entry.title ?? ""}`.trim()
    );
    console.log(
        JSON.stringify(
            {
                action: entry.action,
                dealId: entry.dealId,
                changedFields: entry.changedFields,
                previous: entry.previous,
                data: entry.data,
            },
            null,
            2
        )
    );

    return { ignored: false, entry };
}
