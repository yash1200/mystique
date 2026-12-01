# Contributing

Mystique is a Tauri 2 + Svelte 5 desktop app. The Rust workspace is in `crates/`, the UI in `src/`, and a thin IPC shell in `src-tauri/`.

## Setup

You need Node 22.17+, pnpm, Rust (stable, via rustup), and the usual Tauri native deps for your OS. On Windows use PowerShell + MSVC; you do not need WSL.

```bash
pnpm install
pnpm tauri dev          # desktop window
pnpm check              # boundaries + svelte-check
cargo test              # from repo root
pnpm gen:ipc            # after changing a Rust IPC DTO: rewrites src/lib/core/ipc/bindings.gen.ts
```

IPC types are generated from Rust (ts-rs, behind each DTO crate's `ts` feature) into `src/lib/core/ipc/bindings.gen.ts` and re-exported from `#core/contracts`. Do not edit the generated file; CI fails when it is stale.

`rust-toolchain.toml` pulls `aarch64-apple-darwin` and `x86_64-apple-darwin`. The first `tauri dev` is slow.

## CI

GitHub Actions (`.github/workflows/ci.yml`) runs on every push to `main` and every pull request:

- `frontend`: `pnpm check` (import boundaries and `svelte-check`), then `pnpm test` (vitest).
- `rust`: `cargo test --workspace --exclude mystique --locked` (Rust unit tests, no Tauri/GTK, no live DB), then a check that `src/lib/core/ipc/bindings.gen.ts` matches `pnpm gen:ipc`.
- `layers`: crate dependency direction (`scripts/check-crate-layers.mjs`).
- `deny` and `audit`: `cargo deny` for licenses, bans, sources and RustSec advisories.
- `tauri-smoke`: the desktop shell builds on macOS and passes clippy.
- `lint`: rustfmt and `clippy -D warnings`.
- `live`: the plugin conformance suites against real Postgres, MySQL, MariaDB and MongoDB servers. See [`docs/CONFORMANCE.md`](docs/CONFORMANCE.md).

`.gitlab-ci.yml` is kept for the GitLab mirror and runs only `pnpm check` and the Rust unit tests.

Live plugin tests (`#[ignore]`, local Postgres/MySQL/Mongo) stay out of the default `cargo test`:

```bash
cargo test -- --ignored
```

`pnpm tauri:build` also runs `pnpm check` via `beforeBuildCommand`.

## Layout

```text
crates/
  mystique-connector-api/   SPI: connector, query policy, DTOs. No drivers.
  mystique-sql/             SQL split, AST write-risk, identifier quoting, DML/DDL builders
  mystique-tls/             Shared TLS settings (sslMode) for host engines
  mystique-transfer/        Import parsers, export writers, text encodings
  mystique-core/            App DB, profiles, sessions, AgentTools
  mystique-mcp/             Localhost MCP HTTP server + client installers
  mystique-agent/           In-app query agent
  mystique-acp/             Agent Client Protocol client: external agents in the agent pane
  mystique-ipc-gen/         Writes bindings.gen.ts (pnpm gen:ipc)
  mystique-conformance/     Plugin conformance kit (dev-dependency only)
  plugins/mystique-plugin-{postgres,mysql,mongodb,sqlite}/
src-tauri/                  Window, menu, IPC → services
src/
  routes/                   Mounts only
  lib/
    core/                   UI primitives, IPC, contracts, commands, util
    engines/                Per-database form, dialect, capabilities
    features/
      about/                About dialog
      approvals/            Approval dock for agent and MCP writes
      connections/          Home: profiles
      settings/             Appearance, workspace, AI, MCP
      shortcuts/
      titlebar/             Custom window titlebar
      toast/
      updater/              Update notice (GitHub Releases)
      workspace/
        session/            Kernel: sessions, tabs, drafts, write guard (no UI)
        shell/              Composition: panes, sessions rail, tabs, modals
        data-grid/ table/ query/ structure/ transfer/
        catalog/ explorer/ er/ metrics/ agent/ quick-open/
    app/                    App-wide prefs, themes, commands
    styles/                 tokens.css
docs/                       Design language, backend, schema
scripts/check-boundaries.mjs
```

Imports go down: `routes → features → engines → core`. Features import each other only through that feature's `index.ts`. Every feature may import `workspace/session`; only routes import `workspace/shell`. `pnpm check` runs `scripts/check-boundaries.mjs` and fails on a deep import or an import cycle.

```ts
import { Button } from '#core/ui'
import { adapterFor } from '#engines'
import { DataGrid } from '#features/workspace/table'
import { workspaceSession } from '../session.svelte' // same feature
```

Full rules: [`docs/COMPONENT_STRUCTURE.md`](docs/COMPONENT_STRUCTURE.md), [`docs/BACKEND_STRUCTURE.md`](docs/BACKEND_STRUCTURE.md).

## Where a change goes

| If you are changing…                               | Put it in                                                                                                       |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| A button, modal, input used in more than one place | `src/lib/core/ui`                                                                                               |
| A helper with no product meaning                   | `src/lib/core/util`                                                                                             |
| A type Rust also serializes                        | The Rust DTO, then `pnpm gen:ipc`; re-export it from `src/lib/core/contracts`                                   |
| Anything that differs per database                 | `src/lib/engines/<engine>` and `crates/plugins/mystique-plugin-<engine>`                                        |
| A screen or its state                              | `src/lib/features/…`                                                                                            |
| IPC                                                | `src-tauri/src/ipc/`, with no SQL and no drivers                                                                |
| Query safety                                       | `EngineQueryPolicy` on the plugin. Default is Read; Write is opt-in. `DELETE` runs only in Write mode.          |

UI uses tokens from [`docs/DESIGN_LANGUAGE.md`](docs/DESIGN_LANGUAGE.md). No `text-[13px]`, no hex in components.

## Adding an engine

Backend: new `mystique-plugin-<engine>` crate (`DatabaseConnector` + `ConnectorSession` + `EngineQueryPolicy` + metrics). Register both connector and policy in `ConnectorRegistry::bootstrap()`.

Frontend: `src/lib/engines/<engine>/` with `index.ts`, then one `register()` in `engines/registry.ts`. Connection forms are Host / File / URI shells in `engines/ui/` keyed by `connectionKind`. Do not add a `Fields.svelte` per engine. Chrome reads `EngineCapabilities`, not `if (engine === '…')`.

A product (picker / `connections.engine`) can share a runtime crate. Add a row to `crates/mystique-connector-api/src/products.rs` and `src/lib/engines/products.ts` with `onPicker: true`; do not copy a plugin or add `Fields.svelte`. `ConnectorRegistry::get("mariadb")` returns the MySQL connector. Home cards come from `engineOptions()` / `onPicker`, not from extra `register()` calls.

`supportDepth` (`operate` | `browse` | `connect`) is the overlay that hides ER/metrics/admin without engine-name branches. New products default to `operate` only if they really have that chrome.

SSH is transport on the profile (`ssh_config` + keychain `ssh_secret_ref`), not `plugin_config`. `ConnectionManager` opens a local forward; plugins still connect to `127.0.0.1`. Do not add SSH fields to a plugin crate. SQLite/file forms have no SSH UI.

SSL settings are shared (`TlsSettings` in `mystique-tls`, re-exported by connector-api): `sslMode` disable/prefer/require/verify-ca/verify-full plus optional CA and client cert paths. Plugins must not each invent a TLS builder. Host and URI forms show SSL extras; File/SQLite does not.

### Write guard

`ConnectionManager` enforces `environment` at runtime.

- Production: the first write in a session shows its SQL and must be confirmed. That unlocks the session in memory until disconnect or quit. DROP/TRUNCATE and other destructive statements need the object name typed to confirm. Non-destructive writes in a manual-commit (pinned) query tab skip this prompt.
- Staging: destructive statements show their SQL for confirmation; other writes run.
- Local: no extra prompt beyond read-only.
- A read-only connection can be unlocked from the UI for one or five minutes. The window is in memory only.

Agent and MCP sessions never use an unlock, a pin or a timed unlock. Read-only still refuses their writes; otherwise each write needs the one-shot authorization from `AgentTools` for exactly that text.

### Agent and MCP access

Access levels are `none < read < write < full`, set globally, per connection and per database; the most specific level that is set wins. `write` allows INSERT, UPDATE, MERGE and REPLACE (Mongo insert/update); `full` adds DELETE, DDL and DROP. Unset, MCP defaults to `none` and the built-in agent to `read`. A global default never grants a write on a production connection; that needs a level on the connection or database. With "Ask me for high-risk writes" on, a write above the level goes to the approval dock instead of being refused. Per-connection levels live in the `tool_access` table; the global defaults are the `mcp.access.level` and `agent.access.level` settings. `AGENT_MAX_ROWS` is asserted below the driver `HARD_MAX_ROWS`.

### SQL analysis

`mystique-sql` owns statement split, AST write-risk, and identifier quoting. `EngineQueryPolicy` for SQL engines, the query tab, agent, and MCP all call it. DELETE is allowed in Write mode and refused in Read mode. To add a fifth SQL dialect, add a `SqlDialect` variant. Mongo keeps its own policy.

### SQL completion

Query-tab catalog completion comes from `sqlSchemaFromColumns` (lang-sql schema + aliases) plus `sqlCatalogCompletion` (tables after `FROM `, small dialect snippets). Wire `completion` on the runtime adapter; MariaDB/Cockroach/TiDB inherit it. Mongo stays on `mongoCompletionSource`.

## Git

Branches: `feat/…`, `fix/…`, `docs/…`, `chore/…` off `main`. Conventional commits. Pull requests go to `main` and say how to test.

Do not commit passwords, API keys, or `~/.tauri/mystique.key`.

## License

Contributions are MIT, same as the repo.
