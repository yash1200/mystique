import type { WriteGuardPrompt } from '#core/contracts'
import { unlockEngineWrites } from '#core/ipc'
import { guardLoop, type GuardOptions, type WriteGuardDecision } from './guard-loop'

export {
	isWriteCancelled,
	WriteCancelled,
	type GuardOptions,
	type WriteGuardDecision,
} from './guard-loop'

/** The open prompt; reading it in a component or `$derived` tracks it. */
let pending = $state.raw<{
	prompt: WriteGuardPrompt
	resolve: (d: WriteGuardDecision) => void
} | null>(null)

export function currentWriteGuard(): WriteGuardPrompt | null {
	return pending?.prompt ?? null
}

/** Show the one write dialog. A new prompt cancels the open one. */
export function askWriteGuard(prompt: WriteGuardPrompt): Promise<WriteGuardDecision> {
	const { promise, resolve } = Promise.withResolvers<WriteGuardDecision>()
	pending?.resolve({ ok: false })
	pending = { prompt, resolve }
	return promise
}

export function resolveWriteGuard(decision: WriteGuardDecision) {
	pending?.resolve(decision)
	pending = null
}

export function runWithWriteGuard<T>(
	sessionId: string,
	run: (confirmObjectName?: string) => Promise<T>,
	options?: GuardOptions,
): Promise<T> {
	return guardLoop(
		run,
		{
			ask: (prompt) => askWriteGuard({ ...prompt, sessionId }),
			unlock: () => unlockEngineWrites(sessionId),
		},
		options,
	)
}
