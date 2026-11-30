/** Display helpers for the engine-agnostic metrics contract. */
import type { MetricValue } from '#core/contracts'

/** Two decimals under 10, one under 100, none above, as before. */
function fractionDigits(n: number): number {
	const abs = Math.abs(n)
	return abs >= 100 ? 0 : abs >= 10 ? 1 : 2
}

function formatUnit(n: number, unit: string, unitDisplay: 'short' | 'narrow' = 'short'): string {
	return new Intl.NumberFormat(undefined, {
		style: 'unit',
		unit,
		unitDisplay,
		maximumFractionDigits: fractionDigits(n),
	}).format(n)
}

const BYTE_UNITS = ['kilobyte', 'megabyte', 'gigabyte', 'terabyte'] as const

function formatBytes(n: number): string {
	if (Math.abs(n) < 1024) return formatUnit(Math.round(n), 'byte', 'narrow')
	let i = 0
	while (i < BYTE_UNITS.length - 1 && Math.abs(n) >= 1024 ** (i + 2)) i++
	return formatUnit(n / 1024 ** (i + 1), BYTE_UNITS[i]!)
}

const durationFormat =
	typeof Intl.DurationFormat === 'function'
		? new Intl.DurationFormat(undefined, { style: 'narrow' })
		: null

type Duration = { days?: number; hours?: number; minutes?: number; seconds?: number }

function formatParts(d: Duration): string {
	if (durationFormat) return durationFormat.format(d)
	// shortcut: English unit letters where Intl.DurationFormat is missing (older WebKitGTK)
	return Object.entries(d)
		.filter(([, v]) => v)
		.map(([k, v]) => `${v}${k[0]}`)
		.join(' ')
}

export function formatDurationMs(ms: number): string {
	const n = Math.max(0, Math.round(ms))
	if (n < 1000) return formatUnit(n, 'millisecond')
	const sec = n / 1000
	if (sec < 60) return formatUnit(sec, 'second', 'narrow')
	const min = Math.floor(sec / 60)
	if (min < 60) return formatParts({ minutes: min, seconds: Math.round(sec % 60) })
	const hr = Math.floor(min / 60)
	if (hr < 48) return formatParts({ hours: hr, minutes: min % 60 })
	return formatParts({ days: Math.floor(hr / 24), hours: hr % 24 })
}

function formatCount(n: number): string {
	if (!Number.isFinite(n)) return '—'
	if (Math.abs(n) >= 10_000) {
		return new Intl.NumberFormat(undefined, {
			notation: 'compact',
			maximumSignificantDigits: 3,
		}).format(n)
	}
	return new Intl.NumberFormat(undefined, { maximumFractionDigits: fractionDigits(n) }).format(n)
}

/** `n` is already in percent (45.2 means 45.2%). */
function formatPercent(n: number): string {
	if (!Number.isFinite(n)) return '—'
	const digits = Math.abs(n) >= 10 ? 1 : 2
	return new Intl.NumberFormat(undefined, {
		style: 'percent',
		minimumFractionDigits: digits,
		maximumFractionDigits: digits,
	}).format(n / 100)
}

export function formatMetric(m: MetricValue): string {
	if (!m.available) return '—'
	if (m.display?.trim()) return m.display.trim()
	const v = m.value
	if (v == null || !Number.isFinite(v)) return '—'
	if (m.kind === 'bytes') return formatBytes(v)
	if (m.kind === 'durationMs') return formatDurationMs(v)
	if (m.kind === 'percent' || m.kind === 'ratio') return formatPercent(v)
	return formatCount(v)
}

export function formatMetricHint(m: MetricValue): string | null {
	if (!m.available) return m.unavailableReason?.trim() || 'Not available'
	if (m.max != null && m.value != null && Number.isFinite(m.max)) {
		return `of ${formatCount(m.max)}`
	}
	return null
}
