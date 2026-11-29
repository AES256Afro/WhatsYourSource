import { LIMITS } from './limits';
import type { SelectionInfo } from './protocol';

/**
 * The browser's `selectionText` (context menu) is taken when the user right-clicks, so the page cannot
 * change it. The content script and the one-off frame reader read the live selection later, which a
 * page can swap, shrink or extend in between. Their reply is used only when it holds the same words.
 */

/** `selectionText` and the DOM's `toString()` differ only in whitespace (line breaks, runs of spaces). */
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();

/**
 * Same words as the browser reported. Equality, not a prefix: a page can extend a selection past the
 * user's text. The one exception is a reply cut at the length limit, which can only be the start of
 * what the browser reported; nothing past the cut is ever sent, so an extension there changes nothing.
 */
export function sameSelection(menuText: string, candidate: string): boolean {
  const want = flat(menuText);
  const got = flat(candidate);
  if (!want || !got) return false;
  if (got === want) return true;
  return candidate.length >= LIMITS.text && want.startsWith(got);
}

/**
 * Of several frames' selections, the one to use. With the browser's text known, only a frame holding
 * those words; without it (the keyboard shortcut), the first frame that has a selection.
 */
export function pickFrameSelection(found: SelectionInfo[], menuText: string): SelectionInfo | null {
  if (flat(menuText)) return found.find((f) => sameSelection(menuText, f.text)) ?? null;
  return found[0] ?? null;
}
