const getPipedriveStages = async () => {
    const response = await fetch("https://api.pipedrive.com/v1/stages", {
        headers: {
            "x-api-token": process.env.PIPEDRIVE_API_TOKEN,
        },
    });

    const result = await response.json();

    if (!response.ok || result.success === false) {
        throw new Error(JSON.stringify(result));
    }

    console.table(
        result.data.map((stage) => ({
            id: stage.id,
            name: stage.name,
            pipeline_id: stage.pipeline_id,
            order_nr: stage.order_nr,
        }))
    );

    return result.data;
};

getPipedriveStages();
