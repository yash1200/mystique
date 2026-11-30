import { describe, expect, test } from 'vitest'
import { formatRunDuration } from '../../src/lib/features/workspace/query/display'

// Locale-formatted; the runner's locale is English.
describe('run duration', () => {
	test('picks a unit by size', () => {
		expect(formatRunDuration(12)).toBe('12 ms')
		expect(formatRunDuration(1234)).toBe('1.23s')
		expect(formatRunDuration(14_250)).toBe('14.3s')
		expect(formatRunDuration(125_000)).toBe('2m 5s')
	})
})
