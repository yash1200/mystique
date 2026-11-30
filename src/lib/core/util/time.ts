/** Relative timestamps for lists and status bars. */

const relativeFormat = new Intl.RelativeTimeFormat(undefined, {
	numeric: 'auto',
	style: 'narrow',
})

/** "now", "5 min ago", "yesterday"; from `days` days back, the date instead. */
function relativeLabel(
	ts: number,
	at: number,
	days: number,
	date: Intl.DateTimeFormatOptions,
): string {
	const mins = Math.max(0, Math.floor((at - ts) / 60000))
	if (mins < 1) return relativeFormat.format(0, 'second')
	if (mins < 60) return relativeFormat.format(-mins, 'minute')
	const hours = Math.floor(mins / 60)
	if (hours < 24) return relativeFormat.format(-hours, 'hour')
	const ago = Math.floor(hours / 24)
	if (ago < days) return relativeFormat.format(-ago, 'day')
	return new Date(ts).toLocaleDateString(undefined, date)
}

export function formatRelativeTime(iso: string): string {
	const t = new Date(iso).getTime()
	if (Number.isNaN(t)) return iso
	return relativeLabel(t, Date.now(), 14, { dateStyle: 'medium' })
}

/** Relative clock for status-bar “last fetched” (table + structure). */
export function fetchedLabel(ts: number, at: number): string {
	return relativeLabel(ts, at, 1, { month: 'short', day: 'numeric' })
}
