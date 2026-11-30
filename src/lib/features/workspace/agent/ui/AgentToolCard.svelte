<script lang="ts">
	import { Icon } from '#core/ui'
	import { cn } from '#core/util'
	import type { LiveToolStatus } from '../live-run'
	import { toolLabel, toolTarget } from '../tool-label'
	import ChatMarkdown from './ChatMarkdown.svelte'

	/**
	 * One tool call. Generic by tool name: a live call shows its status and
	 * summary; a saved one opens to its full body (args and result).
	 */
	interface Props {
		name: string | null | undefined
		engine: string
		status?: LiveToolStatus
		summary?: string
		args?: unknown
		/** A statement waiting in the approval dock. */
		approvalSql?: string
		/** Saved card body (JSON). Absent while the call is live. */
		content?: string | null
	}

	let {
		name,
		engine,
		status = 'ok',
		summary = '',
		args = undefined,
		approvalSql = undefined,
		content = null,
	}: Props = $props()

	/** The saved body renders on first open, not with every card in the thread. */
	let opened = $state(false)

	const running = $derived(status === 'running' || status === 'waiting')
	const target = $derived(toolTarget(args ?? parsedArgs(content)))
	const body = $derived(content ? fenced(content) : '')

	function parsedArgs(raw: string | null): unknown {
		if (!raw) return undefined
		try {
			return (JSON.parse(raw) as { args?: unknown }).args
		} catch {
			return undefined
		}
	}

	function fenced(text: string): string {
		const t = text.trim()
		const json = t.startsWith('{') || t.startsWith('[')
		return json ? '```json\n' + t + '\n```' : text
	}
</script>

{#snippet row()}
	{#if running}
		<span class="agent-tool-spinner shrink-0" aria-hidden="true"></span>
	{:else if status === 'error'}
		<Icon name="alert-circle" class="shrink-0 text-danger" />
	{:else}
		<Icon name="schema" class="shrink-0 text-fg-muted" />
	{/if}
	<span class="min-w-0 flex-1 truncate text-caption text-fg-secondary">
		{toolLabel(name, running)}
		{#if target}
			<span class="font-mono text-fg-muted">· {target}</span>
		{/if}
	</span>
	{#if summary && !running}
		<span
			class={cn(
				'max-w-[45%] shrink-0 truncate text-caption',
				status === 'error' ? 'text-danger' : 'text-fg-muted',
			)}
			title={summary}
		>
			{summary}
		</span>
	{/if}
{/snippet}

<div class="self-stretch">
	{#if body}
		<details class="tool-card">
			<!-- Click runs before the toggle, so the body is in place when it opens. -->
			<summary
				class="flex w-full cursor-pointer list-none items-center gap-1.5 rounded-md px-1 py-1 text-left transition-colors duration-150 ease-out hover:bg-hover [&::-webkit-details-marker]:hidden"
				onclick={() => (opened = true)}
			>
				{@render row()}
				<span class="tool-chevron flex shrink-0 text-fg-muted">
					<Icon name="chevron-down" />
				</span>
			</summary>
			<div
				class="mt-1 overflow-hidden rounded-lg border border-line bg-raised p-2"
				data-chat-message
			>
				{#if opened}
					<ChatMarkdown source={body} {engine} compact />
				{/if}
			</div>
		</details>
	{:else}
		<div class="flex w-full items-center gap-1.5 rounded-md px-1 py-1">
			{@render row()}
		</div>
	{/if}
	{#if status === 'waiting'}
		<p class="m-0 mt-1 rounded-md bg-warning/10 px-2 py-1.5 text-caption text-fg-secondary">
			Waiting for your approval in the dock{approvalSql ? ':' : '.'}
			{#if approvalSql}
				<code class="font-mono text-fg">{approvalSql.slice(0, 160)}</code>
			{/if}
		</p>
	{/if}
</div>

<style>
	.agent-tool-spinner {
		width: 0.75rem;
		height: 0.75rem;
		border-radius: 999px;
		border: 1.5px solid var(--line-2);
		border-top-color: var(--accent);
		animation: agent-tool-spin 0.8s linear infinite;
	}

	@keyframes agent-tool-spin {
		to {
			transform: rotate(360deg);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.agent-tool-spinner {
			animation: none;
		}
	}

	.tool-card[open] .tool-chevron {
		rotate: 180deg;
	}

	/* Slide open where interpolate-size exists; elsewhere it opens instantly. */
	.tool-card::details-content {
		interpolate-size: allow-keywords;
		overflow: clip;
		contain: layout;
	}

	.tool-card:not([open])::details-content {
		block-size: 0;
	}

	@media (prefers-reduced-motion: no-preference) {
		.tool-chevron {
			transition: rotate 150ms ease-out;
		}

		.tool-card::details-content {
			transition:
				block-size 160ms ease-out,
				content-visibility 160ms allow-discrete;
		}
	}
</style>
