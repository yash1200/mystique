# Mystique UI and UX guidelines

> Status: canonical product UX. Read it before implementing UI.  
> Code design language (tokens, type, radii, motion, palette): [`DESIGN_LANGUAGE.md`](./DESIGN_LANGUAGE.md)  
> Components: [`COMPONENT_STRUCTURE.md`](./COMPONENT_STRUCTURE.md)  
> Updated: 2026-12-01

These rules define how Mystique looks and behaves, and every screen, component
and interaction should pass them. Values (colors, type sizes, radii, shadows,
motion) live in `DESIGN_LANGUAGE.md`; this document links to it instead of
repeating them.

## 1. Design philosophy

### 1.1 Product personality

| Attribute | Direction |
| --------- | --------- |
| Tone | Precise and plain. Chrome stays quiet so the data reads first. |
| Density | Information-dense by default, with an optional Comfortable density. |
| Motion | Short and functional. No decorative parallax. |
| Differentiation | Four themes on neutral chrome, one app accent, a user-chosen color per connection, and the same views across relational and document engines. |

### 1.2 Core principles

1. Data comes first. Chrome stays quiet; grids, JSON and SQL get the contrast and focus.
2. The user always knows which connection, object and tab they are in, from the name, the connection color and the engine mark.
3. Every engine gets the same shell. Only the content region changes.
4. Every primary action has a keyboard shortcut, so power users can leave the mouse alone.
5. Destructive actions need confirmation, writes show a preview where possible, and production connections get stronger visual caution.
6. Light and dark themes get the same care and meet the same contrast rules.
7. Each connection has a user-chosen color, used the same way wherever that connection appears.

### 1.3 Anti-patterns (do not)

- The generic "AI SaaS" look: Inter everywhere, purple-on-white gradients, glassmorphism for its own sake.
- Rainbow UI unrelated to connection colors (reserve hue for identity and status).
- Modal dialogs for routine browsing (prefer panels, tabs, inline).
- Fake "capabilities preview" chips that are not live plugin data.
- Hidden critical status (connection dead, query running, uncommitted edits).
- Different layout systems per engine that retrain the user from scratch.

## 2. Themes

### 2.1 Modes and themes

| Mode | Behavior |
| ---- | -------- |
| Light | Shows the user's light theme. |
| Dark | Shows the user's dark theme. The default on first launch. |
| System | Follows the OS `prefers-color-scheme` and switches live when the OS changes. |

The user also picks one dark theme (Night or Abyss) and one light theme (Day or
Linen). [`DESIGN_LANGUAGE.md` §2](./DESIGN_LANGUAGE.md#2-theme-architecture)
lists the themes and how they map onto `data-theme` and `data-palette`.

Storage: `appPrefs` (`src/lib/app/prefs.svelte.ts`) keeps `theme`
(`'light' | 'dark' | 'system'`), `darkTheme` and `lightTheme` in localStorage.

Application: `appPrefs.apply()` sets `data-theme` to the resolved `light` or
`dark`, sets `data-palette` for Abyss or Linen (Night and Day carry none), and
sets `data-density`. `app.html` does the same inline before first paint, and
`+layout.svelte` calls `appPrefs.apply()` and `appPrefs.watchSystemTheme()` on
mount. All colors come from CSS variables; components never hard-code hex.

### 2.2 Tokens and contrast

Semantic tokens, their values per theme and the contrast floors are in
[`DESIGN_LANGUAGE.md` §3](./DESIGN_LANGUAGE.md#3-color-language). Product rules
on top of them:

- Body text on its background meets WCAG AA (4.5:1 for normal text).
- Muted text (`text-fg-muted`) is the 4.5:1 floor too; nothing lighter carries text.
- Focus rings are at least 2px with 3:1 contrast against the adjacent background.
- Grid selection and connection tints must not drop cell text below AA. Use tinted backgrounds at low alpha and leave the text color alone.
- Syntax highlighting stays legible in both schemes (separate `--syntax-*` sets).

### 2.3 Surfaces and elevation

See [`DESIGN_LANGUAGE.md` §7](./DESIGN_LANGUAGE.md#7-elevation). Prefer 1px
borders and restrained shadows; avoid heavy skeuomorphism.

### 2.4 Appearance settings

- Settings (`SettingsModal`) opens from the home sidebar footer, the workspace session rail footer, or ⌘/Ctrl+,. There is no theme control in the title bar.
- Appearance has the mode (Light, Dark, System), a card per theme for each scheme the mode can show, and UI scale (100%, 110%, 125%, 150%; ⌘/Ctrl + and − work anywhere, ⌘/Ctrl 0 resets).
- Workspace settings hold density, "Open on row click" (off by default: a row click selects and the row inspector opens on demand), the default query timeout, "Open tables on single click" (on by default on macOS, off elsewhere) and "Review before saving".
- Home always opens on New connection; the user picks a saved connection from the sidebar.
- Switching themes must not remount the workspace (keep tabs, scroll and selection). CodeMirror reconfigures from `appPrefs.resolvedTheme`.
- A connection's hue is the same in every theme; only the tint mix changes (§3).
- The app accent (primary actions) and `info` (running, info) are different hues.

## 3. Connection colors (identity system)

Users run many databases at once. Color is how they tell prod Postgres from
local Mongo at a glance.

### 3.1 Rules

1. Every connection has a `colorId` from the preset palette, chosen in the connection form when creating or editing it. There is no custom hex; an unknown id falls back to Slate.
2. New connections start on Teal (`emptyDraft` in `src/lib/engines/registry.ts`).
3. The color is the user's choice and is not tied to the engine type; the engine has its own mark.
4. The user may change the color later, and open chrome should follow.
5. Environment is a separate field (Local, Staging, Production). Production adds the amber PROD badge everywhere, independent of the color.

### 3.2 Preset palette

Twelve presets. Names, ids and tint rules are in
[`DESIGN_LANGUAGE.md` §3.5](./DESIGN_LANGUAGE.md#35-connection-colors-identity-only);
the hex values are `CONNECTION_COLORS` in `src/lib/features/connections/model.ts`.

### 3.3 How color is applied

Never flood the UI with the connection hue. It appears as small accents:

| Element | Treatment |
| ------- | --------- |
| Session rail | A `conn-tile` with the connection's initial. The active one adds `conn-ring` and a 3px edge stripe. Right-click for Show info, Refresh catalog, New query, Server metrics (where supported), Copy connection URL and Disconnect. The dog at the top of the rail pricks its ears while a production connection is active. |
| Workspace tab | A 2px top stripe (`bg-conn`) on the active tab |
| Side pane footer | `conn-tint` fill, a 3px `bg-conn` stripe and the connection name |
| Workspace shell | `--connection-color` on the workspace root; `data-env` set to the environment |
| Home list, connection detail, connection pickers | `ConnectionTile`: the engine mark in the connection color |
| Quick Open | A color dot on each connection's group; `ConnectionTile` on connection rows |

The `conn-*` utilities in `src/app.css` (`conn-tile`, `conn-tint`, `conn-ring`,
`bg-conn`) all read `--connection-color`. `WorkspaceShell` sets it on the
workspace root for the active connection, so nested tabs inherit the identity
without passing styles down as props.

### 3.4 Color picker

The connection form has a "Connection color" field (`ColorSwatchGroup`): a
radio group of round swatches, one per preset.

- The selected swatch shows a check and a 2px ring in its own color, separated from the swatch by a 2px gap.
- Arrow keys move between swatches (native radio behavior).
- Each swatch's accessible name and tooltip is the color name.

### 3.5 Disambiguation when colors collide

Two connections may share a color. The name and engine mark still tell them
apart, and Mystique never recolors a connection without the user.

### 3.6 Engine marks vs connection color

| Signal | Encodes |
| ------ | ------- |
| Engine mark (a short mono mark such as Pg, My, Mo) | Technology |
| Connection color | Environment or user meaning (prod, staging, personal) |
| Name | Human label |

Never rely on color alone for engine type.

## 4. Typography

Families, the size scale and weights are in
[`DESIGN_LANGUAGE.md` §4](./DESIGN_LANGUAGE.md#4-typography-language).

- Tab and tree labels are a single line with an ellipsis; the full name goes in the tooltip.
- Don't bold entire sidebars. Weight marks hierarchy only for active items and section headers.
- SQL keyword styling belongs to the editor theme, not global bold.

## 5. Layout and chrome

### 5.1 App shell

The window draws its own title bar (`TitleBar`, window decorations off). On
macOS the title bar is an overlay beside the native traffic lights; on Windows
and Linux it also carries the app menu and window buttons. Below it sits the
home page or the workspace.

| Region | Size | Behavior |
| ------ | ---- | -------- |
| Home connection list | 280px default, 200–420px | Resizable; width persists |
| Session rail (workspace) | 48px | One tile per open connection; ⌘/Ctrl+B toggles it |
| Side pane (workspace) | 240px default, 180–480px | Explorer, saved queries or history, with the connection footer; resizable; width persists |
| Workspace tab bar | — | Scrolls horizontally on overflow; no wrap |
| Main pane | flex | Query tabs: editor above results. Table tabs: the grid |
| Agent chat pane | 320px default, 280–720px | Query tabs only; starts closed each session; width persists |
| Status bar | 34px (`h-statusbar`) | Row range · pager · actions (`StatusBar`) |

Minimum window: 1024×640. Default: 1440×900.

### 5.2 Split panes

- Query tabs split vertically: editor on top, results below. The editor starts at 42% and can range from 18% to 82%.
- Double-clicking the sash resets the default ratio.
- The ratio is not persisted.

### 5.3 Tabs

The session rail switches connections:

- Each open connection shows as a tile (§3.3). Drag to reorder.
- The rail's `+` opens the Open connection dialog (saved profiles not already in this workspace).
- The dog at the top of the rail goes back to the connection list, and asks first when leaving would lose work.

Workspace tabs:

- Show the object or query name.
- An unsaved tab shows an amber dot in place of the close button; hovering reveals close.
- The active tab carries the connection color as a top stripe.
- Drag to reorder.
- On a read-only connection, a "Read-only" lock sits at the end of the tab bar and offers a timed write unlock.

### 5.4 Empty states

Use the `EmptyState` primitive (title, optional description, actions) and let
the parent center it.

- Loading home: "Loading connections…"
- Home always opens on New connection. The sidebar lists saved connections; none is preselected.
- Connection open, no tab: `WorkspaceEmpty` shows the connection's color dot, name and engine, "No tab open", and a list of ways to start.
- Catalog and table errors: show the error and what to try next (retry, pick another table).
- Empty query results: a calm message, not error styling.

## 6. Density

| Mode | Grid row |
| ---- | -------- |
| Compact (default) | 28px (`1.75rem`) |
| Comfortable | 32px (`2rem`) |

The user sets it in Settings › Workspace; it applies as
`data-density="compact" | "comfortable"` on `<html>`. Grids read the height
from `appPrefs.gridRowHeightPx` for virtualization. `tokens.css` also switches
`--row-height` (40px / 46px) and `--sidebar-width` (17.5rem / 19rem) per
density, but no component reads them yet.

## 7. Component guidelines

Variants, sizes and radii for each primitive are in
[`DESIGN_LANGUAGE.md` §8 and §10](./DESIGN_LANGUAGE.md#10-component-recipes-use-primitives).

### 7.1 Buttons

| Variant | Use |
| ------- | --- |
| Primary | One main action per view (Run query, Connect, Import) |
| Secondary | Cancel, alternatives |
| Ghost | Toolbar icons, tertiary actions |
| Danger | Drop, delete connection, destructive apply |

Primary uses the app accent, never the connection color; the connection color
is identity, not a call to action.

### 7.2 Inputs

- Field height (`h-field`, 36px) is a step taller than the default button.
- Focus: the `focus-field` treatment.
- Invalid: `Input invalid` plus helper text below.
- Labels sit above fields; a placeholder is never the only label.

### 7.3 Data grid

- Sticky header; alternate rows get a very subtle `bg-surface` stripe.
- Selected rows use `bg-selected`.
- Show nulls as muted italic `NULL` so they don't read as empty cells.
- Table data pages at a fixed 100 rows, with no page-size dropdown.
- The footer uses `StatusBar` + `Pager`: row range on the left, pager in the center, actions on the right.
- The table pager fetches the next page from the engine plugin (`OFFSET`). Query results fetch every row and page client-side, 5,000 rows per page.
- Dirty cells get a warning wash and ring, with save and reset in the footer.
- The focused cell gets an accent inset ring. While editing, the input fills the cell.

### 7.4 Object tree

- Nested levels indent behind a hairline guide.
- Icons for schema, table, view, collection and index.
- The search filter stays at the top of the tree.
- The database picker lists every connectable database on that server (Postgres, MySQL). Switching reconnects the SQL session to the chosen database. SQLite stays a single file (`main`).
- Right-click: Open, View structure, View ERD (View model where ERD is unsupported), Export data, Import data, Rename, Duplicate, View CREATE, Truncate, Drop and Copy entity name, depending on the object and engine.
- The active object matches the open tab when possible.

### 7.5 Editors (SQL, JSON, Mongo)

- Full-area code editor (CodeMirror 6); highlight colors come from `--syntax-*` tokens only.
- Gutter line numbers; subtle active-line highlight.
- Run: the primary toolbar button, or ⌘/Ctrl+Enter.
- While a query runs, block double submits and show "Running…" with a spinner; Escape cancels.
- Errors appear in the results pane or as inline markers, never only as a toast.

### 7.6 Dialogs and drawers

- Routine browsing stays in panels, tabs or inline UI.
- Dialogs (`Modal`) hold settings, import and export, the cell value editor, connection pickers, confirmations and blocking errors.
- Side drawers (`SideDrawer`) hold the grid's pending-SQL panel and the ERD's DBML snapshot.
- Escape and the backdrop close a dismissible dialog. Closing a tab with unsaved work asks first.

### 7.7 Toasts and status

- Toasts sit bottom-right. They dismiss after 3.6s, or 8s when they carry an action button. Errors stay until dismissed.
- Short notes that need no popup go to the status footer (`showStatus`) for 4s.
- Never rely on a toast alone for failed queries; show the error in the results pane.

### 7.8 Icons

- Stroke icons from the app's own set (`src/assets/icons`, drawn by `Icon`): 14px by default, 16px in icon buttons.
- Keep one style; don't mix filled and outline icons.
- Engine marks are short text marks, not logos (§3.6).

## 8. Interaction and UX patterns

### 8.1 Keyboard

The full keymap is `src/lib/app/commands.ts`, and the in-app Keyboard
shortcuts dialog (the help button in the session rail) lists it. The core set:

| Shortcut | Action |
| -------- | ------ |
| ⌘/Ctrl+Enter | Run statement at cursor |
| ⌘/Ctrl+Shift+Enter | Run all statements |
| Escape | Cancel the running query; close popovers and dialogs; cancel a cell edit |
| ⌘/Ctrl+T | New query tab |
| ⌘/Ctrl+W | Close the dialog, or the tab if no dialog is open |
| ⌘/Ctrl+Shift+T | Reopen closed tab |
| ⌘/Ctrl+L | Focus the object filter (outside the editor) |
| ⌘/Ctrl+1…9 | Focus workspace tab 1–9 |
| ⌘/Ctrl+Shift+[ / ] | Previous / next connection |
| ⌘/Ctrl+B | Toggle the session rail |
| ⌘/Ctrl+K | Quick Open |
| ⌘/Ctrl+F | Find in query |
| ⌘/Ctrl+, | Settings |
| Enter or F2 | Edit the selected grid cell |
| Shift+Enter | Open the cell in the value editor (Text, JSON, HTML) |
| Delete | Set the cell to NULL |
| / | Filter connections (home) |

Show shortcuts in tooltips where a control has one.

### 8.2 Quick Open

⌘/Ctrl+K opens Quick Open, which jumps to connections, tables and other
catalog objects, saved queries, history and commands. Results are grouped, and
each connection's group shows its color dot.

### 8.3 Loading and progress

- The object tree shows an inline "Loading…" hint while it loads, not a full-page spinner.
- Queries show progress in the toolbar and can be cancelled.
- Large exports and imports show determinate progress (bytes or rows).

### 8.4 Destructive flows

1. Name the object in the label ("Delete connection `prod-mongo`").
2. Style the confirm button as danger.
3. Drop and truncate from the explorer ask once. On local and staging connections that is a confirm dialog; on production the user types the object name to confirm (`WriteGuardModal`).

### 8.5 Write safety

- Grid edits batch up and save together. "Review before saving" decides when the save shows its SQL first: never, production only (the default) or always. Production always asks once per session.
- The cell value editor validates JSON before saving.
- Read-only connections show an RO badge, and the tab-bar lock offers a timed write unlock (§5.3).

### 8.6 Engine adaptation

The chrome stays the same; the content swaps:

| | Relational | Document |
| - | ---------- | -------- |
| Tree | schemas, then tables | databases, then collections |
| Default open | Data grid | Document list / JSON |
| Editor | SQL | find / aggregation / JSON |

Switching engines swaps content instantly with no full-app animation, and the
sidebar keeps its structure.

## 9. Motion

Durations, curves and helpers are in
[`DESIGN_LANGUAGE.md` §9](./DESIGN_LANGUAGE.md#9-motion).

- With `prefers-reduced-motion: reduce`, disable non-essential transitions.
- No continuous ambient animation in the shell.

## 10. Accessibility

1. Full keyboard navigation for tree, tabs and grid.
2. Focus is always visible; never `outline: none` without a replacement.
3. `aria-selected` on tabs; `aria-current` where appropriate (the active session tile uses it).
4. Query errors render in a `role="alert"` region.
5. Connection color is never the only status signal; pair it with an icon or text.
6. Hit targets follow [`DESIGN_LANGUAGE.md` §14](./DESIGN_LANGUAGE.md#14-accessibility) (at least 28px).
7. Selection and borders stay visible in every theme.

## 11. Content and copy

| Do | Don't |
| -- | ----- |
| "Run query" | "Execute operationalization" |
| "Connection failed: timeout" + hint | Generic "Error" |
| "NULL" for SQL nulls | Blank cells without meaning |
| "Unsaved changes" | Silent tab close |
| Engine-specific terms when connected (collection vs table) | Wrong noun for the engine |

Language: American English by default; keep strings centralizable for i18n later.

## 12. Implementation contract (Svelte + CSS)

### 12.1 Root attributes

```html
<html
  data-theme="dark"
  data-density="compact"
  data-ui-scale="1"
>
```

`data-palette="abyss"` or `"linen"` is added when one of those themes is active.

### 12.2 Token file

`src/lib/styles/tokens.css` defines:

- Semantic values per scheme (`:root, [data-theme='dark']` for Night, `[data-theme='light']` for Day)
- Alternate themes under `[data-palette]`
- Density variables under `[data-density]`

`src/app.css` maps them to Tailwind utilities.

### 12.3 Connection context

```svelte
<div
  class="flex h-full w-full overflow-hidden bg-app"
  style={activeSession
    ? `--connection-color: ${colorHex(activeSession.profile.colorId)}`
    : undefined}
  data-env={activeSession?.profile.environment ?? undefined}
>
  ...
</div>
```

(`WorkspaceShell.svelte`.)

### 12.4 Appearance prefs

```ts
// src/lib/app/prefs.svelte.ts, types in prefs-types.ts and themes.ts
type ThemePref = 'light' | 'dark' | 'system'
type DarkTheme = 'night' | 'abyss'
type LightTheme = 'day' | 'linen'
type DensityPref = 'compact' | 'comfortable'

appPrefs.apply() // +layout.svelte on mount; app.html repeats it inline before first paint
// <html data-theme> is always the resolved light | dark
// appPrefs.watchSystemTheme() follows matchMedia while theme === 'system'
```

### 12.5 Component rules

- No raw hex in `.svelte` files; the connection palette lives in `model.ts`.
- Prefer CSS variables for hover and active states.
- Shared primitives live in `src/lib/core/ui/` (`#core/ui`: `Button`, `Input`, `StatusBar`, `Pager` and the rest).
- Feature UI lives in `src/lib/features/<feature>/ui/`: home in `connections`, settings in `settings`, the workspace under `workspace/*` (shell, explorer, query, table, agent and others).

### 12.6 Checklist before merging UI

- [ ] Checked in Night and Day
- [ ] Connection color shows where §3.3 lists it
- [ ] Focus states visible
- [ ] Compact density usable
- [ ] No horizontal overflow at 1024px width
- [ ] Reduced motion respected
- [ ] Destructive actions confirmed
- [ ] Strings use engine-correct terminology

## 13. Visual reference summary

| Decision | Choice |
| -------- | ------ |
| Default mode | Dark (Light and System available) |
| Themes | Night, Abyss (dark); Day, Linen (light) |
| Accent, status colors, radii, fonts, motion | [`DESIGN_LANGUAGE.md`](./DESIGN_LANGUAGE.md) §3, §4, §6, §9 |
| Connection identity | 12 presets; tile, stripe, dot or tint; `--connection-color` on the workspace root |
| Atmosphere | Plain `bg-app`; no grain and no connection-tinted wash |
| Default density | Compact |
| Settings | `SettingsModal` on home and in the workspace |
| Brand | The dog: `static/brand/mystique-mark.svg`, and `Mascot` in the app |

## 14. Settled decisions

1. Fonts: Geist (UI) and Geist Mono (data), bundled with `@fontsource-variable/geist` and `@fontsource-variable/geist-mono`.
2. Title bar: the custom `TitleBar` with window decorations off; macOS keeps the native traffic lights through an overlay title bar.
3. Connection color: stripe, tile, swatch or soft tint only. Never flood the tab bar.
4. Command palette: shipped as Quick Open (⌘/Ctrl+K).
5. High-contrast theme: deferred; the four themes plus density cover the current need.
6. Page size: fixed at 100 for table data, with no dropdown.
7. Appearance store: `appPrefs` in `src/lib/app/prefs.svelte.ts` (reactive, localStorage).

## 15. Related docs

- Code tokens: [`DESIGN_LANGUAGE.md`](./DESIGN_LANGUAGE.md)
- Query-tab chat (v1 shipped; UI in `src/lib/features/workspace/agent`): [`QUERY_TAB_CHAT_AGENT.md`](./QUERY_TAB_CHAT_AGENT.md)

Treat this document as the source of truth for look and interaction, and update
it when deliberate design changes ship.
