import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { askLabel, normalizeAsk, type Ask } from '../pipeline/question';
import { INLINE_IMAGE_SENTINEL } from '../messaging/limits';
import type { CheckInput } from '../messaging/protocol';
import type { ProviderId } from '../storage/settings';
import type { CheckResult, FollowUp, VerdictKind } from '../pipeline/schema';
import { domainOf, stripTracking, truncate } from '../util/url';
import { webModeName, type WebModeVariant } from '../webMode';
import type { WebOpened } from '../webTab';

/**
 * History lives in IndexedDB (storage.local is too small for page snapshots).
 * Three stores: `checks` (the result card) and `snapshots` (the page as it was), keyed by check id,
 * so a snapshot can be evicted to free space while the result stays; and `web`, the checks opened on
 * a web page (Google AI Mode, claude.ai, Gemini), whose answers stay on that site.
 */
export interface StoredCheck {
  id: string;
  createdAt: number;
  kind: CheckInput['kind'];
  /** Short human title: the quote, the image URL, the page title. */
  title: string;
  site: string;
  verdictLabel: string;
  verdictKind: VerdictKind;
  /** Display label of the provider that ran the check (the result holds the id and model too). */
  providerLabel: string;
  model: string;
  hasSnapshot: boolean;
  note: string;
  result: CheckResult;
}

export interface StoredSnapshot {
  checkId: string;
  url: string;
  title: string;
  /** Sanitized main-content HTML (Readability + DOMPurify, run by `snapshot-capture.js` injected into the checked tab). */
  html: string;
  capturedAt: number;
  /** The checked text, so the detail view can mark it. */
  highlight?: string;
  bytes: number;
  /** Visible-area screenshot (JPEG), when the browser let us take one. */
  screenshot?: Blob;
}

export type SnapshotInput = Omit<StoredSnapshot, 'checkId' | 'bytes'>;

/**
 * A check opened on the web: what was checked, the question, where it went and when. The answer is on
 * that site and is never read back (that would mean scripting signed-in pages of Google or Anthropic).
 */
export interface StoredWebCheck {
  source: 'web';
  id: string;
  createdAt: number;
  kind: CheckInput['kind'];
  title: string;
  site: string;
  note: string;
  /** The checked content, with the question that was sent on `input.ask`. */
  input: CheckInput;
  /** Where it opened (Google AI Mode instead of Gemini when Gemini access was off). */
  variant: WebModeVariant;
  /** Gemini opened without access: the question was copied for the user to paste. */
  copied?: boolean;
}

/** One row of History: a check answered here, or one opened on the web. */
export type HistoryEntry = StoredCheck | StoredWebCheck;

export function isWebCheck(e: HistoryEntry): e is StoredWebCheck {
  return (e as Partial<StoredWebCheck>).source === 'web';
}

interface WysDB extends DBSchema {
  checks: { key: string; value: StoredCheck; indexes: { 'by-created': number } };
  snapshots: { key: string; value: StoredSnapshot; indexes: { 'by-bytes': number; 'by-captured': number } };
  web: { key: string; value: StoredWebCheck; indexes: { 'by-created': number } };
}

let dbPromise: Promise<IDBPDatabase<WysDB>> | null = null;

function getDb(): Promise<IDBPDatabase<WysDB>> {
  dbPromise ??= openDB<WysDB>('whatsyoursource', 4, {
    upgrade(db, oldVersion, _newVersion, tx) {
      if (oldVersion < 1) {
        const checks = db.createObjectStore('checks', { keyPath: 'id' });
        checks.createIndex('by-created', 'createdAt');
        db.createObjectStore('snapshots', { keyPath: 'checkId' });
      }
      if (oldVersion < 2) {
        // Byte totals come from this index's keys, so the stats never deserialise a snapshot.
        tx.objectStore('snapshots').createIndex('by-bytes', 'bytes');
      }
      if (oldVersion < 3) {
        // The cap finds the oldest snapshots from this index's keys instead of reading every check row.
        tx.objectStore('snapshots').createIndex('by-captured', 'capturedAt');
      }
      if (oldVersion < 4) {
        db.createObjectStore('web', { keyPath: 'id' }).createIndex('by-created', 'createdAt');
      }
    },
  }).catch((e: unknown) => {
    // A failed open (disk full, a transient backing-store error) must not be cached for the page's life.
    dbPromise = null;
    throw e;
  });
  return dbPromise;
}

/** For tests: drop the cached connection so a fresh fake DB can be used. */
export function resetDbForTests() {
  dbPromise = null;
}

function summarizeInput(input: CheckInput): { title: string; site: string } {
  switch (input.kind) {
    case 'text':
      return { title: truncate(input.text.replace(/\s+/g, ' ').trim(), 140), site: domainOf(input.pageUrl) };
    case 'image':
      return { title: input.alt ? truncate(input.alt, 140) : `Image on ${domainOf(input.pageUrl)}`, site: domainOf(input.pageUrl) };
    case 'page':
      return { title: input.title ? truncate(input.title, 140) : input.url, site: domainOf(input.url) };
    case 'post':
      return { title: `${input.author ? `${input.author}: ` : ''}${truncate(input.text.replace(/\s+/g, ' ').trim(), 120)}`, site: input.site };
  }
}

/** The History row for a result (saving it, or importing it). */
export function storedCheckFor(result: CheckResult, note = '', hasSnapshot = false): StoredCheck {
  const { title, site } = summarizeInput(result.input);
  return {
    id: result.id,
    createdAt: result.createdAt,
    kind: result.input.kind,
    title,
    site,
    verdictLabel: result.verdict.label,
    verdictKind: result.verdict.kind,
    providerLabel: result.provider.label,
    model: result.provider.model,
    hasSnapshot,
    note,
    result: forHistory(result),
  };
}

export async function saveCheck(result: CheckResult, snapshot?: SnapshotInput | null): Promise<StoredCheck> {
  const db = await getDb();
  const check = storedCheckFor(result, '', !!snapshot);
  try {
    const tx = db.transaction(['checks', 'snapshots'], 'readwrite');
    await tx.objectStore('checks').put(check);
    if (snapshot) {
      const bytes = snapshot.html.length * 2 + (snapshot.screenshot?.size ?? 0);
      await tx.objectStore('snapshots').put({ ...snapshot, checkId: result.id, bytes });
    }
    await tx.done;
    return check;
  } catch (e) {
    // Out of space: the page copy is the large part, so the check is kept without it rather than lost.
    if (!snapshot || !isQuotaError(e)) throw e;
    const bare = { ...check, hasSnapshot: false };
    await db.put('checks', bare);
    return bare;
  }
}

/** Inline (`data:`) image addresses longer than this are not kept in a history row. */
const MAX_STORED_INLINE_IMAGE = 2048;

/**
 * The result as a history row keeps it. The model's raw reply is never read back, and an inline image
 * can be over a megabyte held outside the snapshot cap and stats; Re-check finds the image on the page
 * again through the sentinel, as for an image too large to hand over.
 */
function forHistory(result: CheckResult): CheckResult {
  return { ...result, rawText: '', input: inputForHistory(result.input) };
}

function inputForHistory(input: CheckInput): CheckInput {
  if (input.kind === 'image' && input.srcUrl.startsWith('data:') && input.srcUrl.length > MAX_STORED_INLINE_IMAGE)
    return { ...input, srcUrl: INLINE_IMAGE_SENTINEL };
  return input;
}

/**
 * Records a check that was opened on the web. `fallbackAsk` is the question the web page was sent when
 * the input carried none (the default from Settings), so Open again asks the same thing.
 */
export async function saveWebCheck(input: CheckInput, opened: WebOpened, fallbackAsk?: Ask, now = Date.now()): Promise<StoredWebCheck> {
  const ask = input.ask ?? fallbackAsk;
  const web = storedWebCheckFor(ask ? { ...input, ask } : input, opened, { id: crypto.randomUUID(), createdAt: now, note: '' });
  await (await getDb()).put('web', web);
  return web;
}

/** The History row for a web check (recording it, or importing it). */
export function storedWebCheckFor(input: CheckInput, opened: WebOpened, row: { id: string; createdAt: number; note: string }): StoredWebCheck {
  const kept = inputForHistory(input);
  return {
    source: 'web',
    ...row,
    kind: kept.kind,
    ...summarizeInput(kept),
    input: kept,
    variant: opened.variant,
    ...(opened.copied ? { copied: true } : {}),
  };
}

/** A write refused for lack of space (the error itself, or the transaction it aborted). */
export function isQuotaError(e: unknown): boolean {
  const named = (x: unknown) => (x instanceof Error || x instanceof DOMException ? x.name === 'QuotaExceededError' : false);
  return named(e) || named((e as { target?: { error?: unknown } } | null)?.target?.error) || /quota/i.test(e instanceof Error ? e.message : '');
}

export interface ListOptions {
  query?: string;
  kind?: CheckInput['kind'] | 'all';
  withSnapshot?: boolean;
  limit?: number;
  /** Only checks created strictly before this timestamp: the paging cursor. */
  before?: number;
  /** With `before`: also the checks created at exactly that timestamp whose id sorts below this one (an exact cursor for exports). */
  beforeId?: string;
}

export async function listChecks(opts: ListOptions = {}): Promise<StoredCheck[]> {
  const q = (opts.query ?? '').trim().toLowerCase();
  return newestFirst('checks', opts, (raw) => {
    const c = upgradeStoredCheck(raw);
    const kindOk = !opts.kind || opts.kind === 'all' || c.kind === opts.kind;
    const snapOk = !opts.withSnapshot || c.hasSnapshot;
    const textOk =
      !q ||
      c.title.toLowerCase().includes(q) ||
      (c.result.title ?? '').toLowerCase().includes(q) ||
      (c.result.topic ?? '').toLowerCase().includes(q) ||
      askMatches(c.result.input, q) ||
      c.site.toLowerCase().includes(q) ||
      c.verdictLabel.toLowerCase().includes(q) ||
      c.note.toLowerCase().includes(q) ||
      c.result.narrative.toLowerCase().includes(q) ||
      c.result.sources.some((s) => s.domain.includes(q) || s.title.toLowerCase().includes(q)) ||
      (c.result.originalSource?.title ?? '').toLowerCase().includes(q) ||
      (c.result.originalSource?.publisher ?? '').toLowerCase().includes(q);
    return kindOk && snapOk && textOk ? c : null;
  });
}

/** The checks opened on the web, newest first. None has a saved page, so `withSnapshot` lists none. */
export async function listWebChecks(opts: ListOptions = {}): Promise<StoredWebCheck[]> {
  if (opts.withSnapshot) return [];
  const q = (opts.query ?? '').trim().toLowerCase();
  return newestFirst('web', opts, (w) => {
    const kindOk = !opts.kind || opts.kind === 'all' || w.kind === opts.kind;
    const textOk =
      !q ||
      w.title.toLowerCase().includes(q) ||
      w.site.toLowerCase().includes(q) ||
      w.note.toLowerCase().includes(q) ||
      askMatches(w.input, q) ||
      webModeName(w.variant).toLowerCase().includes(q);
    return kindOk && textOk ? w : null;
  });
}

/**
 * Both kinds of History row, newest first. Each store is read up to `limit` from the same (time, id)
 * cursor and the two are merged: ids are unique across both, so the cursor stays exact.
 */
export async function listEntries(opts: ListOptions = {}): Promise<HistoryEntry[]> {
  const [checks, web] = await Promise.all([listChecks(opts), listWebChecks(opts)]);
  return [...checks, ...web].sort(newerFirst).slice(0, opts.limit ?? DEFAULT_LIMIT);
}

const DEFAULT_LIMIT = 500;
const newerFirst = (a: HistoryEntry, b: HistoryEntry) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);

/** The question, when it was not the ordinary fact-check ("fact" must not match every row). */
function askMatches(input: CheckInput, q: string): boolean {
  return (normalizeAsk(input.ask).id !== 'factcheck' && askLabel(input.ask).toLowerCase().includes(q)) || (input.ask?.custom ?? '').toLowerCase().includes(q);
}

/** Rows of one store, newest first from the cursor in `opts`, that `keep` maps to a value (null skips the row). */
async function newestFirst<S extends 'checks' | 'web', T>(store: S, opts: ListOptions, keep: (row: WysDB[S]['value']) => T | null): Promise<T[]> {
  const db = await getDb();
  const out: T[] = [];
  const limit = opts.limit ?? DEFAULT_LIMIT;
  // Within one timestamp a backwards cursor visits ids in descending order, so (time, id) is an exact position.
  const range = opts.before != null ? IDBKeyRange.upperBound(opts.before, opts.beforeId == null) : null;
  let cursor = await db.transaction(store).store.index('by-created').openCursor(range, 'prev');
  while (cursor && out.length < limit) {
    const row = cursor.value;
    if (!(opts.beforeId != null && row.createdAt === opts.before && row.id >= opts.beforeId)) {
      const v = keep(row);
      if (v !== null) out.push(v);
    }
    cursor = await cursor.continue();
  }
  return out;
}

/**
 * Every row a lister returns, newest first, a page at a time: the heap holds one page however long
 * the history is. Exports use this. The cursor is (time, id), so rows that share a timestamp are
 * neither skipped nor repeated at a page boundary.
 */
async function* paged<T extends { createdAt: number; id: string }>(
  list: (o: ListOptions) => Promise<T[]>,
  opts: ListOptions,
  pageSize: number,
): AsyncGenerator<T> {
  let before: number | undefined;
  let beforeId: string | undefined;
  for (;;) {
    const page = await list({ ...opts, limit: pageSize, before, beforeId });
    yield* page;
    if (page.length < pageSize) return;
    const last = page[page.length - 1]!;
    before = last.createdAt;
    beforeId = last.id;
  }
}

type PagedOptions = Omit<ListOptions, 'limit' | 'before' | 'beforeId'>;

/** Every check answered here that matches the filters, newest first, a page at a time. */
export function eachCheck(opts: PagedOptions = {}, pageSize = 200): AsyncGenerator<StoredCheck> {
  return paged(listChecks, opts, pageSize);
}

/** Every History row (both kinds) that matches the filters, newest first, a page at a time. */
export function eachEntry(opts: PagedOptions = {}, pageSize = 200): AsyncGenerator<HistoryEntry> {
  return paged(listEntries, opts, pageSize);
}

export async function getCheck(id: string): Promise<StoredCheck | undefined> {
  const c = await (await getDb()).get('checks', id);
  return c ? upgradeStoredCheck(c) : undefined;
}

export async function getEntry(id: string): Promise<HistoryEntry | undefined> {
  return (await getCheck(id)) ?? (await (await getDb()).get('web', id));
}

/** Rows written before the result carried a provider id only have the label; guess the id from it. */
function providerIdFromLabel(label: string): ProviderId {
  if (/gemini|google/i.test(label)) return 'gemini';
  if (/claude|anthropic/i.test(label)) return 'anthropic';
  return 'openai-compat';
}

/** Rows written by older builds may lack fields added since; fill them so views never dereference undefined. */
export function upgradeStoredCheck(c: StoredCheck): StoredCheck {
  const legacy = c as StoredCheck & { provider?: string };
  if (!c.providerLabel && legacy.provider) c = { ...c, providerLabel: legacy.provider };
  const r = c.result;
  const input = r.input as CheckInput & { images?: string[]; links?: string[] };
  return {
    ...c,
    note: c.note ?? '',
    title: c.title ?? '',
    site: c.site ?? '',
    verdictLabel: c.verdictLabel ?? r.verdict?.label ?? '',
    verdictKind: c.verdictKind ?? r.verdict?.kind ?? 'unverified',
    result: {
      ...r,
      narrative: r.narrative ?? '',
      rawText: r.rawText ?? '',
      claims: r.claims ?? [],
      // Checks saved before 1.3.0 kept links as the search returned them; every reader gets them without trackers.
      sources: (r.sources ?? []).map((s) => ({ ...s, url: stripTracking(s.url) })),
      ...(r.originalSource?.url ? { originalSource: { ...r.originalSource, url: stripTracking(r.originalSource.url) } } : {}),
      ...(r.factChecks ? { factChecks: r.factChecks.map((f) => ({ ...f, url: stripTracking(f.url) })) } : {}),
      ...(r.followUps ? { followUps: r.followUps.map((f) => ({ ...f, sources: (f.sources ?? []).map((s) => ({ ...s, url: stripTracking(s.url) })) })) } : {}),
      searchQueries: r.searchQueries ?? [],
      verdict: r.verdict ?? { label: 'Assessment', kind: 'unverified', confidence: 'low', summary: '' },
      provider: r.provider ?? { id: providerIdFromLabel(c.providerLabel), label: c.providerLabel, model: c.model ?? '' },
      input: input.kind === 'post' ? { ...input, images: input.images ?? [], links: (input.links ?? []).map(stripTracking) } : input,
    },
  };
}

export async function getSnapshot(checkId: string): Promise<StoredSnapshot | undefined> {
  return (await getDb()).get('snapshots', checkId);
}

/** The note on either kind of History row. */
export async function setNote(id: string, note: string): Promise<void> {
  const db = await getDb();
  // One transaction: a read and a write in two would let a concurrent update be lost.
  const tx = db.transaction(['checks', 'web'], 'readwrite');
  const c = await tx.objectStore('checks').get(id);
  if (c) await tx.objectStore('checks').put({ ...c, note });
  else {
    const w = await tx.objectStore('web').get(id);
    if (w) await tx.objectStore('web').put({ ...w, note });
  }
  await tx.done;
}

/**
 * Replace the result of a check that is already saved (evidence that arrived after the first save).
 * The note and the snapshot flag are kept, and a row the user has deleted meanwhile stays deleted.
 */
export async function updateCheckResult(result: CheckResult): Promise<boolean> {
  const db = await getDb();
  const tx = db.transaction('checks', 'readwrite');
  const c = await tx.store.get(result.id);
  // Follow-ups are written by their own call; a result that does not carry them must not drop them.
  if (c) await tx.store.put({ ...c, result: { ...result, followUps: result.followUps ?? c.result.followUps } });
  await tx.done;
  return !!c;
}

/**
 * Add a follow-up to a saved check. A thread already holding `max` is left as it is (the panel refuses
 * new questions at the cap; the first ones are never dropped). False when it was not added.
 */
export async function appendFollowUp(checkId: string, followUp: FollowUp, max = 30): Promise<boolean> {
  const db = await getDb();
  const tx = db.transaction('checks', 'readwrite');
  const c = await tx.store.get(checkId);
  const room = !!c && (c.result.followUps?.length ?? 0) < max;
  if (c && room) await tx.store.put({ ...c, result: { ...c.result, followUps: [...(c.result.followUps ?? []), followUp] } });
  await tx.done;
  return room;
}

/** Deletes either kind of History row (and a check's saved page). */
export async function deleteCheck(id: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['checks', 'snapshots', 'web'], 'readwrite');
  await tx.objectStore('checks').delete(id);
  await tx.objectStore('snapshots').delete(id);
  await tx.objectStore('web').delete(id);
  await tx.done;
}

export async function clearHistory(): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['checks', 'snapshots', 'web'], 'readwrite');
  await tx.objectStore('checks').clear();
  await tx.objectStore('snapshots').clear();
  await tx.objectStore('web').clear();
  await tx.done;
}

/** `checks` counts the checks answered here, `web` the ones opened on the web. */
export async function storageStats(): Promise<{ checks: number; web: number; snapshots: number; snapshotBytes: number }> {
  const db = await getDb();
  const checks = await db.count('checks');
  const web = await db.count('web');
  let snapshotBytes = 0;
  let snapshots = 0;
  // Key cursor over the bytes index: sums sizes without loading a single HTML string or screenshot.
  let cursor = await db.transaction('snapshots').store.index('by-bytes').openKeyCursor();
  while (cursor) {
    snapshots++;
    snapshotBytes += cursor.key;
    cursor = await cursor.continue();
  }
  return { checks, web, snapshots, snapshotBytes };
}

/**
 * Runs one at a time (two panels can finish checks together): a pass that read the total before the
 * other pass deleted anything would otherwise evict the same excess a second time.
 */
let capRun: Promise<unknown> = Promise.resolve();

/**
 * Drop the oldest snapshots (never the results) until snapshot storage fits under the cap.
 * IndexedDB auto-commits a transaction the moment control leaves it, so the cursor pass below only
 * collects ids; every other read and write happens afterwards in its own transaction. (fake-indexeddb
 * does not enforce this, so a unit test cannot catch an interleaved await; keep the passes separate.)
 */
export function enforceSnapshotCap(maxBytes: number): Promise<number> {
  const run = capRun.then(() => capPass(maxBytes));
  capRun = run.catch(() => undefined);
  return run;
}

async function capPass(maxBytes: number): Promise<number> {
  const db = await getDb();
  const { snapshotBytes } = await storageStats();
  if (snapshotBytes <= maxBytes) return 0;
  let excess = snapshotBytes - maxBytes;

  // Pass 1: snapshot ids, oldest capture first, from index keys only (one transaction, no foreign awaits).
  const candidates: string[] = [];
  let cursor = await db.transaction('snapshots').store.index('by-captured').openKeyCursor(null, 'next');
  while (cursor) {
    candidates.push(cursor.primaryKey);
    cursor = await cursor.continue();
  }

  // Pass 2: delete oldest first, one transaction each, counting only bytes actually deleted (a snapshot
  // already gone, removed by the user meanwhile, frees nothing here and must not count).
  let removed = 0;
  for (const id of candidates) {
    if (excess <= 0) break;
    const tx = db.transaction(['checks', 'snapshots'], 'readwrite');
    const snap = await tx.objectStore('snapshots').get(id);
    if (snap) {
      const c = await tx.objectStore('checks').get(id);
      if (c) await tx.objectStore('checks').put({ ...c, hasSnapshot: false });
      await tx.objectStore('snapshots').delete(id);
    }
    await tx.done;
    if (!snap) continue;
    excess -= snap.bytes;
    removed++;
  }
  return removed;
}

/**
 * Everything as one JSON file, built as Blob parts one row at a time so a large history never has to
 * exist as a single JavaScript string (engines cap strings at ~1 GB; a 5 GB snapshot cap can exceed it).
 * Version 2 added `web`, the checks opened on the web; `importHistory` reads both versions.
 */
export async function exportAll(): Promise<Blob> {
  const db = await getDb();
  // A page of rows at a time, each handed to a Blob at once: the heap holds one page, not the history.
  const parts: BlobPart[] = [`{"version":2,"exportedAt":${JSON.stringify(new Date().toISOString())},"checks":[`];
  let first = true;
  for await (const c of eachCheck()) {
    const s = await db.get('snapshots', c.id);
    let row: unknown = c;
    if (s) {
      const { screenshot: _drop, ...rest } = s;
      row = { ...c, snapshot: rest };
    }
    parts.push(new Blob([(first ? '' : ',') + JSON.stringify(row)]));
    first = false;
  }
  parts.push('],"web":[');
  first = true;
  for await (const w of paged(listWebChecks, {}, 200)) {
    parts.push(new Blob([(first ? '' : ',') + JSON.stringify(w)]));
    first = false;
  }
  parts.push(']}');
  return new Blob(parts, { type: 'application/json' });
}

/**
 * Adds a check read from an export file, unless a row with its id is already saved (that one, and its
 * note, are kept). Out of space, the check is kept without its saved page, as in `saveCheck`.
 */
export async function addImportedCheck(check: StoredCheck, snapshot: SnapshotInput | null): Promise<'present' | 'added' | 'added-without-page'> {
  const db = await getDb();
  const put = async (withPage: boolean) => {
    const tx = db.transaction(['checks', 'snapshots'], 'readwrite');
    if (await tx.objectStore('checks').get(check.id)) {
      await tx.done;
      return false;
    }
    await tx.objectStore('checks').put({ ...check, hasSnapshot: withPage });
    if (withPage && snapshot) await tx.objectStore('snapshots').put({ ...snapshot, checkId: check.id, bytes: snapshot.html.length * 2 });
    await tx.done;
    return true;
  };
  try {
    return (await put(!!snapshot)) ? 'added' : 'present';
  } catch (e) {
    if (!snapshot || !isQuotaError(e)) throw e;
    return (await put(false)) ? 'added-without-page' : 'present';
  }
}

/** Adds a web check read from an export file, unless one with its id is already saved. */
export async function addImportedWebCheck(web: StoredWebCheck): Promise<'present' | 'added'> {
  const tx = (await getDb()).transaction('web', 'readwrite');
  const there = !!(await tx.store.get(web.id));
  if (!there) await tx.store.put(web);
  await tx.done;
  return there ? 'present' : 'added';
}
