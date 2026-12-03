def tag_resources(client, region, rows):
    try:
        for row in rows:
            client.tag_resource(ResourceARN=row["arn"], Tags=row["tags"])
    except Exception as e:
        print(f"    Tagging API error in {region}: {e}")
