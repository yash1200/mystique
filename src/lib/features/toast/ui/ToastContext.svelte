<script lang="ts">
	import { page } from '$app/state'
	import { cn } from '#core/util'
	import { onMount, type Snippet } from 'svelte'
	import { appToast } from '../toast.svelte'
	import Toast from './Toast.svelte'

	interface Props {
		children: Snippet
		/** Lasting cards in the bottom-right corner (the update notice), above the toast. */
		corner?: Snippet
	}

	let { children, corner }: Props = $props()

	const toast = $derived(appToast.current)
	/** What the live regions read: the text, and that the toast has a button. */
	const spoken = $derived(
		toast ? `${toast.message}${toast.action ? ' Actions available.' : ''}` : '',
	)

	/** Clear the workspace status footer (`h-statusbar`, 34px). */
	const aboveFooter = $derived(
		page.route.id === '/workspace' ||
			page.url.pathname.startsWith('/workspace'),
	)

	let stack = $state<HTMLElement | null>(null)

	/**
	 * Put the stack in the top layer, above modal dialogs whatever the DOM
	 * order. Top-layer order is show order, so re-show to come back on top.
	 * Without the Popover API it stays a fixed z-50 layer.
	 */
	function raise() {
		if (!stack || !('showPopover' in stack)) return
		stack.hidePopover()
		stack.showPopover()
	}

	// On mount, and for each toast: one shown while a modal is open lands above it.
	$effect(() => {
		void toast
		raise()
	})

	onMount(() => {
		// A modal opened after the stack would cover it.
		const onToggle = (e: Event) => {
			if (!(e.target instanceof HTMLDialogElement)) return
			if ((e as ToggleEvent).newState === 'open') raise()
		}
		document.addEventListener('toggle', onToggle, true)
		return () => document.removeEventListener('toggle', onToggle, true)
	})
</script>

{@render children()}
<!-- Always mounted and empty, so each toast written in is announced. -->
<div class="sr-only" role="status">
	{#if toast && toast.kind !== 'danger'}{#key toast.id}<span>{spoken}</span>{/key}{/if}
</div>
<div class="sr-only" role="alert">
	{#if toast?.kind === 'danger'}{#key toast.id}<span>{spoken}</span>{/key}{/if}
</div>
<div
	bind:this={stack}
	popover="manual"
	class={cn(
		'pointer-events-none fixed inset-auto right-5 z-50 m-0 flex flex-col items-end gap-2 overflow-visible border-0 bg-transparent p-0 [&>*]:pointer-events-auto',
		aboveFooter ? 'bottom-[3.375rem]' : 'bottom-5',
	)}
>
	{@render corner?.()}
	{#if toast}
		{#key toast.id}
			<Toast
				message={toast.message}
				tone={toast.kind}
				action={toast.action}
				sticky={toast.sticky}
				onaction={() => void appToast.runAction()}
				ondismiss={appToast.dismiss}
			/>
		{/key}
	{/if}
</div>
