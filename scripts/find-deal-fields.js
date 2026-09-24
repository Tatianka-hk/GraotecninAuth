const apiToken = process.env.PIPEDRIVE_API_TOKEN;

if (!apiToken) {
    console.error("Missing PIPEDRIVE_API_TOKEN");
    process.exit(1);
}

async function getDealFields() {
    const response = await fetch(
        "https://api.pipedrive.com/api/v2/dealFields?limit=500",
        {
            headers: {
                Accept: "application/json",
                "x-api-token": apiToken,
            },
        }
    );

    if (!response.ok) {
        throw new Error(
            `Pipedrive error ${response.status}: ${await response.text()}`
        );
    }

    return response.json();
}

const result = await getDealFields();

for (const field of result.data ?? []) {
    const name = field.name ?? field.field_name;
    const key = field.key ?? field.field_code;

    if (
        name?.toLowerCase().includes("feria") ||
        name?.toLowerCase().includes("hall") ||
        name?.toLowerCase().includes("stand")
    ) {
        console.log("\n------------------------");
        console.log("NAME:", name);
        console.log("KEY:", key);
        console.log("TYPE:", field.field_type);
        console.log("OPTIONS:", field.options);
    }
}
