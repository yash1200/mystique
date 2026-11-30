<script lang="ts">
	import { cn, modalPanel } from '#core/util'
	import type { IconName } from '#icons'
	import type { Snippet } from 'svelte'
	import { pushDialog } from './dialog-stack'
	import Icon from './Icon.svelte'
	import IconButton from './IconButton.svelte'

	type Size = 'sm' | 'md' | 'lg' | 'xl'
	type Layout = 'inset' | 'chrome' | 'bare'
	type Height = 'auto' | 'fill' | 'sm' | 'md' | 'lg'
	type Tone = 'neutral' | 'accent' | 'warning' | 'danger'

	/**
	 * One surface for every dialog: raised, 16px radius, a header (optional
	 * icon badge, title, description), the body, and a footer bar with the
	 * actions on the right and an optional note on the left.
	 */
	interface Props {
		open: boolean
		onclose: () => void
		title?: string
		/** Rich title (mono names…); replaces `title` text, keeps its id. */
		titleContent?: Snippet
		/** Beside the title: a PROD badge, a step indicator. */
		titleAside?: Snippet
		description?: string
		/** Leading glyph in a 36px badge. */
		icon?: IconName
		tone?: Tone
		/** Left side of the footer bar: what the action touches. */
		note?: string
		/** Overrides the generated title id for `aria-labelledby`. */
		labelledby?: string
		size?: Size
		/** inset: header + body + footer. chrome: the same with a divided header and a scrolling body. bare: shell only. */
		layout?: Layout
		height?: Height
		/** X button in the header. Default: chrome layout only. */
		closeButton?: boolean
		/** Escape and backdrop dismiss. */
		dismissible?: boolean
		/** `alertdialog` for a destructive confirm. */
		role?: 'dialog' | 'alertdialog'
		class?: string
		style?: string
		header?: Snippet
		children?: Snippet
		footer?: Snippet
		onkeydown?: (e: KeyboardEvent) => void
	}

	let {
		open,
		onclose,
		title,
		titleContent,
		titleAside,
		description,
		icon,
		tone = 'neutral',
		note,
		labelledby,
		size = 'sm',
		layout = 'inset',
		height = 'auto',
		closeButton,
		dismissible = true,
		role = 'dialog',
		class: className = '',
		style,
		header,
		children,
		footer,
		onkeydown,
	}: Props = $props()

	const uid = $props.id()
	const titleId = $derived(
		labelledby ?? (title || titleContent ? `${uid}-title` : undefined),
	)
	const hasHead = $derived(!!(title || titleContent || header))
	const showClose = $derived(closeButton ?? (layout === 'chrome' && hasHead))
	const sized = $derived(height !== 'auto')

	const sizes: Record<Size, string> = {
		sm: 'max-w-md',
		md: 'max-w-lg',
		lg: 'max-w-panel-lg',
		xl: 'max-w-2xl',
	}

	const heights: Record<Height, string> = {
		auto: '',
		fill: 'h-modal',
		sm: 'max-h-modal-sm',
		md: 'max-h-modal-md',
		lg: 'max-h-modal-lg',
	}

	const tones: Record<Tone, string> = {
		neutral: 'bg-hover text-fg-secondary',
		accent: 'bg-accent-soft text-accent-text',
		warning: 'bg-warn-soft text-warning',
		danger: 'bg-danger-soft text-danger',
	}

	$effect(() => {
		if (!open) return
		return pushDialog({ close: () => onclose(), dismissible: () => dismissible })
	})

	// Safari has no `closedby`: dismiss on a press and release on the backdrop.
	const needsLightDismiss =
		typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)
	let pressedOutside = false

	function atBackdrop(e: PointerEvent): boolean {
		const dialog = e.currentTarget as HTMLDialogElement
		if (e.target !== dialog) return false
		const r = dialog.getBoundingClientRect()
		return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
	}

	/** Open as a modal: top layer, inert page, focus kept inside and returned on close. */
	function modal(dialog: HTMLDialogElement) {
		if (!dialog.open) dialog.showModal?.()
		// Removal without an outro (parent torn down) still hands focus back.
		return () => {
			if (dialog.open) dialog.close()
		}
	}

	function onCancel(e: Event) {
		// The parent owns `open`: close through it so the exit animates.
		e.preventDefault()
		if (dismissible) onclose()
	}

	function onClosed(e: Event) {
		if (!open) return
		// Engines may close without a `cancel` (a repeated Esc): keep the parent in charge.
		if (dismissible) onclose()
		else (e.currentTarget as HTMLDialogElement).showModal()
	}
</script>

{#snippet head()}
	<header
		class={cn(
			'flex shrink-0 items-start gap-3 px-5',
			layout === 'chrome' ? 'border-b border-line py-4' : 'pt-[1.125rem] pb-3.5',
		)}
	>
		{#if icon}
			<span
				class={cn(
					'grid size-9 shrink-0 place-items-center rounded-[10px] [&_svg]:size-4',
					tones[tone],
				)}
				aria-hidden="true"
			>
				<Icon name={icon} />
			</span>
		{/if}
		<div class={cn('flex min-w-0 flex-1 flex-col gap-1', icon && 'pt-px')}>
			{#if header}
				{@render header()}
			{:else}
				<div class="flex min-w-0 flex-wrap items-center gap-2">
					<h2 id={titleId} class="m-0 min-w-0 text-heading font-semibold tracking-[-0.01em] text-fg">
						{#if titleContent}{@render titleContent()}{:else}{title}{/if}
					</h2>
					{@render titleAside?.()}
				</div>
				{#if description}
					<p class="m-0 text-body text-pretty text-fg-secondary">{description}</p>
				{/if}
			{/if}
		</div>
		{#if showClose}
			<IconButton label="Close" variant="quiet" size="sm" class="-mt-0.5 -mr-1" onclick={onclose}>
				<Icon name="close" />
			</IconButton>
		{/if}
	</header>
{/snippet}

{#if open}
	<dialog
		{@attach modal}
		class={cn(
			'm-auto w-[calc(100%-2rem)] overflow-hidden rounded-xl border border-line bg-raised p-0 text-fg shadow-lg',
			sizes[size],
			heights[height],
			layout !== 'bare' && 'open:flex open:flex-col',
			layout === 'bare' && sized && 'open:flex',
			className,
		)}
		{style}
		transition:modalPanel|global
		closedby={dismissible ? 'any' : 'none'}
		role={role === 'alertdialog' ? 'alertdialog' : undefined}
		aria-labelledby={titleId}
		{onkeydown}
		oncancel={onCancel}
		onclose={onClosed}
		onpointerdown={(e) => (pressedOutside = needsLightDismiss && dismissible && atBackdrop(e))}
		onpointerup={(e) => {
			if (pressedOutside && atBackdrop(e)) onclose()
			pressedOutside = false
		}}
		onoutrostart={(e) => e.currentTarget.setAttribute('data-closing', '')}
		onoutroend={(e) => e.currentTarget.close()}
	>
		{#if layout === 'bare'}
			{@render children?.()}
		{:else}
			{#if hasHead}
				{@render head()}
			{/if}
			{#if children}
				<div
					class={cn(
						layout === 'chrome'
							? 'min-h-0'
							: 'flex flex-col gap-4 px-5 pb-[1.125rem]',
						layout === 'inset' && !hasHead && 'pt-5',
						sized && 'min-h-0 flex-1 overflow-auto',
						sized && layout === 'chrome' && 'flex flex-col',
					)}
				>
					{@render children()}
				</div>
			{/if}
			{#if footer}
				<footer
					class="flex shrink-0 flex-wrap items-center gap-2 border-t border-line bg-surface px-4 py-3"
				>
					<span class="min-w-0 flex-1 text-label text-fg-muted">{note ?? ''}</span>
					{@render footer()}
				</footer>
			{/if}
		{/if}
	</dialog>
{/if}

<style>
	dialog:modal {
		overscroll-behavior: contain;
	}

	dialog::backdrop {
		overflow: hidden;
		overscroll-behavior: contain;
		background: var(--scrim);
		transition: opacity 250ms cubic-bezier(0.23, 1, 0.32, 1);
	}

	@starting-style {
		dialog::backdrop {
			opacity: 0;
		}
	}

	/* Set on outro start: the scrim fades with the panel (::backdrop takes no Svelte transition). */
	dialog:global([data-closing])::backdrop {
		opacity: 0;
	}

	@media (prefers-reduced-motion: reduce) {
		dialog::backdrop {
			transition-duration: 140ms;
		}
	}
</style>
