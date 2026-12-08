import { browser, type Browser } from 'wxt/browser';
import type { CheckInput } from './messaging/protocol';
import type { Ask } from './pipeline/question';
import { webModeQuery, webModeUrl, type WebModeVariant } from './webMode';
import { GEMINI_APP_MATCH, GEMINI_APP_URL, GEMINI_HASH, GEMINI_ORIGIN, HANDOFF_TOKEN } from './webModeSites';

/**
 * Opens a web check in a new tab. Every variant but Gemini is a plain URL. Gemini takes no prompt from
 * its URL, so the question waits in `storage.session` under a one-time token, the tab opens with
 * `#wys-<token>`, and gemini-fill.js trades the token for the question (via the background, since
 * content scripts cannot read `storage.session`). A page that links to `#wys-<anything>` gets nothing:
 * the token must have been written here, minutes ago, and is spent on first use.
 */
const PREFIX = 'wys-web-prompt:';
const MAX_AGE_MS = 2 * 60_000;
export { GEMINI_HASH };

type Pending = { prompt: string; at: number };

export type WebOpened = {
  /** Where the tab opened, which differs from the one asked for when Gemini access is off and nothing could be copied. */
  variant: WebModeVariant;
  /** Gemini opened without access: the question was put on the clipboard for the user to paste. */
  copied?: boolean;
};

export type OpenWebOptions = {
  /** The tab the check came from: the new tab opens next to it. */
  sourceTab?: { id?: number; index?: number; windowId?: number };
  /** Copies text to the clipboard. Only pages can (panel, popup); the background cannot. */
  copy?: (text: string) => Promise<void>;
  /** The longest quote for claude.ai and Gemini (Settings → On the web). */
  quoteMax?: number;
};

export function geminiAllowed(): Promise<boolean> {
  return browser.permissions.contains({ origins: [GEMINI_ORIGIN] }).catch(() => false);
}

export async function openWebMode(input: CheckInput, variant: WebModeVariant, fallbackAsk?: Ask, opts: OpenWebOptions = {}): Promise<WebOpened> {
  const open = (url: string) => browser.tabs.create({ url, ...nextTo(opts.sourceTab) });
  if (variant !== 'gemini') {
    await open(webModeUrl(input, variant, fallbackAsk, opts.quoteMax));
    return { variant };
  }
  if (!(await geminiAllowed())) {
    // Without access the fill script is not registered, so a token would never be claimed and Gemini
    // would open empty. Hand the question over by clipboard where a page can, or send it to Google.
    if (opts.copy) {
      const copied = await opts.copy(webModeQuery(input, 'gemini', fallbackAsk, { quoteMax: opts.quoteMax })).then(
        () => true,
        () => false,
      );
      if (copied) {
        await open(GEMINI_APP_URL);
        return { variant: 'gemini', copied: true };
      }
    }
    await open(webModeUrl(input, 'ai-mode', fallbackAsk));
    return { variant: 'ai-mode' };
  }
  await sweepExpired();
  const token = crypto.randomUUID();
  await browser.storage.session.set({
    [PREFIX + token]: { prompt: webModeQuery(input, 'gemini', fallbackAsk, { quoteMax: opts.quoteMax }), at: Date.now() } satisfies Pending,
  });
  await open(`${GEMINI_APP_URL}${GEMINI_HASH}${token}`);
  return { variant: 'gemini' };
}

function nextTo(tab: OpenWebOptions['sourceTab']): Partial<Browser.tabs.CreateProperties> {
  if (tab?.id == null) return {};
  return { openerTabId: tab.id, ...(tab.index != null ? { index: tab.index + 1 } : {}), ...(tab.windowId != null ? { windowId: tab.windowId } : {}) };
}

/** Questions whose tab never asked for them (closed early, a sign-in redirect that dropped the hash). */
async function sweepExpired(now = Date.now()): Promise<void> {
  const all = await browser.storage.session.get(null);
  const stale = Object.entries(all)
    .filter(([k, v]) => k.startsWith(PREFIX) && !(now - ((v as Partial<Pending> | undefined)?.at ?? 0) <= MAX_AGE_MS))
    .map(([k]) => k);
  if (stale.length) await browser.storage.session.remove(stale);
}

/** Background side: hands the question over once, to the gemini.google.com tab that asks within two minutes. */
export async function claimWebPrompt(token: string, senderUrl: string | undefined, now = Date.now()): Promise<string | null> {
  if (!HANDOFF_TOKEN.test(token) || !senderUrl?.startsWith('https://gemini.google.com/')) return null;
  const key = PREFIX + token;
  const pending = (await browser.storage.session.get(key))[key] as Pending | undefined;
  await browser.storage.session.remove(key);
  if (!pending || typeof pending.prompt !== 'string' || now - pending.at > MAX_AGE_MS) return null;
  return pending.prompt;
}

export const GEMINI_SCRIPT_ID = 'wys-gemini-fill';

/**
 * Background side, run at start and on every permission change. The fill script runs only while the
 * user has granted gemini.google.com (it is registered here rather than in the manifest so the site
 * stays an optional permission). Without access, Gemini cannot stay the web choice: `onLost` moves the
 * setting back to Google AI Mode, so the menu, the badge and Settings name where checks really go.
 */
export async function syncGeminiAccess(onLost: () => Promise<void>): Promise<void> {
  const granted = await geminiAllowed();
  const registered = (await browser.scripting.getRegisteredContentScripts({ ids: [GEMINI_SCRIPT_ID] })).length > 0;
  if (granted && !registered) {
    await browser.scripting.registerContentScripts([{ id: GEMINI_SCRIPT_ID, matches: [GEMINI_APP_MATCH], js: ['/gemini-fill.js'], runAt: 'document_idle' }]);
  } else if (!granted && registered) {
    await browser.scripting.unregisterContentScripts({ ids: [GEMINI_SCRIPT_ID] });
  }
  if (!granted) await onLost();
}
