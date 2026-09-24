import { getOptionLabel, getCustomFieldValue } from "./utils.js";
import {
    appendDealRow,
    updateDealRow,
    findRowByDealId,
} from "../google-sheets/utils.js";
import { PIPEDRIVE_FIELDS } from "./static.js";

export async function handlePipedriveWebhook(payload) {
    try {
        const { data, meta } = payload;

        const action = meta?.action;

        console.log(`[DEAL ${action}] #${data?.id} ${data?.title}`);

        if (action === "create") {
            await handleDealCreated(data);
        }

        if (action === "change") {
            handleDealChanged(data);
        }
    } catch (error) {
        console.error("Error handling Pipedrive webhook:", error.message);
    }
}

async function handleDealCreated(deal) {
    try {
        // const existingRow = await findRowByDealId(deal.id);

        // if (existingRow) {
        //     console.log(`Deal #${deal.id} already exists in row ${existingRow}`);

        //     return;
        // }

        const nombreStand = getCustomFieldValue(
            deal,
            PIPEDRIVE_FIELDS.nombreStand
        );

        const numStand = getCustomFieldValue(deal, PIPEDRIVE_FIELDS.numStand);

        /*
         * Feria — enum
         */

        const feriaField = deal.custom_fields?.[PIPEDRIVE_FIELDS.feria];

        let feria = null;

        if (feriaField?.id) {
            feria = await getOptionLabel(PIPEDRIVE_FIELDS.feria, feriaField.id);
        }

        /*
         * Hall:
         * якщо це varchar — getCustomFieldValue()
         * якщо enum — зробимо так само,
         * як Feria.
         */

        const hallField = deal.custom_fields?.[PIPEDRIVE_FIELDS.hall];
        let hall = null;

        console.log(hallField);

        if (hallField?.values?.id) {
            hall = await getOptionLabel(
                PIPEDRIVE_FIELDS.hall,
                hallField.values.id
            );
        }

        console.log(
            "\n",
            "nombreStand: ",
            nombreStand,
            "\n",
            "feria: ",
            feria,

            "\n",
            "hall: ",
            hall,
            "\n",
            "numStand: ",
            numStand,
            "\n",
            "title: ",
            deal.title,
            "id: ",
            deal.id
        );

        await appendDealRow({
            dealId: deal.id,

            nombreStand,

            feria,

            hall,

            numStand,

            title: deal.title,
        });

        console.log(`✅ Created Google Sheet row for Deal #${deal.id}`);
    } catch (error) {
        console.error("Error handling deal create:", error.message);
    }
}

async function handleDealChanged(deal) {
    try {
        // if (!generalInformationChanged(previous)) {
        //     console.log(`Deal #${deal.id}: General Information not changed`);

        //     return;
        // }

        const rowNumber = await findRowByDealId(deal.id);

        if (!rowNumber) {
            console.log(`Deal #${deal.id}: row not found in Google Sheet`);

            return;
        }

        const nombreStand = getCustomFieldValue(
            deal,
            PIPEDRIVE_FIELDS.nombreStand
        );

        const numStand = getCustomFieldValue(deal, PIPEDRIVE_FIELDS.numStand);

        /*
         * FERIA
         */
        const feriaField = deal.custom_fields?.[PIPEDRIVE_FIELDS.feria];

        let feria = "";

        if (feriaField?.id) {
            feria = await getOptionLabel(PIPEDRIVE_FIELDS.feria, feriaField.id);
        }

        /*
         * HALL
         *
         * Hall у тебе type=set:
         *
         * {
         *   type: "set",
         *   values: [
         *      { id: 106 }
         *   ]
         * }
         */
        const hallField = deal.custom_fields?.[PIPEDRIVE_FIELDS.hall];

        let hall = "";

        if (hallField?.values?.length) {
            const hallLabels = await Promise.all(
                hallField.values.map((option) =>
                    getOptionLabel(PIPEDRIVE_FIELDS.hall, option.id)
                )
            );

            hall = hallLabels.filter(Boolean).join(", ");
        }

        console.log(
            "\nUpdating General Information",
            "\nrow:",
            rowNumber,
            "\nnombreStand:",
            nombreStand,
            "\nferia:",
            feria,
            "\nhall:",
            hall,
            "\nnumStand:",
            numStand,
            "\ntitle:",
            deal.title
        );

        await updateDealRow({
            rowNumber,

            nombreStand,
            feria,
            hall,
            numStand,

            title: deal.title,
        });

        console.log(
            `✅ Updated Google Sheet row ${rowNumber} for Deal #${deal.id}`
        );
    } catch (error) {
        console.error("Error handling deal change:", error.message);
    }
}
