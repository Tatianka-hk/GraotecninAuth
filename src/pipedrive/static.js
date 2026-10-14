export const PIPEDRIVE_FIELDS = {
    nombreStand: "4e156a9c25dd713c8183d516891912b5c1e18340",
    numStand: "541c07071ca818211b66186422f825af2a1d67ff",
    feria: "81072c5ab5a8efd46fde435fd374a51660fcdf56",
    hall: "21d0d8d93defe0713d2996a94e3c8ecce112f3e7",
    "DD Profesión": "582d37008a4326c0401767eb6439cb4a470530bb",
    "DD Calculista": "a2d42074d203dd738f726730ce79deb6136a8cc8",
    "DD Superficie": "d2eb3ac7a58e6eec239e9916547b2f76b8d4191a",
    "Tipo Sala Total": "b91fdf8173a6e436d5bd1a481c2823d633e9f388",
    "Complex Structures": "4b5da677b104e9c55ecc6cd78bf6146c76b1e7a1",
    año: "cfc31121c81f8f7338c88516c223195dd06d89b6",
    "Billing Contact": "707bff8dfcad788ac7e625d3a873dcaae1c41f9e",
    "R Rigging Points": "c711e68beb2b7a9905a77d2e57bc47039f2a2515",
    "O Superfície": "724c781c66874ef503bd3bc8e8b2a9598cc0991a",
    "Payment Status": "d3a1d1b0446eeb2f75edc581c67079495f5c9e20",
    "Descarga PandaDoc": "f71b3ec7b885f281986bd18a82ebee8f10c5c1cf",
};

export const TO_DOWNLOAD_STATUS = "Descargar";
export const TO_DOWNLOAD_FIELD = "Descarga PandaDoc";
export const FERIA_FIELD = "feria";

export const ALLOWED_FERIAS = new Set(["MWC", "4YFN", "ISE", "IGBA", "ICE"]);

export const DOCUMENT_DOWNLOAD_STATUSES = {
    Pendiente: 1393,
    Descargar: 1394,
    Procesando: 1395,
    Descargado: 1396,
    Error: 1397,
};

export const DOCUMENT_MAPPING = {
    Rigging: ["_R_CS"],
    "Over 4": ["_OV4_CS"],
    "Over 5": ["_OV5_CS"],
    Carpa: ["_CExt_"],
    Grada: ["_GrandStand_CS"],
    Tarima: ["_Platforms_CS"],
    Special: ["_S_CS"],
    "Double Deck": ["_DD_PEM", "_DD_IT", "_DD_CS"],
};

export const ROOM_MAPPING = {
    "Sala Tipo A": ["_ICN_", "_CBE_"],
    "Sala Tipo B": ["_ICN_", "_CBE_"],
    "Sala Tipo C": ["_ICN_"],
};
