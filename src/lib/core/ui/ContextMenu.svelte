<script lang="ts">
	import { cn, popover } from '#core/util'
	import type { IconName } from '#icons'
	import { onMount } from 'svelte'
	import Icon from './Icon.svelte'

	export type ContextMenuItem = {
		id: string
		label: string
		/** Optional leading glyph. Same family as the rest of the app. */
		icon?: IconName
		/** Optional keyboard hint shown on the right (e.g. ⌘D). */
		shortcut?: string
		danger?: boolean
		disabled?: boolean
		separatorBefore?: boolean
		/** Non-interactive section title. */
		heading?: boolean
		/** Current choice in a one-of list. */
		checked?: boolean
	}

	interface Props {
		/** Ignored when `anchor` is set. */
		x?: number
		y?: number
		/** Place the menu against this element (a menu button) instead of (x, y). */
		anchor?: HTMLElement | null
		items: ContextMenuItem[]
		ariaLabel?: string
		/** Mono label above the items: what the menu acts on (`schema.table`). */
		title?: string
		/**
		 * `cursor` — (x, y) is the top-left (right-click); with `anchor`, below it, start-aligned.
		 * `above-end` — (x, y) is the bottom-right, so a status-bar
		 * trigger stays visible and cannot eat the opening click; with `anchor`, above it, end-aligned.
		 */
		placement?: 'cursor' | 'above-end'
		onpick: (id: string) => void
		/** The menu closed: light dismiss, Esc, Tab, or a pick. */
		onclose: () => void
	}

	let {
		x = 0,
		y = 0,
		anchor = null,
		items,
		ariaLabel = 'Actions',
		title,
		placement = 'cursor',
		onpick,
		onclose,
	}: Props = $props()

	const uid = $props.id()
	let root = $state<HTMLDivElement | null>(null)
	let left = $state(0)
	let top = $state(0)
	let mounted = $state(false)
	let closed = false
	let returnTo: HTMLElement | null = null
	let arm = () => {}

	const anchorName = `--menu-${uid}`
	const anchored = $derived(
		!!anchor && typeof CSS !== 'undefined' && CSS.supports('position-area: block-end'),
	)
	const area = $derived(
		placement === 'above-end' ? 'block-start span-inline-start' : 'block-end span-inline-end',
	)

	function finish() {
		if (closed) return
		closed = true
		onclose()
	}

	function isOpen(el: HTMLElement): boolean {
		try {
			return el.matches(':popover-open')
		} catch {
			return true
		}
	}

	function enabledItems(): HTMLButtonElement[] {
		return root ? [...root.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)')] : []
	}

	function show(el: HTMLDivElement) {
		if (typeof el.showPopover !== 'function' || isOpen(el)) return
		try {
			el.showPopover(anchor ? { source: anchor } : undefined)
		} catch {
			// Older engines throw on the options argument.
			el.showPopover()
		}
		enabledItems()[0]?.focus({ preventScroll: true })
	}

	/** The JS fallback: clamp (x, y) or the anchor's edge into the viewport. */
	function place(el: HTMLDivElement) {
		if (anchored) return
		const pad = 8
		const gap = 4
		const rect = anchor?.getBoundingClientRect()
		const px = rect ? (placement === 'above-end' ? rect.right : rect.left) : x
		const py = rect ? (placement === 'above-end' ? rect.top - gap : rect.bottom + gap) : y
		const box = el.getBoundingClientRect()
		const rawLeft = placement === 'above-end' ? px - box.width : px
		const rawTop = placement === 'above-end' ? py - box.height : py
		left = Math.max(pad, Math.min(rawLeft, window.innerWidth - box.width - pad))
		top = Math.max(pad, Math.min(rawTop, window.innerHeight - box.height - pad))
	}

	onMount(() => {
		const el = root
		if (!el) return
		returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null
		const named = anchored ? anchor : null
		const restoreAnchorName = named?.style.getPropertyValue('anchor-name') ?? ''
		named?.style.setProperty('anchor-name', anchorName)
		show(el)
		place(el)

		// macOS fires `contextmenu` on mousedown, so the release of that same press
		// lands outside the fresh popover and light-dismisses it. Hold the menu
		// open through a right-button release that has no press of its own.
		let armed = false
		let releasing = false
		const hold = () => {
			if (!closed) show(el)
		}
		const onPress = () => (armed = false)
		const onRelease = (e: PointerEvent) => {
			if (!armed || e.button !== 2) return
			armed = false
			releasing = true
			hold()
			setTimeout(() => {
				releasing = false
				hold()
			})
		}
		arm = () => (armed = true)
		arm()
		window.addEventListener('pointerdown', onPress, true)
		window.addEventListener('pointerup', onRelease, true)
		const onToggle = (e: Event) => {
			if ((e as ToggleEvent).newState === 'closed' && !releasing) finish()
		}
		el.addEventListener('toggle', onToggle)
		mounted = true

		return () => {
			window.removeEventListener('pointerdown', onPress, true)
			window.removeEventListener('pointerup', onRelease, true)
			el.removeEventListener('toggle', onToggle)
			named?.style.setProperty('anchor-name', restoreAnchorName)
		}
	})

	// A caller that keeps the menu mounted and moves (x, y) is reopening it at a
	// new right-click: the press that did it may also have light-dismissed it.
	$effect(() => {
		void x
		void y
		if (!mounted || !root || anchor) return
		const el = root
		closed = false
		show(el)
		place(el)
		arm()
	})

	function pick(id: string, disabled?: boolean) {
		if (disabled) return
		// Focus goes back first, so a dialog opened by the pick returns there too.
		returnTo?.focus({ preventScroll: true })
		onpick(id)
		finish()
	}

	function onKeydown(e: KeyboardEvent) {
		const list = enabledItems()
		if (list.length === 0) return
		const at = list.indexOf(document.activeElement as HTMLButtonElement)
		let next = -1
		if (e.key === 'ArrowDown') next = (at + 1) % list.length
		else if (e.key === 'ArrowUp') next = (at <= 0 ? list.length : at) - 1
		else if (e.key === 'Home') next = 0
		else if (e.key === 'End') next = list.length - 1
		else if (e.key === 'Tab') {
			root?.hidePopover()
			return
		} else if (e.key.length === 1 && e.key !== ' ' && !e.metaKey && !e.ctrlKey && !e.altKey) {
			// Typeahead: the next item after focus whose label starts with the key.
			const key = e.key.toLowerCase()
			for (let n = 1; n <= list.length; n++) {
				const i = (at + n) % list.length
				if (list[i]?.textContent?.trim().toLowerCase().startsWith(key)) {
					next = i
					break
				}
			}
		}
		if (next < 0) return
		e.preventDefault()
		list[next]?.focus()
	}
</script>

<div
	bind:this={root}
	popover="auto"
	class={cn(
		'fixed min-w-56 overflow-visible rounded-[11px] border border-line bg-raised p-[5px] text-fg shadow-md',
		!anchored && 'inset-auto m-0',
	)}
	style={anchored
		? `position-anchor:${anchorName};position-area:${area};position-try-fallbacks:flip-block,flip-inline;margin:4px 0`
		: `left:${left}px;top:${top}px`}
	transition:popover|global={{
		origin: placement === 'above-end' ? 'bottom right' : 'top left',
	}}
	role="menu"
	tabindex="-1"
	aria-label={ariaLabel}
	onpointerdown={(e) => e.stopPropagation()}
	oncontextmenu={(e) => e.preventDefault()}
	onkeydown={onKeydown}
>
	{#if title}
		<p class="m-0 truncate px-[9px] pt-1.5 pb-[5px] font-mono text-[0.71875rem] text-fg-muted">
			{title}
		</p>
	{/if}
	{#each items as item (item.id)}
		{#if item.separatorBefore}
			<div class="mx-1 my-[5px] h-px bg-line" role="separator"></div>
		{/if}
		{#if item.heading}
			<p
				class="m-0 px-2.5 pt-1.5 pb-1 label-caps"
			>
				{item.label}
			</p>
		{:else}
			<button
				type="button"
				role={item.checked == null ? 'menuitem' : 'menuitemradio'}
				aria-checked={item.checked}
				tabindex="-1"
				disabled={item.disabled}
				class={cn(
					'group/mi flex h-[1.875rem] w-full cursor-pointer items-center gap-2.5 rounded-[7px] border-none bg-transparent px-[9px] text-left text-body whitespace-nowrap outline-none',
					item.danger
						? 'text-danger hover:bg-danger-soft focus-visible:bg-danger-soft'
						: 'text-fg hover:bg-hover focus-visible:bg-hover',
					item.disabled && 'cursor-not-allowed opacity-45 hover:bg-transparent',
				)}
				onclick={() => pick(item.id, item.disabled)}
			>
				{#if item.icon}
					<span class={cn('flex [&_svg]:size-3.5', item.danger ? 'text-danger' : 'text-fg-muted')}>
						<Icon name={item.icon} />
					</span>
				{/if}
				<span class="min-w-0 flex-1">{item.label}</span>
				{#if item.checked}
					<span class="flex text-accent-text [&_svg]:size-3.5" aria-hidden="true"><Icon name="check" /></span>
				{:else if item.shortcut}
					<span
						class="shrink-0 font-mono text-micro text-fg-muted tabular-nums"
						aria-hidden="true"
					>
						{item.shortcut}
					</span>
				{/if}
			</button>
		{/if}
	{/each}
</div>
