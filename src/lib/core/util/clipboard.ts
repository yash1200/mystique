/** Copy plain text to the system clipboard. */
import type { SaveResult } from './files'

/**
 * Pass a promise when the text is still loading (IPC): the write starts now,
 * inside the user gesture, so WebKit does not reject it once activation lapses.
 */
export async function copyTextToClipboard(text: string | Promise<string>): Promise<SaveResult> {
	try {
		if (typeof text !== 'string' && typeof ClipboardItem !== 'undefined') {
			const blob = text.then((t) => new Blob([t], { type: 'text/plain' }))
			await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })])
		} else {
			await navigator.clipboard.writeText(await text)
		}
		return { ok: true, path: 'clipboard' }
	} catch (e) {
		return {
			ok: false,
			cancelled: false,
			error: e instanceof Error ? e.message : String(e),
		}
	}
}
