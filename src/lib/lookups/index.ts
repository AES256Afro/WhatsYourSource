import type { CheckInput } from '../messaging/protocol';
import { isAccountAskId, normalizeAsk } from '../pipeline/question';
import type { CheckResult } from '../pipeline/schema';
import type { Settings } from '../storage/settings';
import { isPublicHttpUrl } from '../util/url';
import { ratingInput, rateDomains, sourceMixNotes, type Credibility } from './credibility';
import { factCheckQuery, searchFactChecks, type FactCheck } from './factcheck';
import { firstCapture, type FirstCapture } from './wayback';

export type { Credibility, FactCheck, FirstCapture };

/** Deterministic evidence gathered beside the model call. Every part is optional and fails alone. */
export interface PreRunLookups {
  factChecks: FactCheck[];
  /** First Wayback capture of the page / post the content came from. */
  pageCapture?: FirstCapture;
}

/** How long each lookup may hold things up. The model waits only for fact-checks; archive dates arrive whenever. */
export const LOOKUP_BUDGET_MS = { forPrompt: 2500, forPromptTwoPass: 4000, archive: 6000, factChecks: 8000, claims: 3000 } as const;

function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}

function textOf(input: CheckInput): string {
  switch (input.kind) {
    case 'text':
      return input.text;
    case 'post':
      return input.text;
    case 'page':
      return input.title || input.excerpt || '';
    case 'image':
      return input.alt || input.nearbyText || '';
  }
}

const TRACKING_PARAM = /^(utm_|fbclid$|gclid$|dclid$|msclkid$|igshid$|mc_|ref$|ref_|_hs|mkt_tok$|yclid$|si$)/i;

/**
 * The address the Wayback Machine is asked about: scheme, host and path only. The query and fragment
 * can carry webmail thread ids, share tokens or reset links, and archive.org is not the user's
 * provider. Tracking parameters are dropped; when any other parameter remains, the query is what
 * identifies the page (a video id, an article id), so the path alone would date a different page and
 * nothing is sent. Nor is anything sent for a mail, files or calendar site, or for a path that looks
 * like a share id or a token (see `secretSegment`).
 */
export function archiveLookupUrl(url: string | undefined): string | undefined {
  if (!url || !isPublicHttpUrl(url)) return undefined;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return undefined;
  }
  const kept = [...u.searchParams.keys()].filter((k) => !TRACKING_PARAM.test(k));
  if (kept.length) return undefined;
  if (PRIVATE_HOST.test(u.hostname)) return undefined;
  if (u.pathname.split('/').some(secretSegment)) return undefined;
  return `${u.protocol}//${u.host}${u.pathname}`;
}

/** Sites whose pages belong to one signed-in person (mail, files, calendars): never public, so never asked about. */
const PRIVATE_HOST =
  /(^|\.)(mail\.[^.]+\.[^.]+|mail\.google\.com|docs\.google\.com|drive\.google\.com|calendar\.google\.com|outlook\.(live|office|office365)\.com|onedrive\.live\.com|1drv\.ms|dropbox\.com|dropboxusercontent\.com|[^.]+\.sharepoint\.com|app\.box\.com|icloud\.com)$/i;

/** Path words that mark a one-person link: password resets, invitations, sign-in and unsubscribe links. */
const SECRET_WORD =
  /^(reset|reset-password|password|invite|invitation|token|verify|verification|confirm|unsubscribe|magic|magic-link|login|signin|sign-in|auth|oauth|share|s)$/i;

/**
 * A path segment that can be a capability: a share id, a reset token, a session key. A long run of
 * letters mixed with digits counts, unless the segment also has two or more plain words (an article
 * slug with its id, as AP and Medium write them), which secret links do not.
 */
function secretSegment(segment: string): boolean {
  let decoded = segment;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    return true;
  }
  if (SECRET_WORD.test(decoded)) return true;
  const pieces = decoded.split(/[-_.~+]/);
  const hasToken = /^\w{32,}$/.test(decoded) || pieces.some((p) => p.length >= 20 && /[a-z]/i.test(p) && /\d/.test(p));
  if (!hasToken) return false;
  return pieces.filter((p) => /^[a-z]{3,}$/i.test(p)).length < 2;
}

function pageUrlOf(input: CheckInput): string {
  if (input.kind === 'page') return input.url;
  if (input.kind === 'post') return input.permalink ?? input.pageUrl;
  return input.pageUrl;
}

/**
 * Start the lookups that do not depend on the model's answer. Cheap, parallel, individually fallible.
 * `forPrompt` resolves as soon as the fact-check lookup does (or at once when it is off), so the model
 * can be given published fact-checks without waiting for the slower archive query.
 */
export function startLookups(
  input: CheckInput,
  settings: Settings,
  signal: AbortSignal,
  claims?: Promise<string[]>,
): { forPrompt: Promise<string>; all: Promise<PreRunLookups> } {
  // A search of an account's posts checks no claim and dates no page: there is nothing to look up.
  if (input.kind === 'page' && isAccountAskId(normalizeAsk(input.ask).id)) {
    return { forPrompt: Promise.resolve(''), all: Promise.resolve({ factChecks: [], pageCapture: undefined }) };
  }
  const l = settings.lookups;
  // One query from the content itself, plus one per extracted claim (first three) when a first pass ran.
  // The claims are a bonus: if listing them is slow, the content's own query goes out without them.
  const own = factCheckQuery(textOf(input));
  const queries: Promise<string[]> = claims ? withTimeout(claims, LOOKUP_BUDGET_MS.claims, []).then((cs) => [own, ...cs.slice(0, 3)]) : Promise.resolve([own]);
  const factChecks: Promise<Pick<PreRunLookups, 'factChecks'>> =
    l.factChecks && l.factCheckKey
      ? queries
          .then((qs) => Promise.all(Array.from(new Set(qs.filter(Boolean))).map((q) => searchFactChecks(q, l.factCheckKey, signal))))
          .then((lists) => {
            const seen = new Set<string>();
            const factChecks = lists.flat().filter((f) => (seen.has(f.url) ? false : (seen.add(f.url), true)));
            return { factChecks: factChecks.slice(0, 8) };
          })
          .catch(() => ({ factChecks: [] }))
      : Promise.resolve({ factChecks: [] });
  // A hanging fact-check request must not hold the result's evidence (or anything after it) forever.
  const factChecksBounded = withTimeout(factChecks, LOOKUP_BUDGET_MS.factChecks, { factChecks: [] });
  const page = archiveLookupUrl(pageUrlOf(input));
  const pageCapture: Promise<FirstCapture | undefined> =
    l.archive && page
      ? withTimeout(
          firstCapture(page, signal).catch(() => undefined),
          LOOKUP_BUDGET_MS.archive,
          undefined,
        )
      : Promise.resolve(undefined);
  const all = Promise.all([factChecksBounded, pageCapture]).then(([fc, pc]) => ({ ...fc, pageCapture: pc }));
  const forPrompt = factChecksBounded.then((fc) => lookupsForPrompt({ ...fc }));
  return { forPrompt, all };
}

/** Things to add once the sources are known: reputation of each outlet, dating of the original source. */
export interface SourceLookups {
  credibility: Record<string, Credibility>;
  mixNotes: string[];
  originalCapture?: FirstCapture;
}

export async function sourceLookups(
  sources: { url: string; domain: string }[],
  originalUrl: string | undefined,
  settings: Settings,
  signal: AbortSignal,
): Promise<SourceLookups> {
  const [ratings, originalCapture] = await Promise.all([sourceRatings(sources, originalUrl, settings), originalSourceCapture(originalUrl, settings, signal)]);
  return { ...ratings, originalCapture };
}

/** Outlet reputation from the list shipped with the extension: no network, so it is ready almost at once. */
export async function sourceRatings(
  sources: { url: string; domain: string }[],
  originalUrl: string | undefined,
  settings: Settings,
): Promise<Pick<SourceLookups, 'credibility' | 'mixNotes'>> {
  if (!settings.lookups.credibility) return { credibility: {}, mixNotes: [] };
  // Full URLs, not just domains: some ratings cover one section of a site (rollingstone.com/politics).
  const credibility = await rateDomains([...sources.map(ratingInput), ...(originalUrl ? [originalUrl] : [])]).catch(() => ({}));
  return { credibility, mixNotes: sourceMixNotes(sources, credibility) };
}

/** When the Wayback Machine first saw the original source: a network call that can take seconds. */
export function originalSourceCapture(originalUrl: string | undefined, settings: Settings, signal: AbortSignal): Promise<FirstCapture | undefined> {
  const url = archiveLookupUrl(originalUrl);
  if (!settings.lookups.archive || !url) return Promise.resolve(undefined);
  return withTimeout(
    firstCapture(url, signal).catch(() => undefined),
    LOOKUP_BUDGET_MS.archive,
    undefined,
  );
}

/** The deterministic facts the model should see, framed as data it did not produce. */
export function lookupsForPrompt(l: PreRunLookups): string {
  const lines: string[] = [];
  for (const f of l.factChecks.slice(0, 5))
    lines.push(`- ${f.publisher} rated "${f.claim}" as "${f.rating}"${f.reviewDate ? ` (${f.reviewDate.slice(0, 10)})` : ''}: ${f.url}`);
  if (l.pageCapture?.firstCaptured) lines.push(`- The page was first archived by the Wayback Machine on ${l.pageCapture.firstCaptured}.`);
  return lines.join('\n');
}

/** The result with the lookups folded in, as a new object (the original may already be in React state). */
export function attachLookups(result: CheckResult, pre: PreRunLookups, src: SourceLookups): CheckResult {
  return {
    ...result,
    factChecks: pre.factChecks.length ? pre.factChecks : undefined,
    pageCapture: pre.pageCapture,
    originalCapture: src.originalCapture,
    credibility: Object.keys(src.credibility).length ? src.credibility : undefined,
    mixNotes: src.mixNotes.length ? src.mixNotes : undefined,
  };
}
