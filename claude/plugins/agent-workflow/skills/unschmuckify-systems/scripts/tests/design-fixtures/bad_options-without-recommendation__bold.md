# Search backend

Search serves 30 queries a second and must answer in under 200 ms.

**Option A:** Postgres full-text search on the existing database.

**Option B:** A hosted search service with its own index.

**Option C:** A search library embedded in the web app.

Each has trade-offs in cost and operations.
