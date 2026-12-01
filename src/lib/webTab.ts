import { browser } from 'wxt/browser';
import type { CheckInput } from './messaging/protocol';
import type { Ask } from './pipeline/question';
import { GEMINI_APP_URL, webModeQuery, webModeUrl, type WebModeVariant } from './webMode';

/**
 * Opens a web check in a new tab. Every variant but Gemini is a plain URL. Gemini takes no prompt from
 * its URL, so the question waits in `storage.session` under a one-time token, the tab opens with
 * `#wys-<token>`, and the gemini content script trades the token for the question (via the background,
 * since content scripts cannot read `storage.session`). A page that links to `#wys-<anything>` gets
 * nothing: the token must have been written here, minutes ago, and is spent on first use.
 */
const PREFIX = 'wys-web-prompt:';
const MAX_AGE_MS = 2 * 60_000;
export const GEMINI_HASH = '#wys-';

type Pending = { prompt: string; at: number };

export async function openWebMode(input: CheckInput, variant: WebModeVariant, fallbackAsk?: Ask): Promise<void> {
  if (variant !== 'gemini') {
    await browser.tabs.create({ url: webModeUrl(input, variant, fallbackAsk) });
    return;
  }
  const token = crypto.randomUUID();
  await browser.storage.session.set({ [PREFIX + token]: { prompt: webModeQuery(input, variant, fallbackAsk), at: Date.now() } satisfies Pending });
  await browser.tabs.create({ url: `${GEMINI_APP_URL}${GEMINI_HASH}${token}` });
}

/** Background side: hands the question over once, to the gemini.google.com tab that asks within two minutes. */
export async function claimWebPrompt(token: string, senderUrl: string | undefined, now = Date.now()): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/.test(token) || !senderUrl?.startsWith('https://gemini.google.com/')) return null;
  const key = PREFIX + token;
  const pending = (await browser.storage.session.get(key))[key] as Pending | undefined;
  await browser.storage.session.remove(key);
  if (!pending || typeof pending.prompt !== 'string' || now - pending.at > MAX_AGE_MS) return null;
  return pending.prompt;
}
