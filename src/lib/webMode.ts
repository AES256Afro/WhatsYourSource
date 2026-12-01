import { isDirectQuestion } from './messaging/limits';
import type { CheckInput } from './messaging/protocol';
import { cleanCustomQuestion, questionFor, type Ask } from './pipeline/question';
import { truncate } from './util/url';

/**
 * "On the web" = an AI answer page outside the add-on, opened in a new tab. No key, nothing captured.
 * In settings this is the `'webmode'` entry of PROVIDER_IDS: chosen like a provider, never an LLM call.
 * The query is the same question the in-panel check puts to the model (the user's choice; see pipeline/question.ts).
 *
 * - `ai-mode`: Google AI Mode. `udm=50` selects it on google.com (observed 2025–2026).
 * - `overview`: a normal Google search, which shows its AI Overview above the results.
 * - `claude`: a new chat on claude.ai with the question in the box. The user reads it and presses send,
 *   so it runs on their own Claude plan under their own sign-in. Anthropic does not allow third-party
 *   apps to sign users in to a Claude subscription, so a handoff to claude.ai is the only subscription route.
 * - `gemini`: the Gemini app on gemini.google.com, the same idea for a Google AI plan. Gemini reads no
 *   prompt from its URL (checked 2026-12-01: `q` and `prompt` are both ignored), so the question goes
 *   through lib/webTab.ts and the gemini content script instead, and needs host access to that site.
 *
 * If Google or claude.ai change their URLs, only this file changes.
 */
export type WebModeVariant = 'ai-mode' | 'overview' | 'claude' | 'gemini';

export const WEB_MODE_VARIANTS = ['ai-mode', 'overview', 'claude', 'gemini'] as const satisfies readonly WebModeVariant[];

/** The name the UI gives the place a web check opens: "Open in Google AI Mode", "Opened in a new claude.ai tab". */
export function webModeName(variant: WebModeVariant | undefined): string {
  return variant === 'claude' ? 'claude.ai' : variant === 'gemini' ? 'gemini.google.com' : 'Google AI Mode';
}

/** The site the tab opens on, for the "opens google.com in a new tab" hints. */
export function webModeSite(variant: WebModeVariant | undefined): string {
  return variant === 'claude' ? 'claude.ai' : variant === 'gemini' ? 'gemini.google.com' : 'google.com';
}

export const GEMINI_APP_URL = 'https://gemini.google.com/app';
export const GEMINI_ORIGIN = 'https://gemini.google.com/*';

/**
 * How much selected or post text goes into the query. Google drops long queries, so it gets a short quote;
 * claude.ai cuts `q` at about 14,000 characters (support.claude.com, 2026-06), and a quote of up to
 * 6,000 leaves room for the question and URL encoding.
 */
function quoteLimit(variant: WebModeVariant, kind: 'text' | 'post'): number {
  if (variant === 'claude' || variant === 'gemini') return 6000;
  return kind === 'text' ? 900 : 800;
}

/**
 * The question as it goes to the web page. `variant` is `settings.webmodeVariant`; `fallbackAsk` is the
 * default question from settings, used when the input does not carry its own.
 */
export function webModeQuery(input: CheckInput, variant: WebModeVariant, fallbackAsk?: Ask): string {
  const ask = input.ask ?? fallbackAsk;
  let q: string;
  switch (input.kind) {
    case 'text':
      // A question asked directly goes out as it is, with nothing added.
      if (isDirectQuestion(input)) {
        q = cleanCustomQuestion(input.text);
        break;
      }
      q = `${questionFor(ask, 'text')} "${truncate(input.text.replace(/\s+/g, ' ').trim(), quoteLimit(variant, 'text'))}"`;
      break;
    case 'image':
      q = /^https?:/i.test(input.srcUrl)
        ? `${questionFor(ask, 'image')} Image: ${truncate(input.srcUrl, 500)} (seen on ${webOnly(input.pageUrl)})`
        : `${questionFor(ask, 'image')} It is on this page: ${webOnly(input.pageUrl)}`;
      break;
    case 'page':
      q = `${questionFor(ask, 'page')} ${webOnly(input.url)}`;
      break;
    case 'post':
      q = `${questionFor(ask, 'post').replace('this post', `this ${input.site} post`)} "${truncate(input.text.replace(/\s+/g, ' ').trim(), quoteLimit(variant, 'post'))}"`;
      break;
  }
  return q.toWellFormed();
}

/**
 * The address a web check opens. For `gemini` it is the bare app: the question cannot ride in the URL,
 * so open Gemini checks with `openWebMode` (lib/webTab.ts), which hands it over separately.
 */
export function webModeUrl(input: CheckInput, variant: WebModeVariant, fallbackAsk?: Ask): string {
  if (variant === 'gemini') return GEMINI_APP_URL;
  const encoded = encodeURIComponent(webModeQuery(input, variant, fallbackAsk));
  // claude.ai fills the message box and waits for the user to send it.
  if (variant === 'claude') return `https://claude.ai/new?q=${encoded}`;
  // udm=50 is AI Mode; a plain search shows the AI Overview above the results.
  return `https://www.google.com/search?${variant === 'ai-mode' ? 'udm=50&' : ''}q=${encoded}`;
}

/** Only web addresses go into a web query: never a `file:` path or an extension page. */
function webOnly(url: string): string {
  return /^https?:\/\//i.test(url) ? url : '';
}
