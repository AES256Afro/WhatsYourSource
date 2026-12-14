import { LIMITS } from '../messaging/limits';
import type { AccountPost } from '../messaging/protocol';
import type { RawSource } from '../providers/types';
import { domainOf, isHttpUrl, normalizeUrl, stripTracking } from '../util/url';
import type { Claim, FoundPost, ModelResult, OriginalSource, Source, TimelineEvent } from './schema';

/**
 * Sources shown to the user = what the search machinery actually touched (verified) + what the
 * model listed. A model-listed URL on a domain the search machinery also touched is linked through
 * the verified entry (its redirect always resolves); a model-listed URL on an unknown domain is
 * kept but flagged unverified, and the UI renders it without a live link.
 */
export function buildSources(model: ModelResult | null, raw: RawSource[]): Source[] {
  const out: Source[] = [];
  const byNorm = new Map<string, Source>();
  const byDomain = new Map<string, Source>();
  let nextId = 1;

  for (const r of raw) {
    if (!r.url || !isHttpUrl(r.url)) continue;
    // Every link the user sees, stores or exports is free of tracking; identity is computed on the clean form.
    const url = stripTracking(r.url);
    const norm = normalizeUrl(url);
    if (byNorm.has(norm)) continue;
    const s: Source = {
      id: nextId++,
      title: cleanTitle(r.title, r.domain),
      url,
      domain: r.domain || domainOf(url),
      // Every raw source came from the search/grounding machinery; only model-named pages (below) are unverified.
      verified: true,
    };
    out.push(s);
    byNorm.set(norm, s);
    if (!byDomain.has(s.domain)) byDomain.set(s.domain, s);
  }

  for (const raw of model?.sources ?? []) {
    if (!raw.url || !isHttpUrl(raw.url)) continue;
    const m = { ...raw, url: stripTracking(raw.url) };
    const norm = normalizeUrl(m.url);
    const existing = byNorm.get(norm);
    if (existing) {
      if (m.title && (!existing.title || existing.title === existing.domain)) existing.title = m.title;
      if (m.date && !existing.date) existing.date = m.date;
      continue;
    }
    const domain = domainOf(m.url);
    const sameDomain = byDomain.get(domain);
    if (sameDomain && (sameDomain.title === sameDomain.domain || !sameDomain.title)) {
      // The grounding chunk only knew the domain; the model knows the page. Keep the verified link.
      sameDomain.title = m.title || sameDomain.title;
      if (m.date && !sameDomain.date) sameDomain.date = m.date;
      byNorm.set(norm, sameDomain);
      continue;
    }
    const s: Source = {
      id: nextId++,
      title: m.title || domain,
      url: m.url,
      domain,
      date: m.date ?? undefined,
      verified: false,
    };
    out.push(s);
    byNorm.set(norm, s);
    if (!byDomain.has(domain)) byDomain.set(domain, s);
  }

  return out;
}

export function resolveClaims(model: ModelResult | null, sources: Source[]): Claim[] {
  if (!model) return [];
  return model.claims.map((c) => ({
    text: c.text,
    status: c.status,
    note: c.note,
    sourceIds: uniq(c.sourceUrls.map((u) => findSource(sources, u)?.id).filter((x): x is number => typeof x === 'number')),
  }));
}

export function resolveTimeline(model: ModelResult | null, sources: Source[]): TimelineEvent[] | undefined {
  const events = (model?.timeline ?? []).slice(0, 20).map((t) => ({
    date: t.date?.trim().slice(0, 60) || undefined,
    event: t.event.trim().slice(0, 400),
    sourceId: t.sourceUrl ? findSource(sources, t.sourceUrl)?.id : undefined,
  }));
  return events.length ? events : undefined;
}

/** How many of an account's posts an answer lists. */
export const MAX_FOUND_POSTS = 12;

/** Letters and digits only, so a post matches itself whatever the model did to its punctuation and spacing. */
const wordsOf = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * The posts an answer about an account lists. A post the extension itself read on the site (`read`)
 * is shown in the site's own words, with the address and date the page gave: the model only chose
 * it. Any other post is the model's account of what it found by search, so it keeps an address only
 * when the provider's search retrieved that page, and the panel says its wording is unconfirmed.
 */
export function resolvePosts(model: ModelResult | null, sources: Source[], read: readonly AccountPost[]): FoundPost[] | undefined {
  const listed = model?.posts ?? [];
  if (!listed.length) return undefined;
  const taken = new Set<AccountPost>();
  return listed.slice(0, MAX_FOUND_POSTS).map((p): FoundPost => {
    const url = p.url && isHttpUrl(p.url) ? normalizeUrl(p.url) : '';
    // The model may shorten a post with an ellipsis; its start is still the post's own.
    const start = wordsOf(p.text.split(/…|\.{3}/)[0] ?? '').slice(0, 60);
    const match = read.find(
      (r) => !taken.has(r) && ((!!url && !!r.permalink && normalizeUrl(r.permalink) === url) || (start.length >= 20 && wordsOf(r.text).includes(start))),
    );
    const note = p.note?.trim().slice(0, 400) || undefined;
    if (match) {
      taken.add(match);
      return { text: match.text, date: match.postedAt ?? (p.date?.trim().slice(0, 60) || undefined), url: match.permalink, note, read: true };
    }
    const source = p.url ? findSource(sources, p.url, { exact: true }) : undefined;
    return {
      text: p.text.trim().slice(0, LIMITS.accountPost),
      date: p.date?.trim().slice(0, 60) || undefined,
      url: source?.verified ? source.url : undefined,
      note,
      read: false,
    };
  });
}

export function resolveOriginal(model: ModelResult | null, sources: Source[]): OriginalSource | undefined {
  const o = model?.originalSource;
  if (!o || (!o.title && !o.url)) return undefined;
  // Exact page only: a same-domain grounding redirect would open a different article under this card.
  const match = o.url ? findSource(sources, o.url, { exact: true }) : undefined;
  return {
    title: o.title || match?.title || o.url || '',
    url: match?.url ?? (o.url && isHttpUrl(o.url) ? stripTracking(o.url) : undefined),
    publisher: o.publisher ?? undefined,
    date: o.date ?? undefined,
    how: o.how ?? undefined,
    sourceId: match?.id,
  };
}

function findSource(sources: Source[], url: string, opts: { exact?: boolean } = {}): Source | undefined {
  if (!url) return undefined;
  const norm = normalizeUrl(url);
  const exact = sources.find((s) => normalizeUrl(s.url) === norm);
  if (exact || opts.exact) return exact;
  return sources.find((s) => s.domain === domainOf(url) && s.verified) ?? sources.find((s) => s.domain === domainOf(url));
}

function cleanTitle(title: string | undefined, domain: string): string {
  const t = (title ?? '').trim();
  return t || domain;
}

function uniq<T>(xs: T[]): T[] {
  return Array.from(new Set(xs));
}
