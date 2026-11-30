<script lang="ts">
	import type { DatabaseMeta, ObjectKindSpec, TableMeta } from '#core/contracts'
	import { EmptyHint, Icon } from '#core/ui'
	import { cn } from '#core/util'
	import {
		CatalogIcon,
		iconToneForName,
		writeTableDrag,
	} from '#features/workspace/catalog'
	import { appPrefs } from '#lib/app'
	import { SvelteSet } from 'svelte/reactivity'
	interface Props {
		objectLabel: string
		groupLabel: string
		isTree: boolean
		selectedDatabase: string
		currentDb: DatabaseMeta | null
		totalCount: number
		query: string
		activeTableId: string | null
		groups: { key: string; items: TableMeta[] }[]
		flatItems: TableMeta[]
		isExpanded: (key: string) => boolean
		/** Plugin spec for a catalog kind (heading, primary or grouped). */
		kindOf: (kind: string) => ObjectKindSpec
		busy?: boolean
		onToggleGroup: (key: string) => void
		onopen: (table: TableMeta) => void
		onmenu: (table: TableMeta, e: MouseEvent) => void
	}

	let {
		objectLabel,
		groupLabel,
		isTree,
		selectedDatabase,
		currentDb,
		totalCount,
		query,
		activeTableId,
		groups,
		flatItems,
		isExpanded,
		kindOf,
		busy = false,
		onToggleGroup,
		onopen,
		onmenu,
	}: Props = $props()

	function wellClass(kind: TableMeta['kind'], active: boolean): string {
		if (active) return 'bg-accent-soft'
		if (kind === 'view') return 'bg-info/15'
		if (kind === 'table' || kind === 'collection') return 'bg-accent-soft'
		return 'bg-field'
	}

	type KindSection = { spec: ObjectKindSpec; items: TableMeta[] }

	/**
	 * Tables, views and collections stay in the list; every other kind
	 * (functions, sequences, types…) goes under its own collapsed heading.
	 * `items` is already in the plugin's kind order.
	 */
	function splitByKind(items: TableMeta[]): {
		primary: TableMeta[]
		sections: KindSection[]
	} {
		const primary: TableMeta[] = []
		const sections: KindSection[] = []
		for (const t of items) {
			const spec = kindOf(t.kind)
			if (spec.primary) {
				primary.push(t)
				continue
			}
			const last = sections.at(-1)
			if (last && last.spec.id === spec.id) last.items.push(t)
			else sections.push({ spec, items: [t] })
		}
		return { primary, sections }
	}

	/** Open kind sections, keyed `group::kind`. Closed by default. */
	const openSections = new SvelteSet<string>()

	function sectionOpen(key: string): boolean {
		return query.trim().length > 0 || openSections.has(key)
	}

	function toggleSection(key: string) {
		if (!openSections.delete(key)) openSections.add(key)
	}

	function matchParts(
		text: string,
		q: string,
	): { text: string; hit: boolean }[] {
		const needle = q.trim()
		if (!needle) return [{ text, hit: false }]
		const i = text.toLowerCase().indexOf(needle.toLowerCase())
		if (i < 0) return [{ text, hit: false }]
		return [
			{ text: text.slice(0, i), hit: false },
			{ text: text.slice(i, i + needle.length), hit: true },
			{ text: text.slice(i + needle.length), hit: false },
		].filter((part) => part.text.length > 0)
	}

	function openFromClick(e: MouseEvent, table: TableMeta) {
		if (e.detail > 1) return
		// Keyboard activation reports detail 0; always open so Enter/Space work
		// when the mouse gesture is double-click.
		if (appPrefs.openTableOnSingleClick || e.detail === 0) onopen(table)
	}

	function openFromDblClick(table: TableMeta) {
		if (!appPrefs.openTableOnSingleClick) onopen(table)
	}

	function objectTitle(table: TableMeta): string {
		const name = table.schema ? `${table.schema}.${table.name}` : table.name
		const hint = appPrefs.openTableOnSingleClick
			? 'Click to open'
			: 'Double-click to open'
		return `${name} · ${hint}`
	}

	/*
	 * ARIA tree: each treeitem is the focusable element, one Tab stop (roving
	 * tabindex). Collapsed children are not rendered, so every rendered
	 * treeitem is visible and document order is visual order.
	 */
	let tree = $state<HTMLElement | null>(null)
	const ITEM = '[role="treeitem"]'

	function items(): HTMLElement[] {
		return tree ? [...tree.querySelectorAll<HTMLElement>(ITEM)] : []
	}

	function focusItem(el: HTMLElement | null | undefined) {
		if (!el) return
		for (const other of items()) other.tabIndex = other === el ? 0 : -1
		el.focus()
	}

	/** Keep exactly one Tab stop after items mount or unmount. */
	let stopQueued = false
	function ensureStop() {
		if (stopQueued) return
		stopQueued = true
		queueMicrotask(() => {
			stopQueued = false
			if (!tree || tree.querySelector(`${ITEM}[tabindex="0"]`)) return
			const pick =
				tree.querySelector<HTMLElement>(`${ITEM}[aria-current="true"]`) ??
				tree.querySelector<HTMLElement>(ITEM)
			if (pick) pick.tabIndex = 0
		})
	}

	function treeItem(el: HTMLElement) {
		ensureStop()
		return () => {
			if (el.tabIndex === 0) ensureStop()
		}
	}

	/** Leaves are their own row; groups click the header row above their children. */
	function activate(item: HTMLElement) {
		const row = item.hasAttribute('aria-expanded') ? item.firstElementChild : item
		if (row instanceof HTMLElement) row.click()
	}

	let typed = ''
	let typedAt = 0

	function onTreeKeydown(e: KeyboardEvent) {
		const item = (e.target as HTMLElement).closest<HTMLElement>(ITEM)
		if (!item || e.metaKey || e.ctrlKey || e.altKey) return
		const list = items()
		const i = list.indexOf(item)
		const expanded = item.getAttribute('aria-expanded')
		switch (e.key) {
			case 'ArrowDown':
				focusItem(list[i + 1])
				break
			case 'ArrowUp':
				focusItem(list[i - 1])
				break
			case 'Home':
				focusItem(list[0])
				break
			case 'End':
				focusItem(list.at(-1))
				break
			case 'ArrowRight':
				if (expanded === 'false') activate(item)
				else if (expanded === 'true') focusItem(item.querySelector<HTMLElement>(ITEM))
				break
			case 'ArrowLeft':
				if (expanded === 'true') activate(item)
				else focusItem(item.parentElement?.closest<HTMLElement>(ITEM))
				break
			case 'Enter':
				activate(item)
				break
			case ' ':
				break // activates on keyup, like a native button
			default: {
				if (e.key.length !== 1 || e.key === ' ') return
				// Typeahead: focus the next item whose label starts with the typed text.
				typed = (e.timeStamp - typedAt < 500 ? typed : '') + e.key.toLowerCase()
				typedAt = e.timeStamp
				const start = typed.length === 1 ? i + 1 : i
				const order = [...list.slice(start), ...list.slice(0, start)]
				const hit = order.find((el) =>
					(el.querySelector('[data-name]')?.textContent ?? '')
						.trim()
						.toLowerCase()
						.startsWith(typed),
				)
				if (!hit) return
				focusItem(hit)
			}
		}
		e.preventDefault()
	}

	function onTreeKeyup(e: KeyboardEvent) {
		if (e.key !== ' ') return
		const item = (e.target as HTMLElement).closest<HTMLElement>(ITEM)
		if (item) activate(item)
	}

	function onTreeFocusin(e: FocusEvent) {
		const item = (e.target as HTMLElement).closest<HTMLElement>(ITEM)
		if (item && item.tabIndex !== 0) focusItem(item)
	}

	/** Rough height for an off-screen schema before it first renders. */
	function sectionEstimate(group: { items: TableMeta[] }, open: boolean): string {
		const rows = 1 + (open ? Math.max(1, group.items.length) : 0)
		return `auto none auto ${rows * 28}px`
	}
</script>

{#snippet highlighted(text: string)}
	{#each matchParts(text, query) as part, i (i)}
		{#if part.hit}
			<mark class="rounded-sm bg-accent-soft p-0 text-fg">{part.text}</mark>
		{:else}
			{part.text}
		{/if}
	{/each}
{/snippet}

{#snippet objectRow(t: TableMeta)}
	{@const active = activeTableId === t.id}
	<!-- Keys are handled once on the tree (Enter/Space/arrows), not per item. -->
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<li
		role="treeitem"
		tabindex="-1"
		aria-selected={active}
		aria-current={active ? 'true' : undefined}
		class={cn(
			'relative flex h-control-sm w-full cursor-default items-center gap-1.5 rounded-md px-1.5 text-left transition-colors duration-150',
			'focus-visible:outline-accent focus-visible:outline-2 focus-visible:outline-offset-1',
			active ? 'bg-accent-soft' : 'bg-transparent hover:bg-hover',
		)}
		aria-label="{t.name}, {t.kind}"
		title={objectTitle(t)}
		draggable="true"
		{@attach treeItem}
		ondragstart={(e) => {
			if (!e.dataTransfer) return
			writeTableDrag(e.dataTransfer, {
				database: t.database,
				schema: t.schema,
				name: t.name,
			})
		}}
		onclick={(e) => openFromClick(e, t)}
		ondblclick={() => openFromDblClick(t)}
		oncontextmenu={(e) => {
			e.preventDefault()
			e.stopPropagation()
			onmenu(t, e)
		}}
	>
		<span
			class={cn(
				'absolute inset-y-1 left-0 w-0.5 rounded-full transition-colors duration-150',
				active ? 'bg-accent' : 'bg-transparent',
			)}
			aria-hidden="true"
		></span>
		<span
			class={cn(
				'grid size-5 shrink-0 place-items-center rounded-sm transition-colors duration-150',
				wellClass(t.kind, active),
			)}
			aria-hidden="true"
		>
			<CatalogIcon
				name={t.kind}
				class="size-3"
				tone={iconToneForName(t.kind, active)}
			/>
		</span>
		<span
			data-name
			class={cn(
				'min-w-0 flex-1 truncate font-mono text-label',
				active ? 'font-medium text-fg' : 'text-fg',
			)}
		>
			{@render highlighted(t.name)}
		</span>
	</li>
{/snippet}

{#snippet objectList(items: TableMeta[], groupKey: string)}
	{@const split = splitByKind(items)}
	{#each split.primary as t (t.id)}
		{@render objectRow(t)}
	{/each}
	{#each split.sections as section (section.spec.id)}
		{@const key = `${groupKey}::${section.spec.id}`}
		{@const open = sectionOpen(key)}
		<li
			role="treeitem"
			tabindex="-1"
			aria-expanded={open}
			aria-selected="false"
			aria-label="{section.spec.plural}, {section.items.length}"
			class="outline-none [&:focus-visible>div]:outline-2 [&:focus-visible>div]:outline-offset-1 [&:focus-visible>div]:outline-accent"
			{@attach treeItem}
		>
			<!-- Mouse target for the treeitem; its keys are handled on the tree. -->
			<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
			<div
				class={cn(
					'flex h-control-sm w-full cursor-default items-center gap-1.5 rounded-md px-1.5 text-left transition-colors duration-150',
					'text-fg-muted hover:bg-hover hover:text-fg',
				)}
				onclick={() => toggleSection(key)}
			>
				<CatalogIcon
					name="chevron"
					class={cn(
						'size-3 transition-transform duration-150',
						open ? 'rotate-90' : 'rotate-0',
					)}
				/>
				<span data-name class="min-w-0 flex-1 truncate text-caption">
					{section.spec.plural}
				</span>
				<span
					class="shrink-0 rounded-sm bg-field px-1 font-mono text-micro text-fg-muted tabular-nums"
				>
					{section.items.length}
				</span>
			</div>
			{#if open}
				<ul
					class="m-0 ml-2.5 list-none border-l border-line py-0.5 pl-1.5"
					role="group"
				>
					{#each section.items as t (t.id)}
						{@render objectRow(t)}
					{/each}
				</ul>
			{/if}
		</li>
	{/each}
{/snippet}

<!-- Focus lives on the treeitems (one roving Tab stop), not the tree. -->
<!-- svelte-ignore a11y_interactive_supports_focus -->
<div
	class={cn(
		'flex-1 overflow-auto px-1.5 py-1 transition-opacity duration-150',
		busy && 'opacity-60',
	)}
	role="tree"
	aria-label="{objectLabel} in {selectedDatabase}"
	aria-busy={busy || undefined}
	bind:this={tree}
	onkeydown={onTreeKeydown}
	onkeyup={onTreeKeyup}
	onfocusin={onTreeFocusin}
>
	{#if !currentDb}
		<EmptyHint
			title="No database selected"
			description="Choose a database above to browse {objectLabel}."
		>
			{#snippet glyph()}<CatalogIcon name="database" class="size-4" />{/snippet}
		</EmptyHint>
	{:else if busy && totalCount === 0 && groups.length === 0 && !query.trim()}
		<EmptyHint title="Loading {objectLabel}…">
			{#snippet glyph()}<Icon name="refresh" class="animate-spin" />{/snippet}
		</EmptyHint>
	{:else if totalCount === 0 && groups.length === 0}
		{#if query.trim()}
			<EmptyHint
				icon="search"
				title="No matches"
				description={`Nothing matches "${query.trim()}".`}
			/>
		{:else}
			<EmptyHint
				icon="table"
				title="No {objectLabel}"
				description="{currentDb.name} has no {objectLabel} yet."
			/>
		{/if}
	{:else if isTree}
		<ul class="m-0 list-none p-0" role="none">
			{#each groups as group, gi (group.key)}
				{@const expanded = isExpanded(group.key)}
				<!-- Off-screen schemas skip layout and paint until scrolled near. -->
				<li
					role="treeitem"
					tabindex="-1"
					aria-expanded={expanded}
					aria-selected="false"
					aria-label="{groupLabel} {group.key}, {group.items.length}"
					class="mb-0.5 outline-none [&:focus-visible>div]:outline-2 [&:focus-visible>div]:-outline-offset-1 [&:focus-visible>div]:outline-accent"
					style:content-visibility={gi > 0 ? 'auto' : undefined}
					style:contain-intrinsic-size={gi > 0 ? sectionEstimate(group, expanded) : undefined}
					{@attach treeItem}
				>
					<!-- Mouse target for the treeitem; its keys are handled on the tree. -->
					<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
					<div
						class={cn(
							'sticky top-0 z-10 flex h-control-sm w-full cursor-default items-center gap-1.5 rounded-md bg-side/95 px-1.5 text-left transition-colors duration-150',
							'text-fg-secondary hover:bg-hover hover:text-fg',
						)}
						title="{groupLabel} {group.key}"
						onclick={() => onToggleGroup(group.key)}
					>
						<CatalogIcon
							name="chevron"
							class={cn(
								'size-3 text-fg-muted transition-transform duration-150',
								expanded ? 'rotate-90' : 'rotate-0',
							)}
						/>
						<CatalogIcon name="schema" class="size-3.5" />
						<span data-name class="min-w-0 flex-1 truncate font-mono text-label">
							{@render highlighted(group.key)}
						</span>
						<span
							class="shrink-0 rounded-sm bg-field px-1 font-mono text-micro text-fg-muted tabular-nums"
						>
							{group.items.length}
						</span>
					</div>

					{#if expanded}
						<ul
							class="m-0 ml-2.5 list-none border-l border-line py-0.5 pl-1.5"
							role="group"
						>
							{@render objectList(group.items, group.key)}
							{#if group.items.length === 0}
								<li role="none" class="px-1.5 py-1 text-caption text-fg-muted">
									No {objectLabel}
								</li>
							{/if}
						</ul>
					{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<ul class="m-0 flex list-none flex-col gap-px p-0" role="none">
			{@render objectList(flatItems, selectedDatabase)}
		</ul>
	{/if}
</div>
