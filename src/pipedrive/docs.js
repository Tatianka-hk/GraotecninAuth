import { pandaDocRequest } from "../panda-doc/integrations.js";
import { PIPEDRIVE_FIELDS } from "../pipedrive/static.js";
import { getCustomFieldValue, getFieldLabels } from "./utils.js";

// PandaDoc variable/merge field → Pipedrive field
const FIELD_MAPPING = {
    "Deal.Title": "title",
    "Deal.Feria": "feria",
    "Deal.A_o": "año",
    "Deal.ExpectedCloseDate": "Fecha de cierre prevista",
    "Deal.Nombre_Stand": "nombreStand",
    "Deal.N__Stand": "numStand",
    "Deal.Nombre_Responsable.Name": "DD Calculista",
    "Deal.Profesi_n_Responsable": "DD Profesión",
    "Deal.Recinto": "Recinto",
    "Deal.C_Superficie": "DD Superficie",
    "Deal.Hall": "hall",

    "Deal.Billing_Contact": "Billing Contact",

    "Deal.DD_Calculista_Correcto": "DD Calculista Correcto",
    "Deal.DD_Profesi_n": "DD Profesión",
    "Deal.DD_Superficie__m2_": "DD Superficie",
    "Deal.PersonName": "Persona de contacto",
    "DD.PEM": "calculatedPEM",
    "DD.TotalBruto": "calculatedTotalBruto",
    "DD.IVA": "calculatedIVA",
    "DD.Total": "calculatedTotal",
    "Deal.DD_Calculista.Name": "DD Calculista Correcto",
    "Deal.DD_Materialidad_Perfiler_a": "DD Materialidad Perfilería",
    "Deal.DD_Perfil_Pilares__mm_x_mm_": "DD Perfil Pilares (mm x mm)",
    "Deal.DD_Perfil_Vigas__mm_x_mm_": "DD Perfil Vigas (mm x mm)",
    "Deal.DD_Anchura_Escalera__m_": "DD Anchura Escalera (m)",
    "Deal.DD_Huella_Escalera__cm_": "DD Huella Escalera (cm)",
    "Deal.DD_Contrahuella_Escalera__cm_": "DD Huella Escalera (cm)",
    "Deal.DD_Medidas_Barandilla__m_": "DD Medidas Barandilla (m)",
    "Deal.DD_Cruces_San_Andr_s": "DD Cruces San Andrés",
    "Deal.DD_Placas_Base__cm_": "DD Placas Base (cm)",
    "Deal.DD_Altura__m_": "DD Altura (m)",

    "Deal.OV4_Calculista_Correcto": "OV4 Calculista Correcto",
    "Deal.OV4_Profesi_n": "OV4 Profesión",
    "Deal.OV4_Descripci_n": "OV4 Descripción",
    "Deal.OV4_Superf_cie__m2_": "OV4 Superfície (m2)",
    "Deal.OV4_Ancho_x_Largo__m_": "OV4 Ancho x Largo (m)",
    "Deal.OV4_Altura__m_": "OV4 Altura (m)",

    "Deal.G_Calculista_Correcto": "G Calculista Correcto",
    "Deal.G_Profesi_n": "G Profesión",
    "Deal.G_N__Niveles": "G Nº Niveles",
    "Deal.G_Ancho_x_Largo": "G Ancho x Largo",
    "Deal.G_Altura": "G Ancho x Largo",
    "Deal.G_Superficie": "G Superficie",
    "Deal.G_Materialidad_Perfileria": "G Materialidad Perfileria",

    "Deal.O_Calculista_Correcto": "O Calculista Correcto",
    "Deal.O_Profesi_n": "O Profesión",
    "Deal.O_Superf_cie": "O Superfície",
    "Deal.O_Descripci_n": "O Descripción",
    "Deal.O_Counterweights": "O Counterweights",

    "Deal.P_Calculista_COrrecto": "P Calculista COrrecto",
    "Deal.P_Profesi_n": "P Profesión",
    "Deal.P_Superf_cie": "P Superfície",
    "Deal.P_Descripci_n": "P Descripción",

    "Deal.R_Calculista_Correcto": "R Calculista Correcto",
    "Deal.R_Profesi_n": "R Profesión",
    "Deal.R_Banner_Type": "R Banner Type",
    "Deal.R_Rigging_Points": "R Rigging Points",
    "Deal.R_Truss": "R Truss",
    "Deal.R_Forma_Banner": "R Forma Banner",
    "Deal.R_Peso__kg_": "R Peso (kg)",

    "Deal.S_Calculista_Correcto": "S Calculista Correcto",
    "Deal.S_Profesi_n": "S Profesión",
    "Deal.S_Descripci_n": "S Descripción",
    "Deal.S_Superf_cie___m_2_": "S Superfície (m2)",
    "Deal.S_Altura__m_": "S Altura (m)",

    "Deal.Tipo_Sala_Total": "Tipo Salas",
    "Deal.Uso": "Uso",
    "Deal.Fechas Celebración.StartDate": "Fechas Celebración.StartDate",
    "Deal.Fechas Celebración.EndDate": "Fechas Celebración.EndDate",
    "Deal.Fechas Celebraciónn.EndDate": "Fechas Celebración.EndDate",
    "Deal.Fechas Montaje General.StartDate": "Fechas Montaje General.StartDate",
    "Deal.Fechas Montaje General.EndDate": "Fechas Montaje General.EndDate",
};

const SELECT_FIELDS = new Set([
    "feria",
    "hall",
    "año",

    "DD Profesión",
    "DD Materialidad Perfilería",
    "DD Cruces San Andrés",

    "Complex Structures",
    "Recinto",
    "OV4 Profesión",

    "G Profesión",
    "G Materialidad Perfileria",

    "O Profesión",

    "P Profesión",

    "R Profesión",
    "R Banner Type",
    "R Truss",
    "R Forma Banner",

    "S Profesión",

    "Tipo Sala Total",
    "Uso",
]);

const isEmpty = (value) =>
    value === undefined || value === null || value === "";

// Resolve a Pipedrive custom field
const getDealValue = async (deal, fieldName) => {
    if (fieldName === "title") {
        return deal.title;
    }
    if (fieldName === "Fecha de cierre prevista") {
        return deal.expected_close_date ?? null;
    }

    const DD_CALCULATED_FIELDS = [
        "calculatedPEM",
        "calculatedTotalBruto",
        "calculatedIVA",
        "calculatedTotal",
    ];
    if (
        fieldName === "Fechas Celebración.StartDate" ||
        fieldName === "Fechas Celebración.EndDate"
    ) {
        const fieldKey = PIPEDRIVE_FIELDS["Fechas Celebración"];
        const dateRange = getCustomFieldValue(deal, fieldKey);

        const startDate = dateRange.from;
        const endDate = dateRange.until;
        console.log("[PIPEDRIVE] Fechas Celebración:", {
            startDate,
            endDate,
        });

        console.log("[PIPEDRIVE] Fechas Celebración:", {
            startDate,
            endDate,
        });

        if (fieldName === "Fechas Celebración.StartDate") {
            return startDate ?? null;
        }

        return endDate ?? null;
    }
    if (
        fieldName === "Fechas Montaje General.StartDate" ||
        fieldName === "Fechas Montaje General.EndDate"
    ) {
        const fieldKey = PIPEDRIVE_FIELDS["Fechas Montaje General"];
        const dateRange = getCustomFieldValue(deal, fieldKey);

        const startDate = dateRange.from;
        const endDate = dateRange.until;

        return fieldName.endsWith(".StartDate")
            ? startDate ?? null
            : endDate ?? null;
    }
    if (fieldName === "Persona de contacto") {
        const person = deal.person_id;

        if (!person) return null;

        // Якщо Pipedrive повернув об'єкт з ім'ям
        if (typeof person === "object" && person.name) {
            return person.name;
        }

        // Якщо повернув лише ID — завантажити контакт
        const personId = typeof person === "object" ? person.id : person;

        if (!personId) return null;

        const response = await fetch(
            `https://api.pipedrive.com/api/v2/persons/${personId}`,
            {
                headers: {
                    "x-api-token": process.env.PIPEDRIVE_API_TOKEN,
                },
            }
        );

        if (!response.ok) {
            throw new Error(
                `Failed to fetch Pipedrive person ${personId}: ${response.status}`
            );
        }

        const result = await response.json();

        if (result.success === false) {
            throw new Error(`Pipedrive person ${personId} not found`);
        }

        return result.data?.name ?? null;
    }

    if (DD_CALCULATED_FIELDS.includes(fieldName)) {
        const raw = getCustomFieldValue(
            deal,
            PIPEDRIVE_FIELDS["DD Superficie"]
        );

        if (isEmpty(raw)) return null;

        const superficie = Number(
            String(raw).replace(/\s/g, "").replace(",", ".")
        );

        if (!Number.isFinite(superficie) || superficie <= 0) {
            throw new Error("Invalid DD Superficie");
        }

        // 1. PEM = Superficie × 641 × 0.224
        const pem = Number((superficie * 641 * 0.224).toFixed(2));

        // 2. Total Bruto = PEM
        const totalBruto = pem;

        // 3. IVA = PEM × 21%
        const iva = Number((totalBruto * 0.21).toFixed(2));

        // 4. Total = Total Bruto + IVA
        const total = Number((totalBruto + iva).toFixed(2));

        const values = {
            calculatedPEM: pem,
            calculatedTotalBruto: totalBruto,
            calculatedIVA: iva,
            calculatedTotal: total,
        };

        // Spanish currency formatting: 3.589,60 €
        return values[fieldName].toLocaleString("es-ES", {
            style: "currency",
            currency: "EUR",
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        });
    }

    const fieldKey = PIPEDRIVE_FIELDS[fieldName];

    if (!fieldKey) {
        throw new Error(`Unknown Pipedrive field: ${fieldName}`);
    }

    const raw = getCustomFieldValue(deal, fieldKey);

    console.log(raw, fieldKey);

    if (isEmpty(raw)) return null;

    if (!SELECT_FIELDS.has(fieldName)) {
        return raw;
    }

    return await getFieldLabels(fieldName, deal);
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const REQUIRED_TOKENS_BY_TEMPLATE = {
    _Outdoors_CS: [
        "Deal.Nombre_Stand",
        "Deal.O_Calculista_Correcto",
        "Deal.O_Profesi_n",
        "Deal.N__Stand",
        "Deal.Feria",
        "Deal.A_o",
        "Deal.Recinto",
        "Deal.ExpectedCloseDate",
    ],
    _R_CS: [
        // General Information
        "Deal.Title",
        "Deal.N__Stand",
        "Deal.Nombre_Stand",
        "Deal.Feria",
        "Deal.A_o",
        "Deal.Recinto",
        "Deal.ExpectedCloseDate",

        // Tech Review – Rigging
        "Deal.R_Calculista_Correcto",
        "Deal.R_Profesi_n",

        // Descripción General de la Estructura Inspeccionada
        "Deal.R_Banner_Type",
        "Deal.R_Rigging_Points",
        "Deal.R_Truss",
        "Deal.R_Forma_Banner",
        "Deal.R_Peso__kg_",
    ],

    _S_CS: [
        // General Information
        "Deal.Title",
        "Deal.N__Stand",
        "Deal.Nombre_Stand",
        "Deal.Feria",
        "Deal.A_o",
        "Deal.Recinto",
        "Deal.ExpectedCloseDate",

        // Tech Review – Special
        "Deal.S_Calculista_Correcto",
        "Deal.S_Profesi_n",
        "Deal.S_Descripci_n",
        "Deal.S_Superf_cie___m_2_",
        "Deal.S_Altura__m_",
    ],
    _GrandStand_CS: [
        // General Information
        "Deal.Title",
        "Deal.N__Stand",
        "Deal.Nombre_Stand",
        "Deal.Feria",
        "Deal.A_o",
        "Deal.Recinto",
        "Deal.ExpectedCloseDate",
        "Deal.Billing_Contact",

        // Tech Review – Grandstand
        "Deal.G_Calculista_Correcto",
        "Deal.G_Profesi_n",
        "Deal.G_N__Niveles",
        "Deal.G_Ancho_x_Largo",
        "Deal.G_Altura",
        "Deal.G_Superficie",
        "Deal.G_Materialidad_Perfileria",
    ],
    _Platforms_CS: [
        // General Information
        "Deal.Title",
        "Deal.N__Stand",
        "Deal.Nombre_Stand",
        "Deal.Feria",
        "Deal.A_o",
        "Deal.Recinto",
        "Deal.ExpectedCloseDate",

        // Tech Review – Platforms
        "Deal.P_Calculista_COrrecto",
        "Deal.P_Profesi_n",
        "Deal.P_Superf_cie",
        "Deal.P_Descripci_n",
    ],
    _OV4_CS: [
        // General Information
        "Deal.Title",
        "Deal.N__Stand",
        "Deal.Nombre_Stand",
        "Deal.Feria",
        "Deal.A_o",
        "Deal.Recinto",
        "Deal.ExpectedCloseDate",

        // Tech Review – Over 4m
        "Deal.OV4_Calculista_Correcto",
        "Deal.OV4_Profesi_n",
        "Deal.OV4_Descripci_n",
        "Deal.OV4_Superf_cie__m2_",
        "Deal.OV4_Ancho_x_Largo__m_",
        "Deal.OV4_Altura__m_",
    ],
    _DD_PEM: [
        // General Information
        "Deal.Nombre_Stand",
        "Deal.Hall",
        "Deal.N__Stand",
        "Deal.Recinto",
        "Deal.Feria",
        "Deal.A_o",
        "Deal.PersonName",
        "Deal.ExpectedCloseDate",

        // Tech Review – Double Deck
        "Deal.DD_Superficie__m2_",

        // Financial calculations
        "DD.PEM",
        "DD.TotalBruto",
        "DD.IVA",
        "DD.Total",
    ],
    _DD_IT: [
        // General Information
        "Deal.N__Stand",
        "Deal.Nombre_Stand",
        "Deal.Feria",
        "Deal.A_o",
        "Deal.Recinto",
        "Deal.ExpectedCloseDate",

        // Tech Review – Double Deck
        "Deal.DD_Calculista.Name",
        "Deal.DD_Profesi_n",

        // Descripción General de la Estructura Inspeccionada
        "Deal.DD_Materialidad_Perfiler_a",
        "Deal.DD_Perfil_Pilares__mm_x_mm_",
        "Deal.DD_Perfil_Vigas__mm_x_mm_",
        "Deal.DD_Anchura_Escalera__m_",
        "Deal.DD_Huella_Escalera__cm_",
        "Deal.DD_Contrahuella_Escalera__cm_",
        "Deal.DD_Medidas_Barandilla__m_",
        "Deal.DD_Cruces_San_Andr_s",
        "Deal.DD_Placas_Base__cm_",
        "Deal.DD_Superficie__m2_",
        "Deal.DD_Altura__m_",
    ],
    _DD_CS: [
        // General Information
        "Deal.N__Stand",
        "Deal.Nombre_Stand",
        "Deal.Feria",
        "Deal.A_o",
        "Deal.Recinto",
        "Deal.ExpectedCloseDate",

        // Tech Review – Double Deck
        "Deal.DD_Calculista_Correcto",
        "Deal.DD_Profesi_n",

        // Descripción General de la Estructura Inspeccionada
        "Deal.DD_Materialidad_Perfiler_a",
        "Deal.DD_Perfil_Pilares__mm_x_mm_",
        "Deal.DD_Perfil_Vigas__mm_x_mm_",
        "Deal.DD_Anchura_Escalera__m_",
        "Deal.DD_Huella_Escalera__cm_",
        "Deal.DD_Contrahuella_Escalera__cm_",
        "Deal.DD_Medidas_Barandilla__m_",
        "Deal.DD_Cruces_San_Andr_s",
        "Deal.DD_Placas_Base__cm_",
        "Deal.DD_Superficie__m2_",
        "Deal.DD_Altura__m_",
    ],
    _CExt_: [
        // General Information
        "Deal.Title",
        "Deal.N__Stand",
        "Deal.Nombre_Stand",
        "Deal.Feria",
        "Deal.A_o",
        "Deal.Hall",
        "Deal.Recinto",
        "Deal.ExpectedCloseDate",

        // Responsable
        "Deal.Nombre_Responsable.Name",
        "Deal.Profesi_n_Responsable",

        // Tech Review – Carpa Exterior
        "Deal.C_Superficie",
        "Deal.C_Fabricante",
        "Deal.C_Empresa",
        "Deal.N_Perito",
        "Deal.C_VientoAbierta",
        "Deal.C_VientoCerrada",
        "Deal.C_Nieve",
        "Deal.C_CadHomologaci_n",
        "Deal.C_AnchoxLargo_Total",
        "Deal.C_Nm_dulos",
        "Deal.C_AnchoxLargo_M_dulo",
        "Deal.C_Color",
        "Deal.C_Contrapesos",
    ],
    _ICN_: [
        // General Information
        "Deal.N__Stand",
        "Deal.Nombre_Stand",
        "Deal.Feria",
        "Deal.A_o",
        "Deal.Hall",
        "Deal.Recinto",
        "Deal.ExpectedCloseDate",

        // Sala
        "Deal.Tipo_Sala_Total",
        "Deal.Uso",

        // Fechas de celebración
        "Deal.Fechas Celebración.StartDate",
        "Deal.Fechas Celebración.EndDate",
    ],

    _CBE_: [
        // General Information
        "Deal.N__Stand",
        "Deal.Nombre_Stand",
        "Deal.Tipo_Sala_Total",
        "Deal.Feria",
        "Deal.A_o",
        "Deal.ExpectedCloseDate",

        // Location
        "Deal.Hall",
        "Deal.Recinto",

        // Fechas de celebración
        "Deal.Fechas Celebración.StartDate",
        "Deal.Fechas Celebración.EndDate",

        // Fechas de montaje
        "Deal.Fechas Montaje General.StartDate",
        "Deal.Fechas Montaje General.EndDate",
    ],
};

export const createPandaDocDocumentFromTemplate = async (deal, template) => {
    if (!deal?.id) {
        throw new Error("Missing Pipedrive deal");
    }

    if (!template?.id) {
        throw new Error("Missing PandaDoc template");
    }

    try {
        // 1. Get template details
        const details = await pandaDocRequest(
            `/templates/${encodeURIComponent(template.id)}/details`
        );

        const requiredTokens = REQUIRED_TOKENS_BY_TEMPLATE[template.type];

        if (!requiredTokens) {
            throw new Error(
                `Required tokens not configured for ${template.type}`
            );
        }
        const tokens = [];
        const fields = {};
        const missing = [];

        // 2. Fill PandaDoc tokens
        for (const token of requiredTokens) {
            const sourceField = FIELD_MAPPING[token];

            if (!sourceField) {
                missing.push(`Unmapped token: ${token}`);
                continue;
            }

            const value = await getDealValue(deal, sourceField);

            if (isEmpty(value)) {
                missing.push(`Empty token: ${token}`);
                continue;
            }

            tokens.push({
                name: token,
                value: String(value),
            });
        }

        console.log("[PANDADOC] Tokens:", tokens);
        // 3. Fill PandaDoc merge fields
        for (const field of details.fields ?? []) {
            const mergeName = field.merge_field;

            // Only fields configured for pre-filling
            if (!mergeName) continue;

            const sourceField = FIELD_MAPPING[mergeName];

            if (!sourceField) {
                missing.push(`Unmapped field: ${mergeName}`);
                continue;
            }

            const value = await getDealValue(deal, sourceField);

            if (isEmpty(value)) {
                missing.push(`Empty field: ${mergeName}`);
                continue;
            }

            fields[mergeName] = {
                value,
            };
        }

        // 4. Stop if data is missing
        if (missing.length > 0) {
            throw new Error(
                `[PANDADOC] Template ${details.name}: ${missing.join(", ")}`
            );
        }

        // 5. Generate document name
        let documentName = details.name ?? template.name;

        for (const token of tokens) {
            documentName = documentName.replaceAll(
                `[${token.name}]`,
                token.value
            );
        }
        documentName = documentName.replaceAll("[Deal.Title]", deal.title);

        // 6. Create document from template
        const created = await pandaDocRequest("/documents", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                name: documentName,
                template_uuid: template.id,
                recipients: [],
                tokens,
                fields,
                metadata: {
                    pipedrive_deal_id: String(deal.id),
                    source_template_id: template.id,
                },
            }),
        });

        if (!created?.id) {
            throw new Error("PandaDoc did not return document ID");
        }

        console.log(`[PANDADOC] Created: ${created.id}`);

        // 7. Wait until draft
        let document = null;

        for (let attempt = 0; attempt < 30; attempt++) {
            const status = await pandaDocRequest(
                `/documents/${encodeURIComponent(created.id)}`
            );

            if (status.status === "document.draft") {
                document = status;
                break;
            }

            if (status.status === "document.error") {
                throw new Error(`PandaDoc generation failed: ${created.id}`);
            }

            await sleep(2000);
        }

        if (!document) {
            throw new Error(`Timeout waiting for document ${created.id}`);
        }

        // 8. Return document ready for download workflow
        return {
            id: created.id,
            name: document.name ?? documentName,
            status: document.status,
            templateId: template.id,
            type: template.type,
        };
    } catch (e) {
        console.log(e);
    }
};
