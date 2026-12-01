# Frontend structure

> Vertical feature slices for Mystique (Svelte 5 + Tauri).

The frontend is grouped by feature. A feature owns its components, state, pure
logic, types and IPC together, so changing one thing means opening one folder.

## Zones

```text
src/
├── app.css                       # Tailwind entry + type scale
├── routes/                       # thin mounts; nothing else lives here
│   ├── +layout.ts                # ssr = false (SPA)
│   ├── +layout.svelte            # theme, ui-scale, keymap + command dispatch, app-wide modals and docks
│   ├── +page.svelte              # <ConnectionsPage />
│   └── workspace/+page.svelte    # <WorkspacePage />
└── lib/
    ├── core/                     # domain-free; imported by everyone, imports nobody
    │   ├── ui/                   # Button, Field, Modal, Select… (the design system)
    │   ├── ipc/                  # the typed Tauri command surface + bindings.gen.ts (generated)
    │   ├── commands/             # command registry: keys, focus scopes, native-menu dispatch
    │   ├── contracts/            # re-exports of the generated IPC types + frontend-only shapes
    │   └── util/                 # cn, motion, ui-scale, files, clipboard, time, highlight
    │
    ├── engines/                  # per-database adapters, one folder per engine
    │   ├── types.ts              # EngineAdapter
    │   ├── registry.ts           # id → adapter, aliases, fallback
    │   ├── products.ts           # product → runtime table (mirrors products.rs)
    │   ├── capabilities.ts       # pure helpers over EngineCapabilities
    │   ├── ui/                   # shared connection forms: Host, File, URI, SSH, SSL fields
    │   ├── sql/                  # shared SQL formatter + completion schema
    │   └── postgres/ mysql/ mongodb/ sqlite/
    │
    ├── features/                 # vertical slices
    │   ├── about/                # About dialog (App menu › About Mystique)
    │   ├── approvals/            # approval dock for agent and MCP writes above their access level
    │   ├── connections/          # home screen: profiles, picker, create/edit form, password and SSH host-key prompts
    │   ├── settings/             # appearance, workspace, AI and agents, MCP, passwords
    │   ├── shortcuts/            # keyboard reference
    │   ├── titlebar/             # custom window titlebar
    │   ├── toast/                # app-wide toasts and status-footer notes
    │   ├── updater/              # app updates from GitHub Releases
    │   └── workspace/
    │       ├── index.ts          # aggregate: re-exports the shell's WorkspacePage for routes
    │       ├── session/          # kernel: session store, tabs, drafts, write guard, per-connection cache (no UI)
    │       ├── shell/            # composition: panes, sessions rail, tabs, modals
    │       ├── catalog/          # live catalog per connection, labels, icons
    │       ├── explorer/         # object tree, structure panel
    │       ├── structure/        # structure tab loading, per-connection cache
    │       ├── data-grid/        # shared grid core: selection, keys, copy, file export, windowing, GridTable
    │       ├── table/            # table tab: editable grid, filters, paging, saves, row inspector
    │       ├── transfer/         # table import / export dialogs and runs
    │       ├── query/            # editor/, run/, results/, explain/, params/, saved/, history/, ui/
    │       ├── er/               # canvas, layout, DBML, PNG export
    │       ├── metrics/          # server metrics tab: overview, live sessions, slow queries
    │       ├── quick-open/       # quick-open palette
    │       └── agent/            # chat pane, markdown
    │
    ├── app/                      # app-wide prefs and the command keymap (a leaf: features read it)
    └── styles/                   # tokens.css
```

Subpath imports: `#core`, `#engines`, `#features`, `#lib`, `#icons` (see `package.json` `imports`). Folder barrels are mapped there, so import `#core/ui` rather than the `index` file. A file import still needs the `.js` extension SvelteKit 3 expects.

## Anatomy of a feature

```text
features/workspace/er/
├── index.ts          # PUBLIC surface — the only path other features import
├── types.ts          # types this feature owns
├── api.ts            # the IPC calls it makes
├── layout.ts …       # pure logic
└── ui/               # its Svelte components
```

Inside a feature, import files directly (`../model`, `./ErCanvas.svelte`).
Across features, import the barrel (`#features/workspace/table`), never a file
inside one.

## Boundary rules

Direction is routes → features → app → engines → core. `pnpm check:boundaries`
enforces it (also part of `pnpm check`).

| Zone | May import | Must not |
| ---- | ---------- | -------- |
| `routes/*` | A feature's `index.ts`, its `ui/*Page.svelte`, `#lib/app`, `#core/*` | Other feature internals; styling beyond the page frame |
| `features/x/*` | Own files, `#core/*`, `#engines`, `#lib/app`, other features' `index.ts` | Another feature's internals; `routes/*` |
| `app/*` | `#core/*`, `#engines` | Features (they read `app`, not the other way round) |
| `engines/*` | `#core/*` | `#lib/app`, `#features/*` |
| `core/*` | `core/*` only | Everything domain: engines, MCP, profiles, sessions |

Outside `engines/`, import `#engines`, not an engine folder.

Workspace splits into a kernel and a shell:

- `workspace/session` is the kernel. Every feature may import it. It imports
  no UI: no `.svelte` files and nothing under a `ui/` folder.
- `workspace/shell` is composition only. Nothing imports it except routes
  (directly, or through the `#features/workspace` aggregate).

The check also fails on any import cycle across `src/lib` and `src/routes`.
Type-only imports and dynamic `import()` do not count. A cycle that cannot be
broken yet goes in `CYCLE_ALLOWLIST` in the script, with the reason.

Two more rules:

- Types live next to the code that owns them. The exception is
  `core/contracts`, which re-exports the types `mystique-ipc-gen` generates
  from the Rust IPC types with ts-rs into `core/ipc/bindings.gen.ts`. Do not
  edit the generated file: change the Rust type and run `pnpm gen:ipc`.
- No global barrels. There is no `#lib/utils` or `#lib/types`. Each feature
  exports a small surface from its own `index.ts`.

## Adding a database engine

This is the frontend side of `ConnectorRegistry::bootstrap()` (see
[`BACKEND_STRUCTURE.md`](./BACKEND_STRUCTURE.md)).

1. Create `src/lib/engines/<engine>/` with `index.ts`. Connection forms are
   shared: `engines/ui/EngineFields.svelte` shows the Host, File or URI fields
   for the engine's `connectionKind`, so an engine does not add its own
   `Fields.svelte`.
2. Implement `EngineAdapter`: connection (`emptyDraft`, `toPluginConfig`,
   `validate`), language (formatter, plus the CodeMirror dialect and
   completions loaded through `editor()`), and `defaultCapabilities`.
3. Add one `register(<engine>)` line in `engines/registry.ts`.

The rest of the app should not branch on the engine's name: the UI chrome
renders from `EngineCapabilities`, not from `if engine === "…"`. A live
session's capabilities always beat the adapter's defaults; the adapter only
supplies what a session cannot (connection-form defaults and validation, a
dialect, a badge mark).

## Styling

- Design language (required): [`DESIGN_LANGUAGE.md`](./DESIGN_LANGUAGE.md)
- Tailwind v4 + semantic tokens (`src/app.css`, `src/lib/styles/tokens.css`)
- Type: only `text-micro|caption|label|body|body-lg|title|display`, never `text-[Npx]`
- Color: only semantic tokens, never hex or `bg-gray-*` in components
- Theme via `data-theme` on `<html>`, never `dark:bg-*` for chrome
- Helper: `#core/util`'s `cn` for class composition

## Component rules

1. Build screens from `Button`, `Field`, `Select`, `Card` and the other `core/ui` primitives instead of copying their markup.
2. Customise through props: `variant`, `size`, `tone`, `full` / `fullWidth`, and snippets (`children`, `actions`).
3. Use `$bindable` for form values: the parent owns state; primitives stay controlled or bindable.
4. Primitives spread HTML attributes: they forward `...rest` for `id`, `aria-*`, `data-*`.
5. Use tokens only: no hard-coded theme hex in components (connection color props are the exception).
6. Read shared state from its store instead of passing it down through props: `workspaceSession`, `appPrefs`, and each feature's store (`catalogStore`, `historyStore`, …). State that belongs to one connection is keyed by its connectionId.

## Import style

```ts
import { Button, Field, Input, Select } from '#core/ui'
import type { ConnectionProfile } from '#core/contracts'
import { listEngineCatalog } from '#core/ipc'
import { adapterFor, formatQuery } from '#engines'
import { DataGrid } from '#features/workspace/table'
import { workspaceSession } from '../session.svelte' // same feature
```

## Where does it go?

| Need | Where |
| ---- | ----- |
| Visual control used in 2+ features | `core/ui` |
| Helper with no domain knowledge | `core/util` |
| A DTO the Rust side also speaks | a Rust type with ts-rs, re-exported from `core/contracts` |
| Anything that differs per database | `engines/<engine>` |
| Screen, panel, or the logic behind it | `features/<feature>` |
| A shortcut or native-menu command | keymap entry in `app/commands.ts`; the feature registers its handler with `commands.register` (`#core/commands`) |
| Mounting a screen | `routes` |

See also: [`UI_UX_GUIDELINES.md`](./UI_UX_GUIDELINES.md).
