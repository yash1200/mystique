/** Quick Open: results from every open session, grouped by connection. */
import { describe, expect, it } from 'vitest'
import {
	collectQuickOpenItems,
	groupQuickOpenItems,
	rankQuickOpenItems,
	type QuickOpenCatalog,
	type QuickOpenSource,
} from '../../src/lib/features/workspace/quick-open/items'

function catalog(connectionId: string, name: string, tables: string[]): QuickOpenCatalog {
	return {
		connectionId,
		name,
		colorId: connectionId === 'active' ? 'teal' : 'rose',
		mark: 'Pg',
		tables: tables.map((table) => ({
			id: `app.public.${table}`,
			name: table,
			schema: 'public',
			database: 'app',
			kind: 'table',
		})),
	}
}

function source(catalogs: QuickOpenCatalog[]): QuickOpenSource {
	return {
		activeConnectionId: 'active',
		inWorkspace: true,
		supportsMetrics: false,
		profiles: [],
		catalogs,
		saved: [],
		history: [],
	}
}

describe('quick open groups', () => {
	const items = collectQuickOpenItems(
		source([
			catalog('active', 'Local', ['orders', 'users']),
			catalog('other', 'Staging', ['orders', 'order_lines', 'audit']),
		]),
	)

	it('finds tables in every open session, under its connection, current first', () => {
		const groups = groupQuickOpenItems(rankQuickOpenItems(items, 'ord', items.length))
		expect(groups.map((group) => group.label)).toEqual(['Local', 'Staging'])
		expect(groups[0]?.items.map((item) => item.title)).toEqual(['orders'])
		expect(groups[1]?.items.map((item) => item.title)).toEqual(['order_lines', 'orders'])
		expect(groups[1]?.colorId).toBe('rose')
	})

	it('caps each connection so one large catalog cannot fill the list', () => {
		const many = collectQuickOpenItems(
			source([
				catalog('active', 'Local', ['t_a']),
				catalog(
					'other',
					'Big',
					Array.from({ length: 50 }, (_, i) => `t_${i}`),
				),
			]),
		)
		const groups = groupQuickOpenItems(rankQuickOpenItems(many, 't_', many.length), 10, 60)
		expect(groups.map((group) => [group.label, group.items.length])).toEqual([
			['Local', 1],
			['Big', 10],
		])
		const capped = groupQuickOpenItems(rankQuickOpenItems(many, 't_', many.length), 10, 5)
		expect(capped.flatMap((group) => group.items)).toHaveLength(5)
	})

	it('puts commands and connections under their own headings', () => {
		const withCommands = collectQuickOpenItems({
			...source([]),
			profiles: [
				{
					id: 'active',
					name: 'Local',
					engine: 'postgres',
					colorId: 'teal',
					environment: 'local',
					mark: 'Pg',
					engineLabel: 'PostgreSQL',
				},
			],
		})
		const groups = groupQuickOpenItems(rankQuickOpenItems(withCommands, '', 50))
		expect(groups.map((group) => group.label)).toEqual(['Commands', 'Connections'])
	})
})
