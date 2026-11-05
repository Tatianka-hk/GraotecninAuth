import {
    CS_GENERATED_STAGE_ID,
    ALLOWED_FERIAS,
    FERIA_FIELD,
    STRUCTURE_TEMPLATE_MAPPING,
    ROOM_TEMPLATE_MAPPING,
} from "./static.js";

import { getFieldLabels } from "./utils.js";

export const validateWebhookPayload = async (meta, data, previous) => {
    if (meta?.action !== "change") {
        return false;
    }

    const dealId = data?.id ?? meta?.entity_id;

    if (!dealId) {
        console.log("[PANDADOC] Deal ID missing");
        return false;
    }

    // Validate stage configuration
    if (
        !Number.isInteger(CS_GENERATED_STAGE_ID) ||
        CS_GENERATED_STAGE_ID <= 0
    ) {
        throw new Error("Invalid CS_GENERATED_STAGE_ID");
    }

    // Validate current stage
    const currentStageId = data?.stage_id;

    if (Number(currentStageId) !== CS_GENERATED_STAGE_ID) {
        console.log("[PANDADOC] Deal is not in CS Generated");
        return false;
    }

    // Check that the stage was actually changed
    const previousStageId = previous?.stage_id;

    if (previousStageId == null) {
        console.log("[PANDADOC] Stage was not changed");
        return false;
    }

    if (Number(previousStageId) === CS_GENERATED_STAGE_ID) {
        console.log("[PANDADOC] Deal already in CS Created");
        return false;
    }

    // Validate feria
    const feriaLabels = await getFieldLabels(FERIA_FIELD, data);
    const feria = feriaLabels[0];

    if (!feria || !ALLOWED_FERIAS.has(feria)) {
        console.log("[PANDADOC] Feria not allowed:", feria);
        return false;
    }

    return feria;
};

export const getRequiredTemplateSuffixes = async (deal) => {
    if (!deal?.id) {
        throw new Error("Missing Pipedrive deal");
    }

    const structures = await getFieldLabels("Complex Structures", deal);
    console.log("[PIPEDRIVE] Structures:", structures);

    const roomTypes = await getFieldLabels("Tipo Salas", deal);

    console.log("[PIPEDRIVE] Structures:", structures);
    console.log("[PIPEDRIVE] Room types:", roomTypes);

    const requiredSuffixes = new Set();
    const ignoredStructures = new Set(["None"]);

    for (const structure of structures) {
        if (ignoredStructures.has(structure)) {
            continue;
        }

        const suffixes = STRUCTURE_TEMPLATE_MAPPING[structure];

        if (!suffixes) {
            throw new Error(`No template mapping for structure: ${structure}`);
        }

        suffixes.forEach((suffix) => requiredSuffixes.add(suffix));
    }

    for (const roomType of roomTypes) {
        const suffixes = ROOM_TEMPLATE_MAPPING[roomType];

        if (!suffixes) {
            throw new Error(`No template mapping for room type: ${roomType}`);
        }

        suffixes.forEach((suffix) => requiredSuffixes.add(suffix));
    }

    if (requiredSuffixes.size === 0) {
        throw new Error(`No required PDF templates for deal ${deal.id}`);
    }

    console.log("[PDF] Required suffixes:", [...requiredSuffixes]);

    return [...requiredSuffixes];
};

export const moveDealToStage = async (dealId, stageId) => {
    if (!dealId || !stageId) {
        throw new Error("Missing dealId or stageId");
    }

    const apiBaseUrl = (
        process.env.PIPEDRIVE_API_BASE_URL || "https://api.pipedrive.com/v1"
    ).replace(/\/$/, "");

    const response = await fetch(`${apiBaseUrl}/deals/${dealId}`, {
        method: "PUT",
        headers: {
            "Content-Type": "application/json",
            "x-api-token": process.env.PIPEDRIVE_API_TOKEN,
        },
        body: JSON.stringify({
            stage_id: Number(stageId),
        }),
    });

    const result = await response.json();

    if (!response.ok || result.success === false) {
        throw new Error(
            `Failed to move deal ${dealId}: ${JSON.stringify(result)}`
        );
    }

    console.log(`[PIPEDRIVE] Deal ${dealId} moved to stage ${stageId}`);

    return result.data;
};
