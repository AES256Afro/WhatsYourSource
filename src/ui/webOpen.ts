import type { CheckInput } from '@/lib/messaging/protocol';
import type { Ask } from '@/lib/pipeline/question';
import { isChatVariant, webModeName, type WebModeVariant } from '@/lib/webMode';
import { openWebMode, type OpenWebOptions, type WebOpened } from '@/lib/webTab';

/** A page can copy (panel, popup); called inside the click, before the new tab takes focus. */
const copy = (text: string) => navigator.clipboard.writeText(text);

/**
 * Opens a web check from an extension page and says what happened, in one line for a status area.
 * Never throws: a failure is the line.
 */
export async function openWebFromPage(
  input: CheckInput,
  variant: WebModeVariant,
  ask?: Ask,
  opts: Pick<OpenWebOptions, 'sourceTab' | 'quoteMax'> = {},
): Promise<{ ok: boolean; note: string }> {
  try {
    return { ok: true, note: webOpenedNote(variant, await openWebMode(input, variant, ask, { ...opts, copy })) };
  } catch (e) {
    return { ok: false, note: `Could not open ${webModeName(variant)}: ${e instanceof Error ? e.message : String(e)}` };
  }
}

export function webOpenedNote(asked: WebModeVariant, opened: WebOpened): string {
  if (opened.copied) return 'Opened Gemini. Access to gemini.google.com is off, so the question was copied: paste it into Gemini and press send.';
  if (opened.variant !== asked) return `Opened in ${webModeName(opened.variant)} instead: access to gemini.google.com is off (Settings → On the web).`;
  return `Opened in a new ${webModeName(opened.variant)} tab.${isChatVariant(opened.variant) ? ' Press send there.' : ''}`;
}
