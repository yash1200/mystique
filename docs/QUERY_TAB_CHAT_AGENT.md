# Query-tab chat agent (natural language to draft query)

| Field | Value |
| --- | --- |
| Status | Shipped (v1). The body describes the code; the decision table, alternatives and PR plan keep the pre-build design record. |
| Date | 2026-08-16 (spec); updated 2026-12-01 to match the code |
| Audience | Engineers working on the query-tab agent |
| Related | `docs/ACP.md`, `docs/SQLITE_SCHEMA.md`, `docs/BACKEND_STRUCTURE.md` |

## Overview

Query tabs have an opt-in chat pane on the right. The built-in agent lives in `crates/mystique-agent`, streams through Rig from a provider the user set up in Settings (12 cloud providers, or a local Ollama), and calls the same `mystique_core::AgentTools` that the MCP server uses, in process. A query it writes is a draft until the user clicks Apply to editor and then Run. Chats and their messages, including tool cards, are stored per connection in local SQLite (`agent_chats`, `agent_messages`). Provider API keys are sealed in Mystique's vault and never reach the renderer.

The pane can also run an external agent over the Agent Client Protocol instead of the built-in one; that path is in `docs/ACP.md`.

### Product requirements (A-1 to A-10)

| ID | Requirement | Status |
| --- | --- | --- |
| A-1 | MCP server mirrors the product API (not a parallel business layer) | Shipped (`mystique-mcp`) |
| A-2 | Embedded agent uses the same tool surface (`tool_specs` / `call_tool`) for all agent actions, in process | Shipped (D1) |
| A-3 | External MCP clients can connect, with the same available tools as the product | Shipped |
| A-4 | Agent and MCP are opt-in; no silent network | Shipped per feature: `ai.enabled` gates the built-in agent, `mcp.enabled` gates MCP (D3) |
| A-5 | Tool calls audited; secrets never returned or dumped into model context | Tool calls are saved as tool cards with redacted arguments, and their queries are logged in `query_history` with source `agent`. Result rows are not masked (see Security). |
| A-6 | Connection read-only and query policy apply to agent-driven actions | Shipped: the agent's access level, production rules and approval dock, as for MCP (D14) |
| A-7 | LLM providers: local OpenAI-compatible plus user cloud keys | Shipped: Ollama for local, 12 cloud providers, keys in the vault (D5, D6) |
| A-8 | Natural language to query is draft only until the user runs it | Apply only fills the editor. The agent runs its own reads, and writes when its access level allows (D8, D14). |
| A-9 | Result size capped or paginated on agent and MCP reads | Shipped: `AGENT_DEFAULT_ROWS = 200`, `AGENT_MAX_ROWS = 2_000`; in-app tool results over 32 KiB are cut |
| A-10 | (Future) MCP identity distinct from the desktop user | Out of scope |

## Background and motivation

Before v1, query tabs were an editor and results split (`QueryCanvas`) with no assistant. `AgentTools::get_schema_dbml` already built live DBML for MCP clients, but users who wanted a query from a description left Mystique, pasted schema into an external chat, and pasted the query back.

Problems with that:

1. The user copies schema by hand, though the product already has it.
2. An external chat ignores connection read-only and query policy.
3. Nothing records what an assistant read or ran.
4. MCP serves external clients; a user who stays in the query tab gets nothing.
5. API keys need a store the renderer cannot read, and `app_settings` is plain text.

## Goals and non-goals

### Goals (v1)

- A chat pane on query tabs only, opened from the toolbar, resizable, with its width persisted in `appPrefs`.
- A draft SQL or MQL query for the active connection, with the editor buffer and `@`-referenced tables as context.
- Provider keys in Settings; provider and model picked in the pane from the providers the user set up.
- Chats per connection in local SQLite, with tool cards.
- The built-in agent calls `AgentTools::call_tool` directly (A-2).
- Off until the user turns it on (A-4).
- Apply to editor is explicit, and the agent never runs the editor query (A-8).

### Non-goals (v1)

- Running a generated query as the user's Run.
- MCP as a separate principal (A-10).
- Duplicating tool business logic in the agent crate or reaching tools over localhost HTTP.
- Fine-tuning, RAG indexes, or storing schema snapshots per message.
- Chat on table, model or structure tabs.
- Billing or cost dashboards.
- Multi-agent or multi-user work, or cloud sync of chats.

## Decisions

D1 to D18 are the decisions of the pre-build spec, kept as the design record. The Shipped column says where the code went another way; the sections after this table describe the code.

| # | Decision (spec) | Rationale (spec) | Shipped |
| --- | --- | --- | --- |
| D1 | Chat orchestration lives in `mystique-core` (`application/agent_chat.rs` plus `application/llm/`), not `mystique-mcp`. A-2 means the same tool surface, not HTTP to `mystique-mcp`. | `mystique-mcp/src/lib.rs`: in-app agents call `AgentTools` directly. MCP stays an HTTP adapter for external clients. | Changed: the loop and LLM client are in `crates/mystique-agent`. `mystique-core` keeps chat storage (`AgentChatService`) and `AgentTools`. Tools are shared as planned. |
| D2 | Allow outbound LLM HTTP in `mystique-core` as the one exception to `BACKEND_STRUCTURE.md`, documented in the PR that adds `reqwest`. No MCP or Axum in core. Extract `mystique-agent` later if review wants core HTTP-free (Alternative D). | Persistence and `AgentTools` already live in core; a crate split is mechanical. | Superseded: `mystique-agent` existed from the start (Alternative F) and uses Rig for HTTP. `mystique-core` has no LLM dependency. |
| D3 | Master `ai.enabled` gates both the in-app agent and MCP. New installs default off. If `ai.enabled` is missing and `mcp.enabled` is true, persist `ai.enabled=true` so shipped MCP keeps running. Sub-toggles `agent.enabled` and `mcp.enabled`. `set_mcp_enabled(true)` while the master is off must not start the server or write `mcp.enabled`; it returns `"AI features are off"`. | A-4 without silently disabling existing MCP users. | Changed: `ai.enabled` gates only the built-in agent; a missing row reads as off. MCP keeps its own `mcp.enabled` and access levels. There is no `agent.enabled` key and no grandfather step. |
| D4 | Threads are per connection. `workspace_tab_id` is a nullable hint with no FK. `database` is stored on the thread and bound into tools. | Many query tabs per connection, tab ids are ephemeral, and threads should survive tab close. | Changed: chats are per connection (`agent_chats.connection_id`) with no tab or database column. The pane sends the current database with each message. |
| D5 | Default provider xAI (`https://api.x.ai/v1`), default model `grok-4.5`, env-style key name `XAI_API_KEY`. | A-7. The model lists are a starting catalog; unknown ids pass through. | Changed: 12 cloud providers plus Ollama, and no app-wide default provider. Each provider has a default model in `providers.rs`. Keys are never read from the environment. Model ids still pass through unchecked. |
| D6 | New AI keys use `keyring`, service `dev.mystique.db`, account `ai.api_key.<provider>`. Never SQLite. | Do not copy the plaintext `secret_ref` of the time. | Changed: keys are sealed in the vault as `ai:<provider>` (see Key storage). Only the vault key is in the OS keychain. |
| D7 | Draft apply is frontend-only: parse the fenced `sql` / `mql` block, store `draft_body` on the assistant message, and Apply calls `workspaceSession.setQueryDraft(tab.id, ...)` and bumps a `draftEpoch` prop on `QueryCanvas`. | A-8. No new `AgentTools` method. | Mostly as planned: Apply calls `setQueryDraft`, and the backend extracts `draft_body`. There is no `draftEpoch`. |
| D8 | The agent may call `execute_readonly_query` to probe a draft, at most 3 probes per run. Probes do not write `query_history`. The empty state discloses probes. | Probing improves drafts; the editor Run stays the official execution and history path. | Changed: no probe cap. Agent queries run on their own engine session and are logged in `query_history` with source `agent`. |
| D9 | Tool `connection_id` and `database` are forced to the thread's values; a mismatch is a tool error. | Stops a prompt-injected model from reading another profile or another catalog on the same credential. | As planned (`BoundTools::bind`). `database` is bound only when the pane sent one. |
| D10 | The orchestrator injects schema from a process-wide cache on `AgentRuntime` instead of waiting for the model to call `get_schema_dbml`. The model can still call it, `list_objects` or `describe_object` for more. Store a `schema_hash` on the run, not the DBML. | First-token quality; the cache must outlive one IPC call. | Dropped: nothing preloads schema, because that costs several DB round trips per send. The model fetches what it needs, and `@`-referenced tables are described before the first model call. |
| D11 | The pane is keyed by `WorkspaceTab.id` plus `connectionId`. On remount it re-attaches to any live run (D16). `{#key}` is not a cancellation boundary. | Query tabs must not share composer state, but streams live in `AgentRuntime`. | Changed: no `{#key}`. The conversation and the live run are in the `agentChat` store (`chat.svelte.ts`), which survives remounts and pane close. |
| D12 | One active run per thread, enforced in one `with_conn` transaction through `agent_threads.active_run_id`. Crash repair marks `pending` and `streaming` runs `interrupted` at `AgentRuntime` init, before any send. | Check-then-insert across two IPC calls races. | Changed: an in-memory `RunRegistry` allows one live run per chat; a second send gets "This chat is still answering. Stop it or wait." There are no run rows, so nothing needs repair. |
| D13 | Retention in app code, not triggers: 50 threads per connection, messages cascade with threads, runs and tool calls older than 90 days pruned. Chips survive the run prune through tool-role message columns. IDs are UUID v4. | Same pattern as query history, with a per-connection query. | Changed: no pruning. `list_agent_chats` returns the newest 50 chats per connection; older ones stay in SQLite. Messages cascade with their chat. IDs are `INTEGER` autoincrement, sent as strings over IPC. |
| D14 | The in-app loop allows only `get_schema_dbml`, `list_objects`, `describe_object`, `execute_readonly_query` and `list_saved_queries`. MCP `tool_specs()` is unchanged. `save_query` and `list_connections` are not offered. | A-8: `save_query` is a write. A system-prompt rule cannot block a tool call; the allowlist can. `list_connections` leaks other profile ids. | Changed: eight read tools, plus `execute_query` when the agent's access level allows writes (see Tools). `save_query` and `list_connections` are still not offered. |
| D15 | `AgentRuntime` is long-lived (`Arc` on `AppState`) and holds the schema cache, the in-flight runs (each `RunHandle` keeps `partial_text`) and cancel watches. `with_conn` is never held across `reqwest` or `AgentTools` awaits. | Per-call service structs are ephemeral, so a cache on them does nothing. | Partly: `AppState.agent` is an `AgentService` whose `AgentRuntime` holds the run registry. There is no schema cache. |
| D16 | Remount re-subscribes: live tokens live in `RunHandle.partial_text`; on mount the pane calls `get_agent_run` (which returns `partialContent` and `toolCalls`) and hydrates the reply from `partialContent`, because `list_agent_messages` has no tokens until the run ends. Other tabs see a live thread read-only. | D4 and D11 pull in different directions. | Changed: the frontend store keeps the live run, so a remount needs no backend call. There is no `get_agent_run`. |
| D17 | At most 8 tool rounds and 3 `execute_readonly_query` calls per run; `max_tokens` 4096. On the cap, stop, persist the partial text with `error='tool_round_limit'`, and emit `done`. | An unbounded loop can hammer the user DB and the cloud API. | Changed: at most 16 model calls per run, then an `exhausted` event and a saved note; the pane offers Continue. `max_tokens` is 4096 and a run stops after 180 seconds. |
| D18 | The conversation window is a byte budget: the last 20 messages and at most 48 KiB of content. Tool rows collapse to `{tool, ok, n}`. | There is no tokenizer in the tree, so the window is measured in bytes. | Changed: up to 40 earlier messages within 96,000 characters; see Context. |

## Design

### Pane and UX

The Agent button in the query toolbar (`QueryToolbar.svelte`) toggles `appPrefs.agentChatOpen`. That state is not persisted, so the pane starts closed. `WorkspaceMainPane.svelte` renders it beside `QueryCanvas` on query tabs only:

```svelte
{#if appPrefs.agentChatOpen}
  <div
    class="flex h-full shrink-0"
    style="width: {appPrefs.agentChatPanelWidth}px"
  >
    <Lazy
      component={AgentChatPane}
      tabId={activeTab.id}
      connectionId={activeSession.profile.id}
      connectionName={activeSession.profile.name}
      engine={String(activeSession.profile.engine)}
      database={currentDatabaseName}
    />
  </div>
{/if}
```

The width is stored in `localStorage` under `mystique-agent-chat-panel-width`, default 320px, clamped to 280–720px (`AGENT_CHAT_PANEL_WIDTH_*` in `src/lib/app/prefs.svelte.ts`).

The pane (`src/lib/features/workspace/agent/ui/AgentChatPane.svelte`) has:

- A chat menu ("New chat" plus this connection's chats), an agent menu (built-in or an added external agent) and a provider and model menu that lists only providers the user set up. Picking a model on a saved chat stores it on the chat (`update_agent_chat`).
- A notice in place of the thread when the agent is off ("Agent is off") or no provider is set up ("No provider set up"). Both buttons open Settings at the AI section.
- A welcome with starter prompts on an empty chat.
- The thread: markdown replies, tool cards (`AgentToolCard.svelte`), the live reply while streaming, Stop, and Continue after an `exhausted` run.
- A composer with `@table` mentions. Cmd/Ctrl+Enter sends.

A code block in a reply has a Copy button, and a query block (`sql`, `mql` and similar tags, per `isQueryLang` in `markdown.ts`) also has Apply to editor (`ChatCodeBlock.svelte`), and an assistant message with a saved `draftBody` has an Apply button. Apply calls `workspaceSession.setQueryDraft(tabId, sql)`, replacing the editor text. It does not run the query.

Fix with AI on the query error banner queues the failed statement, the error and its position (`workspaceSession.queueAgentFix`) and opens the pane. The turn is sent with `fix` set, and the backend turns it into the repair prompt.

### Architecture

```mermaid
flowchart TB
  subgraph fe [Svelte]
    Pane[AgentChatPane]
    Settings[AiSettings]
    Draft[workspaceSession.setQueryDraft]
  end

  subgraph tauri [src-tauri]
    IPC[ipc/agent.rs]
    Chan["Channel of AgentEvent"]
  end

  subgraph agent [mystique-agent]
    Runtime[AgentRuntime and RunRegistry]
    Loop[turn loop]
    Model[Rig model]
    Bound[BoundTools]
    Keys[SecretStore]
  end

  subgraph core [mystique-core]
    Chats[AgentChatService]
    Tools[AgentTools]
    Vault[(vault: secrets table)]
    CM[ConnectionManager]
  end

  subgraph ext [External]
    LLM[Cloud provider or Ollama]
    Engine[(user database)]
  end

  Pane -->|invoke| IPC
  Settings -->|invoke set_ai_*| IPC
  IPC --> Runtime
  Runtime --> Chats
  Runtime --> Keys
  Keys --> Vault
  Runtime --> Loop
  Loop --> Model
  Model -->|HTTPS| LLM
  Loop --> Bound
  Bound --> Tools
  Tools --> CM
  CM --> Engine
  Loop -->|events| Chan
  Chan --> Pane
  Pane -->|Apply| Draft
```

Rules the code keeps:

- The frontend never reads an API key. `get_ai_settings` reports only whether each provider has one.
- The built-in agent calls `AgentTools::call_tool` in process and **never** goes through the MCP HTTP server (`crates/mystique-mcp/src/lib.rs`, `crates/mystique-agent/src/lib.rs`). An external (ACP) agent does reach the tools through the running MCP server; see `docs/ACP.md`.
- `src-tauri/src/ipc/agent.rs` is a thin adapter over `mystique-agent`.

Where the code lives:

```
crates/mystique-agent/src/
  lib.rs, service.rs             # AgentService: app, SecretStore, AgentRuntime
  secrets.rs                     # API keys as ai:<provider>; AiSettingsView
  providers.rs, providers/catalog.rs   # 12 cloud providers + Ollama, default models, catalog
  tools.rs, tools/defs.rs, tools/leaked.rs   # BoundTools, tool definitions, tool calls printed as text
  kit.rs                         # parts mystique-acp reuses
  runtime.rs                     # send, open_turn, cancel, settings keys
  runtime/{runs,turns,context,prompt,model,stream,events,host,draft,friendly,ollama}.rs
crates/mystique-agent/tests/{model_wire,turn_loop,write_tools}.rs
crates/mystique-core/src/application/agent_chat.rs          # AgentChatService (CRUD)
crates/mystique-core/src/domain/agent_chat.rs
crates/mystique-core/src/storage/sqlite/repositories/agent_chats.rs
crates/mystique-core/src/application/agent_tools.rs (+ agent_tools/)
crates/mystique-core/src/secrets.rs                         # vault
crates/mystique-core/schema/schema.sql                      # agent_chats, agent_messages, secrets
src-tauri/src/ipc/agent.rs
src-tauri/src/lib.rs                                        # AppState.agent: AgentService
src/lib/features/workspace/agent/                           # api.ts, chat.svelte.ts, settings.svelte.ts, live-run.ts, mentions.ts, ui/
src/lib/features/workspace/shell/ui/WorkspaceMainPane.svelte
src/lib/features/workspace/query/ui/QueryToolbar.svelte, QueryCanvas.svelte
src/lib/features/settings/ui/AiSettings.svelte
src/lib/app/prefs.svelte.ts
```

### A run

```mermaid
sequenceDiagram
  participant FE as AgentChatPane
  participant IPC as ipc/agent
  participant RT as AgentRuntime
  participant DB as SQLite
  participant Loop as turn loop
  participant LLM as Rig model
  participant Tools as AgentTools

  FE->>IPC: send_agent_message(request, onEvent)
  IPC->>RT: send
  RT->>RT: ai.enabled, provider set up, model
  RT->>DB: open_turn: create or update chat, read earlier messages, save user message
  RT-->>FE: { chat, user }
  RT->>Loop: spawn execute_run
  Loop->>Tools: describe_object for each @table
  loop up to 16 model calls
    Loop->>LLM: stream request
    LLM-->>Loop: text, reasoning, tool calls
    Loop-->>FE: textDelta / reasoningDelta (batched)
    opt tool call
      Loop-->>FE: toolCallStart (args redacted)
      Loop->>Tools: call_tool(name, bound args, ToolCaller::Agent)
      Tools-->>Loop: JSON
      Loop->>DB: save tool card
      Loop-->>FE: toolCallEnd
    end
  end
  Loop->>DB: save reply with draft_body
  Loop-->>FE: done
```

`AgentRuntime::send` (`crates/mystique-agent/src/runtime.rs`) refuses the turn before saving anything when:

- `ai.enabled` is off: "AI agent is off. Enable it in Settings."
- the message is empty and there is no `fix`;
- a cloud provider has no saved key ("No API key for {label}. Add one in Settings.") or Ollama has no saved URL ("Ollama is not set up. Add it in Settings.");
- no model was picked and the provider has no default (Ollama).

`open_turn` then creates the chat (titled from the first line of the message, cut to 45 characters plus an ellipsis past 48) or checks that the existing chat belongs to this connection, claims the chat in the `RunRegistry`, reads the earlier messages and saves the user message. The IPC call returns the chat and the user message at once; the run continues on a Tokio task.

The loop (`runtime/turns.rs`) streams a model call, runs the tool calls it asks for, and repeats until the model answers. A provider failure is retried once, and only while nothing of that call has streamed. Tool calls the model prints as JSON text get up to three repair rounds. A failed tool call goes back to the model as the repair prompt (statement, error and position).

A run ends in one of these ways:

| End | What is saved | Event |
| --- | --- | --- |
| Answer | The reply, with `draft_body` (see Data model) | `done` |
| 16 model calls used | The text so far plus a note to press Continue | `exhausted`, then `done` |
| Stop (`cancel_agent_message`) | The partial text, if any, with "_Stopped._" | `error` (`cancelled`) |
| 180 seconds pass | The partial text, if any, with "_Timed out._" | `error` (`timeout`) |
| Provider failure | The partial text, if any, with a note | `error` (`provider`) |

Stop and the time limit cancel the run's token and abort its task, which drops the provider request and any tool call in flight. App quit cancels every live run (`cancel_all`). A crash loses the in-flight reply; the user message is already saved.

### Context the model gets

- The task contract (`TASK_CONTRACT` in `runtime/prompt.rs`): finish with one fenced `sql` or `mql` draft, use schema-qualified names, check tables with `describe_object` or `get_schema_dbml` instead of inventing them, run writes only when offered and asked for, use native tool calls, and never ask for hosts, passwords or schema pastes.
- Workspace context: connection name, engine, database ("(default catalog)" when none) and the live editor buffer, cut at 40,000 bytes.
- Up to 8 `@`-referenced tables, with the columns `describe_object` returned.
- Up to 40 earlier messages of the chat. The whole conversation is cut from the oldest end to 96,000 characters (`CONTEXT_BUDGET_CHARS`), and an assistant message with tool calls is kept or dropped together with its results. The pane gets a `contextCompacted` event when that happens.
- Tool results over 12,000 characters reach the model as head and tail; tool cards from earlier turns are folded into that turn's reply at 2,000 characters.

The model gets no preloaded schema. Each model call sends `max_tokens` 4096.

### Tools

`BoundTools` (`crates/mystique-agent/src/tools.rs`) offers the shared `AgentTools` specs with `connection_id` removed from the schema, then binds it on every call:

| Tool | Offered |
| --- | --- |
| `get_schema_dbml`, `list_objects`, `describe_object`, `sample_rows`, `explain_query`, `infer_fields`, `execute_readonly_query`, `list_saved_queries` | Always |
| `execute_query` | When the agent's access level allows writes somewhere, or a connection asks for approval |
| `save_query`, `list_connections` | Never |

Binding rejects a `connection_id` other than the chat's connection, and a `database` other than the pane's when the pane sent one. Calls run as `ToolCaller::Agent`, so the agent's access level (default `read`), production rules and the approval dock apply exactly as for MCP. A write that waits for approval sends `toolApprovalPending`. A tool result over 32,768 bytes of JSON is replaced with a 32,000-byte preview marked `_truncated`.

Agent tool calls use their own engine session (`agent:<connection id>`), not the query tab's, and are logged in `query_history` with source `agent`.

### Providers

The model layer is Rig 0.46 with its `reqwest` and `rustls` features; the loop around it is Mystique's. `AgentProvider` (`crates/mystique-agent/src/providers.rs`) lists `openai`, `anthropic`, `google`, `groq`, `together`, `mistral`, `cohere`, `huggingface`, `moonshot`, `deepseek`, `openrouter`, `xai` and `ollama`. Every provider except Ollama needs a key. Cloud models come from the static catalog in `providers/catalog.rs`; Ollama models are listed from the local daemon. The pane keeps the chosen provider when the user has set it up and otherwise falls back to the first provider set up, with that provider's default model when no model is chosen (`resolveAgentProvider` in `configured.ts`). A model id the catalog does not list is sent as is.

### Key storage

API keys are AES-256-GCM envelopes in the `secrets` table (owner `app`, kind `ai:<provider>`), sealed with the vault key. The vault key is the only thing in the OS keychain (`dev.mystique.db` / `vault.v1`); debug builds cache it in a 0600 file. Settings reads which providers have a key without loading the vault key. Saving an empty key deletes it. Ollama needs no key.

### Settings

| `app_settings` key | Default | Notes |
| --- | --- | --- |
| `ai.enabled` | off (missing row) | `"true"` or `"1"` turns the built-in agent on |
| `ai.ollama.base_url` | `http://127.0.0.1:11434` when unset | Saving any URL, even the default, marks Ollama as set up; saving an empty one deletes the row. The URL is stored as typed. |

The per-connection access levels for the agent and MCP are separate settings (`application/tool_access.rs`).

`get_ai_settings` and the `set_ai_*` commands return:

```rust
pub struct AiSettingsView {
    pub enabled: bool,
    pub ollama_base_url: String,
    /// True after the user saves an Ollama URL (even the default).
    pub ollama_configured: bool,
    pub keys: Vec<AiKeyStatus>,
    pub providers: Vec<crate::AgentProviderInfo>,
}
```

`AiKeyStatus` is `{ provider, hasKey }`; Ollama always reports `hasKey: true`. The Settings UI is `src/lib/features/settings/ui/AiSettings.svelte`, backed by the `aiSettings` store in `src/lib/features/workspace/agent/settings.svelte.ts`. External agents are configured in `AgentBackendSettings.svelte` (see `docs/ACP.md`).

## API

### Tauri commands

Registered from `src-tauri/src/ipc/agent.rs`. Argument names are as the frontend passes them.

| Command | Args | Returns |
| --- | --- | --- |
| `get_ai_settings` | none | `AiSettingsView` |
| `set_ai_enabled` | `{ enabled }` | `AiSettingsView` |
| `set_ai_ollama_url` | `{ url }` | `AiSettingsView` |
| `set_ai_api_key` | `{ provider, key }` | `AiSettingsView` |
| `list_agent_models` | `{ provider }` | `AgentModelInfo[]` |
| `list_agent_chats` | `{ connectionId }` | `AgentChat[]`, newest `updatedAt` first, at most 50 |
| `list_agent_messages` | `{ chatId }` | `AgentMessage[]`, oldest first |
| `update_agent_chat` | `{ input: { id, title?, provider?, model? } }` | `AgentChat` |
| `delete_agent_chat` | `{ id }` | `boolean` |
| `send_agent_message` | `{ request: SendAgentMessage, onEvent: Channel<AgentEvent> }` | `{ chat, user }` |
| `cancel_agent_message` | `{ chatId }` | `boolean`, false when nothing was running |

`SendAgentMessage` carries `connectionId`, `connectionName`, `engine`, `database`, `chatId`, `provider`, `model`, `text`, and optionally `editorQuery`, `mentions` and `fix`. With `provider: "acp"` the turn goes to the external agent; its commands are listed in `docs/ACP.md`.

The TypeScript types come from the Rust structs through ts-rs (`pnpm gen:ipc`) and are imported from `#core/contracts`.

### Events

Each `send_agent_message` gets its own Tauri `Channel`. Events are `AgentEvent` (`runtime/events.rs`), tagged by `type`. Text and reasoning deltas are batched every 75 ms (`DELTA_FLUSH`), and every event is redacted before it crosses IPC. A run ends with exactly one `done` or `error`.

| `type` | Fields | Meaning |
| --- | --- | --- |
| `textDelta` | `text` | Reply text |
| `reasoningDelta` | `text` | Model reasoning |
| `toolCallStart` | `id`, `name`, `args` | A tool call starts; `args` are redacted |
| `toolCallEnd` | `id`, `ok`, `summary`, `messageId?` | The tool call finished; `messageId` is the saved tool card |
| `toolApprovalPending` | `id`, `approvalId`, `sql`, `needed` | A write waits in the approval dock; `needed` is `write` or `full` |
| `contextCompacted` | `droppedMessages`, `trimmedResults` | Older context was dropped or shortened |
| `exhausted` | `turns` | The model-call budget ran out |
| `done` | `messageId`, `tokens` | The reply is saved; `tokens` has `input`, `output`, `cachedInput` |
| `error` | `kind`, `message` | `kind` is `cancelled`, `timeout`, `provider` or `internal` |

## Data model

The tables are part of `crates/mystique-core/schema/schema.sql`, the single schema; there are no migrations (see `docs/SQLITE_SCHEMA.md`).

```sql
CREATE TABLE agent_chats (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  connection_id INTEGER NOT NULL REFERENCES connections (id) ON DELETE CASCADE,
  title         TEXT    NOT NULL,
  provider      TEXT    NOT NULL,
  model         TEXT    NOT NULL,
  created_at    TEXT    NOT NULL,
  updated_at    TEXT    NOT NULL
);

CREATE INDEX idx_agent_chats_connection ON agent_chats (connection_id, updated_at DESC);

CREATE TABLE agent_messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id    INTEGER NOT NULL REFERENCES agent_chats (id) ON DELETE CASCADE,
  role       TEXT    NOT NULL CHECK (role IN ('user', 'assistant', 'tool')),
  content    TEXT    NOT NULL,
  tool_name  TEXT,
  draft_body TEXT,
  created_at TEXT    NOT NULL
);

CREATE INDEX idx_agent_messages_chat ON agent_messages (chat_id, created_at);
```

- Deleting a connection deletes its chats, and deleting a chat deletes its messages.
- `agent_chats.provider` and `model` are the last ones used on the chat. An external agent's chat stores `acp` and the agent's name.
- A `user` row holds what was sent, including the repair prompt for Fix with AI.
- A `tool` row is a tool card: `tool_name` and, in `content`, pretty-printed JSON `{ "args": ..., "result": ... }` or `{ "args": ..., "error": ... }`. The arguments are redacted; the result is stored as the tool returned it, after the 32 KiB cut.
- An `assistant` row holds the reply; `draft_body` is the first ` ```sql ` block, else the first ` ```mql `, else ` ```mongodb `, else the first fenced block of any kind under 20,000 bytes (`runtime/draft.rs`).
- Saving a message updates its chat's `updated_at`.
- Nothing prunes these tables.

Not stored: API keys outside the vault, schema snapshots, raw provider streams, token counts.

## Alternatives considered

These are the alternatives the pre-build spec weighed. The outcome line of each says what shipped.

### A. Renderer calls the localhost MCP server

Call `http://127.0.0.1:17321/mcp` from Svelte with the MCP bearer token. It would reuse the MCP transport, but it breaks A-2 and the rule in `mystique-mcp/src/lib.rs`, puts the token and tool results in the renderer, adds a hop and CORS, couples the pane to whether MCP is running, and repeats auth the desktop already has.

Rejected. The built-in agent calls `AgentTools` in process. (An external ACP agent does use the MCP server, by design; see `docs/ACP.md`.)

### B. In-memory threads only

No storage work, but quitting loses chats, there is no audit, and a tab cannot resume its last thread. Rejected; chats are in SQLite.

### C. One hardcoded provider

A smaller adapter, but it breaks A-7 and blocks air-gapped users. Rejected. The spec planned one OpenAI-compatible client plus an Anthropic client; the code uses Rig for 12 cloud providers and Ollama.

### D. Extract a `mystique-agent` crate later

`BACKEND_STRUCTURE.md` keeps HTTP and MCP out of `mystique-core`. D2 proposed an exception for outbound LLM calls and a mechanical extract if review objected: a new crate holding the LLM clients, redaction and the run loop, depending on core for `AgentTools` and storage. This honors the layering rule but adds a crate before the LLM surface is stable.

Superseded by F.

### E. Threads per tab only

Simpler to reason about, but closing a tab orphans or deletes useful chats, and tab ids are ephemeral. Rejected; chats are per connection.

### F. `mystique-agent` crate from the start

The extract from D, done before any HTTP lands in core. The spec rejected it for v1 because the extra Cargo plumbing would slow the first PRs.

Shipped: `crates/mystique-agent` depends on `mystique-core` and Rig, and core has no LLM dependency.

### G. Confirm-gated `save_query` and an opt-in for probes

Keep the in-app tool list identical to MCP, make `save_query` wait on a frontend confirm, and put probes behind an "allow read-only probes" switch. Closer to the letter of A-3, but the confirm IPC is a new surface that is easy to get wrong, and a confirm driven by the model still races.

Rejected for v1 in favor of the D14 allowlist. The shipped code has an approval dock, shared with MCP, where a write through `execute_query` can wait for the user; `save_query` is still not offered.

## Security and privacy

| Threat | Mitigation in the code |
| --- | --- |
| API key in SQLite, the renderer or logs | Sealed in the vault; the frontend sees `hasKey` only; Settings lists keys without loading the vault key |
| Prompt injection reads another connection or catalog | `BoundTools::bind` rejects a mismatched `connection_id` or `database` (D9); `list_connections` is not offered |
| Prompt injection writes | `execute_query` is offered only when the agent's level allows writes or a connection asks for approval; the agent's default level is `read`; levels, production rules and the approval dock apply as for MCP |
| Secrets in the streamed trace | `AgentEvent::redacted` masks URI userinfo, secret `key=value` and JSON fields, and SQL account passwords in tool arguments, summaries, approval SQL and error messages; tool cards store redacted arguments |
| Secret-looking cells in query results | Not masked. The model receives results (head and tail past 12,000 characters) and tool cards store them (preview past 32 KiB) |
| Silent network | `ai.enabled` is off until the user turns it on; a turn is refused before any chat row or provider call when it is off or the provider is not set up |
| Ollama URL pointing somewhere unexpected | No check: the URL is stored as typed, and the user sets it |
| Runaway loop | 16 model calls, 180 seconds, Stop |
| Audit | Tool cards in `agent_messages`; agent queries in `query_history` with source `agent` |

The desktop user is the only principal (A-10 is out of scope).

A provider receives the task contract, the workspace context (connection name, engine, database, editor buffer), the referenced tables' columns, the conversation, and tool results. It never receives a Mystique connection password or the API key in the prompt.

## Observability

The loop logs each tool call at `debug` with redacted arguments, warns when a tool card cannot be saved, and logs an error when a run task panics. It does not log prompts or replies. Token counts reach the pane on `done` and are not stored. There are no spans or metrics specific to the agent.

## Rollout

The agent shipped off by default: `ai.enabled` has no row on a new install. Turning it off makes `send_agent_message` refuse new turns, and the pane shows "Agent is off". Keys can be deleted in Settings. The tables are in the single schema, so there is no migration to roll back.

## Open questions

The spec set defaults for these so work could start. v1 settled them as follows.

| Topic | Spec default | Settled as |
| --- | --- | --- |
| Thread scope | Per connection plus a tab hint (D4) | Per connection, no tab hint |
| Default provider | xAI `grok-4.5` (D5) | No default; the pane falls back to the first provider the user set up |
| Master AI switch | `ai.enabled` gates the agent and MCP (D3) | `ai.enabled` gates the built-in agent only |
| Probe queries | Yes, read-only, 3 per run (D8) | Yes, no per-run cap, logged in history |
| Core or `mystique-agent` | Core with an exception (D2) | `mystique-agent` |
| Model catalog freshness | Static lists plus optional `/v1/models` | Static catalog for cloud providers; Ollama listed from the daemon |

## Risks

| Risk | Mitigation |
| --- | --- |
| Large schemas blow the context | No preload; the model asks for what it needs; 96,000-character budget with compaction |
| The model invents tables | Task contract rule 2 and `describe_object`; the user reviews the draft in the editor |
| The user thinks Apply runs the query | The button says Apply to editor; Apply only sets the editor text |
| Result rows with sensitive values reach the provider and SQLite | Access levels limit what the agent can read; results are not masked |
| Two tabs send to the same chat | `RunRegistry` allows one live run per chat |
| A crash mid-run | The user message is saved; the in-flight reply is lost |
| Provider errors are unreadable | `runtime/friendly.rs` turns them into one sentence |

## Possible v1.x extensions

| Idea | Existing tools | New work |
| --- | --- | --- |
| Explain selected SQL | Schema tools | The editor buffer goes with each turn; a selection does not |
| Why 0 rows? | `execute_readonly_query`, `describe_object` | Prompt preset; optional row-count probe |
| SQL and MQL translation | Schema plus language in the context | Prompt only when the engine matches |
| Document a query | Apply, then the editor's Save | The reply returns a comment header |
| Suggest indexes (draft only) | `describe_object` | Text plus a commented `CREATE INDEX` in the draft |
| Seed `INSERT` drafts | `describe_object`, `sample_rows` | Draft only |
| Apply to selection | None | Editor API change |
| `propose_draft` tool | None | In-app-only tool, or add it to MCP too |
| Cost | Token counts on `done` | Store them and price per model |
| Agent on table tabs | `describe_object` | Different UX |
| Ask the agent from the history sidebar | `query_history` | One-click action |

## References

- Agent crate: `crates/mystique-agent/src/` (layout under Architecture)
- Agent tools: `crates/mystique-core/src/application/agent_tools.rs` and `agent_tools/`
- Access levels: `crates/mystique-core/src/application/tool_access.rs`, `agent_tools/levels.rs`
- DBML builder: `crates/mystique-core/src/application/dbml.rs`
- Vault: `crates/mystique-core/src/secrets.rs`
- Chat storage: `crates/mystique-core/src/application/agent_chat.rs`, `storage/sqlite/repositories/agent_chats.rs`
- Schema: `crates/mystique-core/schema/schema.sql`, `docs/SQLITE_SCHEMA.md`
- MCP server (not called by the built-in agent): `crates/mystique-mcp/src/lib.rs`, `src/server.rs`, `src/service.rs`
- External agents: `docs/ACP.md`, `crates/mystique-acp`
- IPC: `src-tauri/src/ipc/agent.rs`
- Pane: `src/lib/features/workspace/agent/ui/AgentChatPane.svelte`; store `src/lib/features/workspace/agent/chat.svelte.ts`
- Placement: `src/lib/features/workspace/shell/ui/WorkspaceMainPane.svelte`; toggle in `src/lib/features/workspace/query/ui/QueryToolbar.svelte`
- Pane prefs: `src/lib/app/prefs.svelte.ts`
- Settings: `src/lib/features/settings/ui/AiSettings.svelte`
- Layering: `docs/BACKEND_STRUCTURE.md`

## PR plan

This is the plan the spec started from, kept as the record. What shipped differs:

- The agent code is in `crates/mystique-agent`, not `mystique-core` (D1, D2).
- The tables are `agent_chats` and `agent_messages` in the single `schema.sql`, not a `004_agent_chat.sql` migration with `agent_threads`, `agent_runs` and `agent_tool_calls` (D4, D12, D13).
- Keys are sealed in the vault, not stored with `keyring` (D6).
- Providers go through Rig, not hand-written OpenAI-compatible and Anthropic SSE clients. `tests/model_wire.rs` replays recorded provider replies on a local socket in place of the planned fixture files.
- Events go over a Tauri `Channel`, not `agent-run://{runId}` events, and there is no `get_agent_run` or `list_agent_tool_calls`.
- The frontend is under `src/lib/features/workspace/agent/` and `src/lib/features/settings/ui/`, not `src/lib/components/`. There is no `draftEpoch`, no `openAppSettings` store (the pane opens Settings through the command registry), and no Cmd+Shift+L shortcut.

The plan was incremental, each PR reviewable on its own, starting with PR 1 and PR 2 in parallel. Sizes were engineering-day estimates for one owner.

### PR 1: keychain secret store and AI provider settings (1–2d)

**Title:** `feat(agent): keychain secret store and AI provider settings`

**Depends on:** none

**Change:** Persist `ai.enabled`, `agent.enabled`, provider, base URL and models in `app_settings`, grandfathering `ai.enabled` for existing MCP users (D3). Keys in the keychain (D6). A Settings AI section with a hardcoded model list, no LLM calls, and a store to open Settings at a section.

### PR 2: SQLite tables, repository and repair (1–2d)

**Title:** `feat(agent): persist threads, messages, runs, and tool-call audit`

**Depends on:** none (parallel with PR 1)

**Change:** Thread, message, run and tool-call tables; CRUD; the one-active-run check (D12); 50-thread retention (D13); crash repair before dogfood. No HTTP.

### PR 3: LLM provider adapters and layering note (2d)

**Title:** `feat(agent): OpenAI-compatible and Anthropic streaming clients`

**Depends on:** PR 1

**Change:** `LlmProvider::stream_chat` with tool-argument buffering, where a parse failure ends the run without calling a tool. Recorded SSE fixtures, no live network in CI. The `BACKEND_STRUCTURE.md` exception for outbound LLM calls in the same PR (D2).

### PR 4: chat orchestrator, AgentRuntime and redaction (3d)

**Title:** `feat(agent): chat loop with schema inject and audited tool calls`

**Depends on:** PR 2, PR 3 (PR 1 for keys)

**Change:** System prompt, schema cache (D10), allowlist (D14), caps (D17), column-aware result redaction, persisted runs and tool calls, draft extraction. Tests for binding, a `password` column fixture, the 9th tool call cut off, and no `append_query_history`.

### PR 5: Tauri IPC and streaming events (1d)

**Title:** `feat(agent): IPC commands and agent-run events`

**Depends on:** PR 4

**Change:** The full desktop API and `AgentRuntime` on `AppState` with repair at setup. No pane yet.

### PR 6: query-tab pane chrome and disabled CTA (1–2d)

**Title:** `feat(agent): query-tab agent pane chrome and settings CTA`

**Depends on:** PR 1; PR 5 for live data

**Change:** The pane, visible with a Settings button when the agent is off; collapse and resize; a shortcut to focus the composer. No streaming.

### PR 7: stream, remount re-attach, Apply and chips (2–3d)

**Title:** `feat(agent): streaming chat, remount re-attach, and Apply to editor`

**Depends on:** PR 5, PR 6

**Change:** Threads, streaming, remount re-attach (D16), chips, Apply with `draftEpoch` (D7), Copy, Save after Apply, Stop.

### PR 8: tracing and remaining docs (0.5d)

**Title:** `docs(agent): architecture notes and tracing spans`

**Depends on:** PR 4

**Change:** `agent.run`, `agent.tool` and `agent.llm.http` tracing spans. None of these spans exist in the code.
