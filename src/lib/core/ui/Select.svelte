<script lang="ts">
	/**
	 * Custom select — same look on every OS (no native <select> menu).
	 * The menu is a popover in the top layer, so overflow parents and dialogs
	 * cannot clip it. CSS anchor positioning places it; a JS measure is the
	 * fallback where that is missing.
	 */
	import { cn, popover } from '#core/util'
	import { untrack, type Snippet } from 'svelte'
	import type { IconName } from '#icons'
	import Icon from './Icon.svelte'

	export type SelectOption = {
		value: string
		label: string
		disabled?: boolean
		/** Leading glyph in the menu row. */
		icon?: IconName
		/** A divider after this row (e.g. under "New chat"). */
		separatorAfter?: boolean
	}

	interface Props {
		value?: string
		options?: SelectOption[]
		placeholder?: string
		disabled?: boolean
		inputSize?: 'sm' | 'md'
		/** `field` is a full-width control. `quiet` is a compact chip. */
		variant?: 'field' | 'quiet'
		/** Closed-state label. Menu options still use `options[].label`. */
		triggerLabel?: string
		ariaLabel?: string
		/** Small label at the top of the open menu ("Databases on Prod DB"). */
		menuLabel?: string
		/** Option labels are data (names, ids): set them in mono. */
		mono?: boolean
		/** Import mapping: accent when a value is picked, muted when skipped. */
		tint?: 'accent' | 'muted'
		/** The open menu spans this element (a panel header) instead of the trigger. */
		menuAnchor?: HTMLElement | null
		class?: string
		id?: string
		/** Fires after the bound value changes. */
		onchange?: (value: string) => void
		leading?: Snippet
	}

	let {
		value = $bindable(''),
		options = [],
		placeholder = 'Select…',
		disabled = false,
		inputSize = 'md',
		variant = 'field',
		triggerLabel,
		ariaLabel,
		menuLabel,
		mono = false,
		tint,
		menuAnchor = null,
		class: className = '',
		id,
		onchange,
		leading,
	}: Props = $props()

	let open = $state(false)
	let openUp = $state(false)
	let triggerEl = $state<HTMLButtonElement | null>(null)
	let listEl = $state<HTMLUListElement | null>(null)
	let highlighted = $state(-1)
	let menuStyle = $state('')

	const uid = $props.id()
	const base = $derived(id ?? uid)
	const listId = $derived(`${base}-listbox`)
	const triggerName = `--select-${uid}`
	const spanName = `--select-span-${uid}`
	const anchorable = typeof CSS !== 'undefined' && CSS.supports('position-area: block-end')
	const anchoredStyle = $derived(
		menuAnchor
			? // Span the anchor, inset so the border sits inside it; sit under the trigger.
				[
					`position-anchor:${triggerName}`,
					'inset:auto',
					'top:anchor(bottom)',
					`left:calc(anchor(${spanName} left) + 6px)`,
					`width:calc(anchor-size(${spanName} width) - 12px)`,
					'margin:4px 0',
					'max-height:240px',
					'position-try-fallbacks:flip-block',
				].join(';')
			: [
					`position-anchor:${triggerName}`,
					'position-area:block-end span-inline-end',
					'position-try-fallbacks:flip-block,flip-inline',
					'position-try-order:most-height',
					'margin:4px 0',
					variant === 'quiet' ? 'width:max(anchor-size(width),224px)' : 'width:anchor-size(width)',
					'max-height:min(240px,calc(100% - 8px))',
				].join(';'),
	)
	const selected = $derived(
		options.find((o) => String(o.value) === String(value)),
	)
	const displayLabel = $derived(
		triggerLabel ?? selected?.label ?? (value ? String(value) : placeholder),
	)
	const showingPlaceholder = $derived(!selected && !value)

	function firstEnabledIndex(): number {
		return options.findIndex((o) => !o.disabled)
	}

	function lastEnabledIndex(): number {
		for (let i = options.length - 1; i >= 0; i--) {
			if (!options[i]?.disabled) return i
		}
		return -1
	}

	function updateMenuPosition() {
		if (!triggerEl) return
		const rect = triggerEl.getBoundingClientRect()
		const maxH = 240
		const gap = 4
		const spaceBelow = window.innerHeight - rect.bottom - 8
		const spaceAbove = rect.top - 8
		openUp = spaceBelow < 140 && spaceAbove > spaceBelow
		const height = Math.min(
			maxH,
			Math.max(80, openUp ? spaceAbove : spaceBelow),
		)

		// An anchor gives the menu its span, inset so the border sits inside it.
		const span = menuAnchor?.getBoundingClientRect()
		const inset = 6
		const width = Math.round(
			span
				? span.width - inset * 2
				: Math.max(rect.width, variant === 'quiet' ? 224 : 0),
		)
		const left = Math.round(
			span
				? span.left + inset
				: Math.min(rect.left, Math.max(8, window.innerWidth - width - 8)),
		)
		if (openUp) {
			menuStyle = [
				'position:fixed',
				'inset:auto',
				'margin:0',
				`left:${left}px`,
				`width:${width}px`,
				`bottom:${Math.round(window.innerHeight - rect.top + gap)}px`,
				`max-height:${Math.round(height)}px`,
			].join(';')
		} else {
			menuStyle = [
				'position:fixed',
				'inset:auto',
				'margin:0',
				`left:${left}px`,
				`width:${width}px`,
				`top:${Math.round(rect.bottom + gap)}px`,
				`max-height:${Math.round(height)}px`,
			].join(';')
		}
	}

	function openMenu() {
		if (disabled || options.length === 0) return
		// Style must exist before mount, or the first open lands in the wrong place.
		if (!anchorable) updateMenuPosition()
		open = true
		const current = options.findIndex((o) => o.value === value && !o.disabled)
		highlighted = current >= 0 ? current : firstEnabledIndex()
	}

	/** Show the list in the top layer, anchored to the trigger, and move focus in. */
	function showList(el: HTMLUListElement) {
		return untrack(() => {
			const span = anchorable ? menuAnchor : null
			const restoreName = span?.style.getPropertyValue('anchor-name') ?? ''
			span?.style.setProperty('anchor-name', spanName)
			try {
				el.showPopover({ source: triggerEl ?? undefined })
			} catch {
				// Older engines throw on the options argument.
				el.showPopover?.()
			}
			el.focus({ preventScroll: true })
			scrollHighlightedIntoView(el)
			return () => span?.style.setProperty('anchor-name', restoreName)
		})
	}

	function onListToggle(e: ToggleEvent) {
		// Light dismiss (a click elsewhere) or Esc: focus stays where the user put it.
		if (e.newState === 'closed' && open) closeMenu(false)
	}

	function closeMenu(focusTrigger = true) {
		if (!open) return
		open = false
		highlighted = -1
		if (focusTrigger) triggerEl?.focus()
	}

	function selectOption(opt: SelectOption) {
		if (opt.disabled) return
		const next = String(opt.value)
		value = next
		onchange?.(next)
		closeMenu()
	}

	function moveHighlight(delta: number) {
		if (options.length === 0) return
		let i = highlighted
		for (let n = 0; n < options.length; n++) {
			i = (i + delta + options.length) % options.length
			if (!options[i]?.disabled) {
				highlighted = i
				scrollHighlightedIntoView()
				return
			}
		}
	}

	function scrollHighlightedIntoView(list = listEl) {
		if (!list || highlighted < 0) return
		const el = list.querySelector<HTMLElement>(
			`[data-index="${highlighted}"]`,
		)
		if (!el) return
		const top = el.offsetTop
		const bottom = top + el.offsetHeight
		if (top < list.scrollTop) list.scrollTop = top
		else if (bottom > list.scrollTop + list.clientHeight) {
			list.scrollTop = bottom - list.clientHeight
		}
	}

	function onTriggerClick() {
		if (open) closeMenu()
		else openMenu()
	}

	function onTriggerKeydown(e: KeyboardEvent) {
		if (disabled) return
		if (
			e.key === 'ArrowDown' ||
			e.key === 'ArrowUp' ||
			e.key === 'Enter' ||
			e.key === ' '
		) {
			e.preventDefault()
			if (!open) openMenu()
			else if (e.key === 'ArrowDown') moveHighlight(1)
			else if (e.key === 'ArrowUp') moveHighlight(-1)
		}
	}

	function onListKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault()
			closeMenu()
			return
		}
		if (e.key === 'ArrowDown') {
			e.preventDefault()
			moveHighlight(1)
			return
		}
		if (e.key === 'ArrowUp') {
			e.preventDefault()
			moveHighlight(-1)
			return
		}
		if (e.key === 'Home') {
			e.preventDefault()
			highlighted = firstEnabledIndex()
			scrollHighlightedIntoView()
			return
		}
		if (e.key === 'End') {
			e.preventDefault()
			highlighted = lastEnabledIndex()
			scrollHighlightedIntoView()
			return
		}
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault()
			const opt = options[highlighted]
			if (opt) selectOption(opt)
			return
		}
		if (e.key === 'Tab') {
			closeMenu(false)
			return
		}
		if (e.key.length === 1 && e.key !== ' ' && !e.metaKey && !e.ctrlKey && !e.altKey) {
			// Typeahead: the next enabled option after the highlight that starts with the key.
			const key = e.key.toLowerCase()
			for (let n = 1; n <= options.length; n++) {
				const i = (highlighted + n + options.length) % options.length
				const opt = options[i]
				if (opt && !opt.disabled && opt.label.toLowerCase().startsWith(key)) {
					highlighted = i
					scrollHighlightedIntoView()
					return
				}
			}
		}
	}

	// Without anchor positioning, follow the trigger through scroll and resize.
	$effect(() => {
		if (!open || anchorable) return

		const onReposition = () => updateMenuPosition()
		const onScroll = (e: Event) => {
			// Ignore scrolls inside the menu itself
			if (listEl && e.target instanceof Node && listEl.contains(e.target))
				return
			updateMenuPosition()
		}

		window.addEventListener('resize', onReposition)
		// capture scroll from any ancestor
		window.addEventListener('scroll', onScroll, true)

		return () => {
			window.removeEventListener('resize', onReposition)
			window.removeEventListener('scroll', onScroll, true)
		}
	})
</script>

<div
	class={cn(
		variant === 'quiet'
			? 'relative inline-flex min-w-0 max-w-full'
			: 'relative w-full',
		className,
	)}
>
	<button
		bind:this={triggerEl}
		type="button"
		{id}
		class={cn(
			'flex cursor-pointer items-center text-left',
			'transition-[border-color,box-shadow,background-color] duration-150 ease-standard',
			'disabled:cursor-not-allowed disabled:opacity-55',
			variant === 'quiet' &&
				'h-control-sm max-w-full gap-1 rounded-md border border-transparent bg-transparent px-1.5 text-caption text-fg-secondary hover:bg-hover hover:text-fg',
			variant === 'quiet' && open && 'bg-hover text-fg',
			variant === 'field' &&
				'w-full justify-between gap-2 rounded-md border px-3 focus-field',
			variant === 'field' &&
				(inputSize === 'sm' ? 'h-control-sm text-label' : 'h-field text-body'),
			variant === 'field' &&
				(tint === 'accent'
					? 'border-[color-mix(in_oklab,var(--accent)_45%,transparent)] bg-accent-soft text-accent-text'
					: tint === 'muted'
						? 'border-line-strong bg-field text-fg-muted'
						: 'border-line-strong bg-field text-fg'),
		)}
		style:anchor-name={anchorable ? triggerName : undefined}
		{disabled}
		aria-label={ariaLabel}
		aria-haspopup="listbox"
		aria-expanded={open}
		aria-controls={listId}
		onclick={onTriggerClick}
		onkeydown={onTriggerKeydown}
	>
		{#if leading}
			<span
				class="grid shrink-0 place-items-center text-fg-muted"
				aria-hidden="true"
			>
				{@render leading()}
			</span>
		{/if}
		<span
			class={cn(
				'min-w-0 truncate',
				variant === 'quiet' ? 'max-w-40' : 'flex-1',
				showingPlaceholder && 'text-fg-muted',
			)}
		>
			{displayLabel}
		</span>
		<Icon
			name="chevron-down"
			class={cn(
				'shrink-0 text-fg-muted transition-transform duration-150',
				variant === 'quiet' || inputSize === 'sm' ? 'size-3.5' : 'size-4',
				open && 'rotate-180',
			)}
		/>
	</button>

	{#if open}
		<ul
			bind:this={listEl}
			{@attach showList}
			id={listId}
			popover="auto"
			class={cn(
				'overflow-auto rounded-[11px] border border-line bg-raised p-[5px] text-fg shadow-md',
				'focus:outline-none',
			)}
			style={anchorable ? anchoredStyle : menuStyle}
			ontoggle={onListToggle}
			transition:popover={{ origin: openUp ? 'bottom center' : 'top center' }}
			role="listbox"
			tabindex="-1"
			aria-activedescendant={highlighted >= 0 ? `${base}-opt-${highlighted}` : undefined}
			onkeydown={onListKeydown}
		>
			{#if menuLabel}
				<li class="list-none truncate px-[9px] pt-1.5 pb-[5px] text-[0.71875rem] text-fg-muted" role="presentation">
					{menuLabel}
				</li>
			{/if}
			{#each options as opt, i (opt.value)}
				{@const isSelected = String(opt.value) === String(value)}
				{@const isActive = i === highlighted}
				<li
					id="{base}-opt-{i}"
					class="list-none"
					role="option"
					aria-selected={isSelected}
					aria-disabled={opt.disabled || undefined}
					data-index={i}
				>
					<button
						type="button"
						tabindex="-1"
						disabled={opt.disabled}
						class={cn(
							'flex w-full items-center gap-2.5 rounded-[7px] px-[9px] text-left text-fg transition-colors',
							inputSize === 'sm' ? 'h-[1.875rem] text-label' : 'h-control text-body',
							opt.disabled && 'cursor-not-allowed opacity-45',
							!opt.disabled && isActive && 'bg-hover',
						)}
						onpointerenter={() => {
							if (!opt.disabled) highlighted = i
						}}
						onclick={() => selectOption(opt)}
					>
						{#if opt.icon}
							<span class="flex text-fg-muted [&_svg]:size-3.5"><Icon name={opt.icon} /></span>
						{/if}
						<span class={cn('min-w-0 flex-1 truncate', mono && 'font-mono')}>{opt.label}</span>
						{#if isSelected}
							<span class="flex text-accent-text [&_svg]:size-3.5"><Icon name="check" /></span>
						{/if}
					</button>
				</li>
				{#if opt.separatorAfter}
					<li class="mx-1 my-[5px] h-px list-none bg-line" role="separator"></li>
				{/if}
			{/each}
		</ul>
	{/if}
</div>
