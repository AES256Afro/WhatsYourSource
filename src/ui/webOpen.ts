import { saveWebCheck } from '@/lib/history/db';
import type { CheckInput } from '@/lib/messaging/protocol';
import { focusPostOfPage } from '@/lib/post/focus';
import type { Ask } from '@/lib/pipeline/question';
import { inPrivateExtensionPage } from '@/lib/storage/settings';
import { isChatVariant, webModeName, type WebModeVariant } from '@/lib/webMode';
import { openWebMode, type OpenWebOptions, type WebOpened } from '@/lib/webTab';

/** A page can copy (panel, popup); called inside the click, before the new tab takes focus. */
const copy = (text: string) => navigator.clipboard.writeText(text);

/**
 * Opens a web check from an extension page and says what happened, in one line for a status area.
 * With `record` true (or resolving true), the check is written to History once the tab has opened:
 * callers pass false for a private window and for "Compare in", which opens a check already saved.
 * Never throws: a failure is the line.
 */
export async function openWebFromPage(
  input: CheckInput,
  variant: WebModeVariant,
  ask?: Ask,
  opts: Pick<OpenWebOptions, 'sourceTab' | 'quoteMax'> & { record?: boolean | Promise<boolean> } = {},
): Promise<{ ok: boolean; note: string }> {
  const { record, ...open } = opts;
  try {
    // A new check of a post's own page asks about that post; "Compare in" (no record) reopens a saved check as it was.
    if (record !== undefined && record !== false) input = await focusPostOfPage(input, open.sourceTab?.id);
    const opened = await openWebMode(input, variant, ask, { ...open, copy });
    // A Firefox private window's pages have a database of their own that is gone when it closes.
    if ((await record) && !inPrivateExtensionPage()) {
      // The tab is open by now; a failed write is logged, not shown as a failed check.
      await saveWebCheck(input, opened, ask).catch((e: unknown) => console.warn('[wys] could not record the web check', e));
    }
    return { ok: true, note: webOpenedNote(variant, opened) };
  } catch (e) {
    return { ok: false, note: `Could not open ${webModeName(variant)}: ${e instanceof Error ? e.message : String(e)}` };
  }
}

export function webOpenedNote(asked: WebModeVariant, opened: WebOpened): string {
  if (opened.copied) return 'Opened Gemini. Access to gemini.google.com is off, so the question was copied: paste it into Gemini and press send.';
  if (opened.variant !== asked) return `Opened in ${webModeName(opened.variant)} instead: access to gemini.google.com is off (Settings → On the web).`;
  return `Opened in a new ${webModeName(opened.variant)} tab.${isChatVariant(opened.variant) ? ' Press send there.' : ''}`;
}
