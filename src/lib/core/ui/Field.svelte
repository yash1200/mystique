<script lang="ts">
	import { cn } from '#core/util'
	import type { Snippet } from 'svelte'

	interface Props {
		label: string
		hint?: string
		error?: string
		full?: boolean
		/** The control's id: labels it, and gets the hint or error as its description. */
		htmlFor?: string
		children?: Snippet
	}

	let { label, hint, error, full = false, htmlFor, children }: Props = $props()

	const uid = $props.id()
	const hintId = `${uid}-hint`
	const errorId = `${uid}-error`

	/** Point the control at the hint or error, and mark it invalid on error. */
	function describe(node: HTMLElement) {
		const control = htmlFor ? node.querySelector(`#${CSS.escape(htmlFor)}`) : null
		const note = error ? errorId : hint ? hintId : null
		if (!control || !note) return
		const restore = [swap(control, 'aria-describedby', note)]
		if (error) restore.push(swap(control, 'aria-invalid', 'true'))
		return () => restore.forEach((undo) => undo())
	}

	/** Set an attribute; the returned function puts back what the control had. */
	function swap(el: Element, name: string, value: string): () => void {
		const before = el.getAttribute(name)
		el.setAttribute(name, value)
		return () => (before == null ? el.removeAttribute(name) : el.setAttribute(name, before))
	}
</script>

<div class={cn('flex min-w-0 flex-col gap-1.5', full && 'col-span-full')} {@attach describe}>
	<label class="text-label font-medium text-fg-secondary" for={htmlFor}
		>{label}</label
	>
	{@render children?.()}
	{#if error}
		<span id={errorId} class="text-label text-danger" role="alert">{error}</span>
	{:else if hint}
		<span id={hintId} class="text-label text-fg-muted">{hint}</span>
	{/if}
</div>
