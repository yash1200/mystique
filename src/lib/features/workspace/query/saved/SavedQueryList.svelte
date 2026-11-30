<script lang="ts">
	import { ContextMenu, Icon, IconButton, type ContextMenuItem } from '#core/ui'
	import { cn, formatRelativeTime } from '#core/util'
	import { CatalogIcon } from '#features/workspace/catalog'
	import type { SavedQueryListItem } from './saved-types'

	export type SavedQueryMenuAction =
		| 'open'
		| 'favorite'
		| 'duplicate'
		| 'rename'
		| 'delete'

	interface Props {
		items: SavedQueryListItem[]
		query: string
		selectedId: string | null
		onselect: (id: string) => void
		onaction: (action: SavedQueryMenuAction, id: string) => void
	}

	let { items, query, selectedId, onselect, onaction }: Props = $props()

	/** Right-click opens at the pointer; the row's More button anchors it. */
	let menu = $state<
		{ id: string; x?: number; y?: number; anchor?: HTMLElement } | null
	>(null)

	const menuItems = $derived.by((): ContextMenuItem[] => {
		const current = items.find((s) => s.id === menu?.id)
		return [
			{ id: 'open', label: 'Open' },
			{
				id: 'favorite',
				label: current?.favorite
					? 'Remove from favourites'
					: 'Add to favourites',
			},
			{ id: 'duplicate', label: 'Duplicate' },
			{ id: 'rename', label: 'Rename' },
			{ id: 'delete', label: 'Delete', danger: true, separatorBefore: true },
		]
	})

	function openMenu(e: MouseEvent, id: string) {
		e.preventDefault()
		e.stopPropagation()
		menu = { id, x: e.clientX, y: e.clientY }
	}

	function toggleMenu(e: MouseEvent, id: string) {
		if (menu?.id === id && menu.anchor) {
			menu = null
			return
		}
		const t = e.currentTarget
		if (t instanceof HTMLElement) menu = { id, anchor: t }
	}

	function onMenuPick(action: string) {
		const id = menu?.id
		menu = null
		if (!id) return
		if (action === 'open') {
			onselect(id)
			return
		}
		onaction(action as SavedQueryMenuAction, id)
	}
</script>

{#if items.length === 0}
	<p class="m-2 text-caption leading-relaxed text-fg-muted">
		{#if query.trim()}
			No matches for "{query.trim()}".
		{:else}
			No saved queries yet. Save a query from the editor.
		{/if}
	</p>
{:else}
	<ul role="list" class="m-0 list-none p-0">
	{#each items as item (item.id)}
		{@const active = selectedId === item.id}
		{@const menuOpen = menu?.id === item.id && menu.anchor != null}
		<li
			class={cn(
				'saved-row group flex items-start rounded-md',
				active ? 'bg-accent-soft text-accent-text' : 'text-fg hover:bg-hover',
			)}
		>
			<button
				type="button"
				class="flex min-w-0 flex-1 items-start gap-1.5 border-none bg-transparent px-2 py-1.5 text-left"
				onclick={() => onselect(item.id)}
				oncontextmenu={(e) => openMenu(e, item.id)}
			>
				<span
					class={cn(
						'mt-0.5 grid size-5 shrink-0 place-items-center rounded-sm',
						active ? 'bg-accent/15' : 'bg-field',
					)}
					aria-hidden="true"
				>
					<CatalogIcon name="query" class="size-3" tone="accent" />
				</span>
				<span class="min-w-0 flex-1">
					<span class="block truncate text-label font-medium">{item.name}</span>
					<span
						class={cn(
							'block text-caption',
							active ? 'text-accent-text/70' : 'text-fg-muted',
						)}
					>
						{formatRelativeTime(item.updatedAt)}
					</span>
				</span>
			</button>
			<button
				type="button"
				class={cn(
					'mt-1.5 mr-1 grid size-6 shrink-0 place-items-center rounded-sm border-none bg-transparent transition-colors',
					item.favorite
						? 'text-accent-text'
						: 'text-fg-muted opacity-0 hover:text-fg group-hover:opacity-100',
					'focus-visible:opacity-100',
				)}
				aria-label={item.favorite
					? 'Remove from favourites'
					: 'Add to favourites'}
				aria-pressed={item.favorite}
				onclick={() => onaction('favorite', item.id)}
			>
				<Icon name={item.favorite ? 'star-filled' : 'star'} class="size-3.5" />
			</button>
			<IconButton
				label="More actions"
				variant="quiet"
				size="sm"
				class={cn(
					'mt-1 mr-1 size-6',
					!active &&
						!menuOpen &&
						'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 focus-visible:opacity-100',
				)}
				aria-haspopup="menu"
				aria-expanded={menuOpen}
				onclick={(e) => toggleMenu(e, item.id)}
			>
				<Icon name="chevron-down" />
			</IconButton>
		</li>
	{/each}
	</ul>
{/if}

{#if menu}
	<ContextMenu
		x={menu.x}
		y={menu.y}
		anchor={menu.anchor}
		items={menuItems}
		ariaLabel="Saved query actions"
		onpick={onMenuPick}
		onclose={() => (menu = null)}
	/>
{/if}

<style>
	/* Long libraries: skip layout and paint for rows scrolled out of view. */
	.saved-row {
		content-visibility: auto;
		contain-intrinsic-size: auto 44px;
	}

	/* Paint containment clips anything outside the row, so draw focus rings inside. */
	.saved-row :global(:focus-visible) {
		outline-offset: -2px;
	}
</style>
