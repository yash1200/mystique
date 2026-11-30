/** One-line query previews, run times, and human-readable engine errors. */

export function previewSql(sql: string, max = 72): string {
	const one = sql.replace(/\s+/g, ' ').trim()
	if (one.length <= max) return one
	return `${one.slice(0, max - 1)}…`
}

/** Strip IPC / driver wrappers so the results pane shows the engine text. */
export function userFacingQueryError(raw: string): string {
	let s = raw.trim()
	s = s.replace(/^connector error:\s*/i, '')
	s = s.replace(/^query failed:\s*/i, '')
	s = s.replace(/^db error(?:\s*[—:\-]\s*)?/i, '')
	s = s.trim()
	return s || 'The database rejected this query.'
}

const msFormat = new Intl.NumberFormat(undefined, {
	style: 'unit',
	unit: 'millisecond',
	maximumFractionDigits: 0,
})
const secondsFormat = (digits: number) =>
	new Intl.NumberFormat(undefined, {
		style: 'unit',
		unit: 'second',
		unitDisplay: 'narrow',
		minimumFractionDigits: digits,
		maximumFractionDigits: digits,
	})
const secondsFine = secondsFormat(2)
const secondsCoarse = secondsFormat(1)
const minutesFormat =
	typeof Intl.DurationFormat === 'function'
		? new Intl.DurationFormat(undefined, { style: 'narrow' })
		: null

/** How long a run took, in the user's locale: 12 ms, 1.23s, 14.2s, 2m 5s. */
export function formatRunDuration(ms: number): string {
	if (ms < 1000) return msFormat.format(ms)
	if (ms < 60_000) return (ms < 10_000 ? secondsFine : secondsCoarse).format(ms / 1000)
	const total = Math.round(ms / 1000)
	const parts = { minutes: Math.floor(total / 60), seconds: total % 60 }
	// shortcut: English unit letters where Intl.DurationFormat is missing (older WebKitGTK)
	return minutesFormat?.format(parts) ?? `${parts.minutes}m ${parts.seconds}s`
}
