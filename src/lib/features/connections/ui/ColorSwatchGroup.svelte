<script lang="ts">
	import { Icon } from '#core/ui'
	import { cn } from '#core/util'

	export interface ColorOption {
		id: string
		name: string
		hex: string
	}

	interface Props {
		colors: ColorOption[]
		value?: string
		label?: string
		onchange?: (id: string) => void
	}

	let {
		colors,
		value = $bindable(''),
		label = 'Color',
		onchange,
	}: Props = $props()

	const name = $props.id()

	function select(id: string) {
		value = id
		onchange?.(id)
	}
</script>

<div class="flex flex-wrap gap-2.5 px-0.5 py-1" role="radiogroup" aria-label={label}>
	{#each colors as c (c.id)}
		{@const on = value === c.id}
		<label
			class={cn(
				'relative grid size-swatch cursor-pointer place-items-center rounded-full text-white',
				'transition-[transform,box-shadow] duration-(--duration-spring) ease-spring motion-safe:hover:scale-[1.14]',
				'has-checked:shadow-[0_0_0_2px_var(--surface),0_0_0_4px_var(--swatch)]',
				'has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-ring',
			)}
			style:--swatch={c.hex}
			style:background={c.hex}
			title={c.name}
		>
			<!-- Visually hidden, still focusable: arrow keys move the choice. -->
			<input
				type="radio"
				class="sr-only"
				{name}
				value={c.id}
				checked={on}
				aria-label={c.name}
				onchange={() => select(c.id)}
			/>
			{#if on}
				<span class="flex animate-rise [&_svg]:size-3.5" aria-hidden="true"><Icon name="check" /></span>
			{/if}
		</label>
	{/each}
</div>
