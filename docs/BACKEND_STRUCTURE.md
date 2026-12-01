# Backend structure (Rust)

> Crate layout and dependency rules for the Rust backend.

## Workspace

```text
mystique/
├── Cargo.toml
├── crates/
│   ├── mystique-sql/               # statement split + AST write-risk + ident quoting + DML/DDL/filter builders
│   ├── mystique-tls/               # TLS settings + native-tls connector for plugins
│   ├── mystique-transfer/          # import parsers, export writers, text encodings
│   ├── mystique-connector-api/     # SPI: connector traits + EngineQueryPolicy + SqlQueryPolicy + DTOs (no drivers)
│   ├── mystique-conformance/       # plugin test kit (plugins' dev-dependency)
│   ├── mystique-core/              # domain + storage + ConnectionManager + AgentTools
│   │   └── src/connectors/         # registry (connectors + policies) + session/pool manager + SSH
│   ├── mystique-mcp/               # localhost MCP HTTP server (calls AgentTools)
│   ├── mystique-agent/             # in-app query agent (Rig + AgentTools)
│   ├── mystique-acp/               # Agent Client Protocol client: external agent in the agent pane
│   ├── mystique-ipc-gen/           # writes src/lib/core/ipc/bindings.gen.ts (pnpm gen:ipc)
│   └── plugins/
│       ├── mystique-plugin-postgres/   # deadpool + tokio-postgres pool + session
│       ├── mystique-plugin-mysql/      # mysql_async pool + session
│       ├── mystique-plugin-mongodb/    # driver pool + session + MongoQueryPolicy
│       └── mystique-plugin-sqlite/     # r2d2 pool + session (local files)
└── src-tauri/                      # thin IPC → services
```

## Layer rules

Dependencies point down the stack. `pnpm check:crates` (`scripts/check-crate-layers.mjs`, also run in CI) fails on a workspace dependency the table there does not allow; it does not check crates.io dependencies.

| Layer | May depend on | Must not |
| ----- | ------------- | -------- |
| `mystique-sql` | sqlparser | other workspace crates, drivers, tauri |
| `mystique-tls` | native-tls | other workspace crates, drivers, tauri |
| `mystique-transfer` | mystique-sql, csv, encoding_rs | connector-api, drivers, tauri |
| `mystique-connector-api` | serde, async-trait, mystique-sql, mystique-tls, mystique-transfer | engine drivers, tauri |
| `mystique-conformance` | connector-api, mystique-sql | mystique-core, plugins, tauri |
| `plugins/*` | connector-api, mystique-sql, mystique-tls, mystique-transfer + one driver; mystique-conformance as a dev-dependency | tauri, mystique-core, other plugins |
| `mystique-core` | connector-api, mystique-sql, mystique-tls, mystique-transfer + plugins (registry only) | dialect-specific SQL/MQL parsing, HTTP servers, LLM clients, tauri |
| `mystique-mcp` | mystique-core (AgentTools) + axum | tauri, engine drivers |
| `mystique-agent` | mystique-core (AgentTools, chats) + Rig | tauri, engine drivers, MCP HTTP |
| `mystique-acp` | mystique-core, mystique-agent; mystique-mcp as a dev-dependency | tauri, engine drivers |
| `mystique-ipc-gen` | mystique-core, mystique-mcp, mystique-agent, mystique-acp + ts-rs | tauri |
| `src-tauri/ipc` | mystique-core, mystique-mcp, mystique-agent, mystique-acp, tauri | SQL, driver imports |

`mystique-core` has no HTTP or LLM dependency. The MCP HTTP server is in `mystique-mcp`, and LLM traffic goes through Rig in `mystique-agent`. Both call `AgentTools` in `mystique-core`. An external agent run by `mystique-acp` reaches the same tools through Mystique's MCP server.

## Query policy SPI

- The `EngineQueryPolicy` trait and the shared request/result types live in `mystique-connector-api`.
- Each engine registers one policy. Postgres, MySQL and SQLite share `SqlQueryPolicy` from `mystique-connector-api`, built with the engine id that picks its `SqlDialect`. MongoDB registers `MongoQueryPolicy` from its plugin.
- `ConnectionManager` in `mystique-core` resolves the policy by the session's `engine_id`, validates, then executes.
- Modes: Read (default) and Write (opt-in). DELETE is a write: allowed in Write mode, blocked in Read. DROP and TRUNCATE are Destructive and need type-to-confirm. `mystique-sql` classifies SQL risk from the AST.
- Limits (max rows, timeout): core hard caps applied on every request.
- The per-profile query timeout (0 = none) reaches the server on every engine: `statement_timeout` (Postgres), `max_execution_time` (MySQL), and `maxTimeMS` on every Mongo command, writes included. A Mongo `maxTimeMS` option can lower it, not raise it.

### Mongo shell text

- `mystique-plugin-mongodb/src/shell` is the one parser for the executor, the write policy, the guard preview and explain.
- Options arguments are applied: `find(filter, projection, options)`, `aggregate(pipeline, options)`, `updateOne(filter, update, { upsert, arrayFilters, … })`, `findOneAndUpdate(…, { returnDocument, projection, sort, … })`, `insertMany(docs, { ordered })`, `bulkWrite(ops, { ordered })`, and per-operation options inside `bulkWrite`. An option a method does not take is refused with the list it does take. `shell/options.rs` has the table.
- Options never lower risk: `upsert` is still a write, and `$out` or `$merge` anywhere keeps an aggregate a write.
- insert/update/delete run as write commands (`session/write.rs`) so they carry `maxTimeMS`. A failed `insertMany` or `bulkWrite` names each write error with its index and the counts applied before it (outside a transaction). These commands are not retried on a transient network error.
- A `find` without an explicit limit, outside a transaction, counts its matches in parallel with fetching the page and shows `(N matching)` when the page is truncated. The table grid starts its total count with the page.

## Adding a new database

1. Create `crates/plugins/mystique-plugin-<engine>` implementing `DatabaseConnector` and `ConnectorSession`.
2. Write `default_capabilities()` in the plugin (`src/capabilities.rs`). Start from `EngineCapabilities::relational(engine, dialect)` or `EngineCapabilities::document(engine, language)` and override what differs. The capability defaults in `mystique-connector-api` never name an engine.
3. Declare every catalog kind you list in `object_kinds` (`ObjectKindSpec`): `browsable` opens a grid, `editable` allows grid edits and import, `primary` lists it with tables instead of under its own heading. The explorer renders from the spec and never matches on the id. Rename, drop, truncate and duplicate apply only to `table`, `view` and `collection`; any other kind offers its definition (`TableAdminOp::CreateStatement`, with `TableAdminInput::object_kind`).
4. Give the engine an `EngineQueryPolicy`, which validates before any execute. A SQL engine can use `SqlQueryPolicy::new("<engine>")` once `SqlDialect::from_engine` maps its id (unknown ids get the generic dialect). Any other engine implements the trait in its plugin, as MongoDB does.
5. Own pooling inside the session (`connect` builds the pool).
6. Pick a paging style. `PagingStyle::Offset` (default) pages by `offset`. `PagingStyle::Token` engines (Redis `SCAN`, Elasticsearch `search_after`) read `FetchTablePreviewInput::page_token` and return `next_page_token`; the default `stream_rows` follows the tokens.
7. A catalog too large to list at once (a keyspace, a cluster) overrides `list_catalog_children` (one level, paged, with a server-side name filter) and sets `supports_catalog_paging`. The default derives pages from `list_catalog`.
8. A result that is not a table returns `QueryResult::from_payload(…)` with a `QueryPayload` (`Value`, `Hits`, `Message`). The tabular form is filled in for export, history, MCP and the agent; `clip_query_result` keeps the payload under 1 MiB.
9. Implement `fetch_server_metrics` (and `terminate_backend_session` if the engine can kill sessions). Fill the shared snapshot; put engine-only facts in `overview.extras` / row `extras`. Set `supports_server_metrics` / `supports_terminate_session` on capabilities.
10. Register the connector and its policy in `ConnectorRegistry::bootstrap()` (two lines).
11. Expose it through the existing IPC commands (`open_engine_session`, the query commands, …).
12. Pass the conformance suite (`docs/CONFORMANCE.md`): add `tests/conformance.rs` with a `Fixture`, and a step to the `live` CI job.

## Connection pool API (IPC)

| Command | Purpose |
| ------- | ------- |
| `test_engine_connection` | One-shot connectivity check |
| `open_engine_session` | Create pooled session → `sessionId` |
| `close_engine_session` | Drain pool / shutdown |
| `ping_engine_session` | Health check |
| `list_engine_sessions` / `get_engine_session` | Session inventory, each with its pool snapshot (active/idle/max) |
| `fetch_engine_server_metrics` | Overview + live sessions + slow queries (plugin-owned) |
| `terminate_engine_session` | Kill a backend pid / opid (denied when the profile is read-only) |

Request body (`OpenSessionRequest`):

```json
{
  "engine": "postgres",
  "pluginConfig": { "host": "127.0.0.1", "port": 5432, "database": "app", "username": "postgres" },
  "password": "secret",
  "pool": { "maxSize": 10, "minIdle": 1, "acquireTimeoutMs": 10000, "idleTimeoutSecs": 300 }
}
```

## Call path (engine)

```text
Svelte invoke("open_engine_session", { request })
  → ipc::engines::open_engine_session
  → AppServices::open_session      // binds keychain secrets
  → ConnectionManager::open_session
  → ConnectorRegistry.get(engine)
  → plugin.connect(config)  // builds pool
  → SessionInfo
```
