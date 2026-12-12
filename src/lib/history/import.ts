import { z } from 'zod';
import { AskSchema, CheckInputSchema, type CheckInput } from '../messaging/protocol';
import { ClaimStatusSchema, ConfidenceSchema, TOPICS, VerdictKindSchema, type CheckResult } from '../pipeline/schema';
import { PROVIDER_IDS } from '../storage/settings';
import { isHttpUrl } from '../util/url';
import { WEB_MODE_VARIANTS } from '../webMode';
import {
  addImportedCheck,
  addImportedWebCheck,
  storedCheckFor,
  storedWebCheckFor,
  upgradeStoredCheck,
  type SnapshotInput,
  type StoredCheck,
  type StoredWebCheck,
} from './db';

/**
 * Reads a History export (`exportAll`, versions 1 and 2) back into History. The file is treated as
 * untrusted: every row is checked field by field and rebuilt, links that are not http(s) are dropped,
 * and a row that does not fit is skipped and counted rather than stopping the import.
 */

export interface ImportReport {
  /** Rows added to History (both kinds). */
  added: number;
  /** Rows whose id was already in History; the copy there is kept. */
  present: number;
  /** Rows that could not be read. */
  unreadable: number;
  /** Checks added without their saved page because the browser ran out of space. */
  withoutPage: number;
}

export class NotAnExportError extends Error {
  constructor() {
    super('This file is not a WhatsYourSource history export.');
  }
}

export async function importHistory(file: Blob, onProgress?: (r: ImportReport) => void): Promise<ImportReport> {
  const report: ImportReport = { added: 0, present: 0, unreadable: 0, withoutPage: 0 };
  let first = true;
  let rows = 0;
  for await (const e of exportEntries(blobText(file))) {
    // The version comes first in every export; anything else is some other JSON file, and nothing is written.
    if (first && (e.key !== 'version' || (e.value !== 1 && e.value !== 2))) throw new NotAnExportError();
    first = false;
    if (e.key !== 'checks' && e.key !== 'web') continue;
    if (e.unreadable) {
      report.unreadable++;
    } else if (e.key === 'checks') {
      const row = parseImportedCheck(e.value);
      if (!row) report.unreadable++;
      else {
        const r = await addImportedCheck(row.check, row.snapshot);
        if (r === 'present') report.present++;
        else report.added++;
        if (r === 'added-without-page') report.withoutPage++;
      }
    } else {
      const web = parseImportedWebCheck(e.value);
      if (!web) report.unreadable++;
      else if ((await addImportedWebCheck(web)) === 'present') report.present++;
      else report.added++;
    }
    if (++rows % 25 === 0) onProgress?.({ ...report });
  }
  if (first) throw new NotAnExportError();
  return report;
}

// ---- Reading the file a piece at a time -------------------------------------------------------

const CHUNK = 1 << 20;

/** The file as text, a megabyte at a time (a multi-byte character cut by a chunk edge is joined up). */
async function* blobText(blob: Blob): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  for (let at = 0; at < blob.size; at += CHUNK) yield decoder.decode(await bytesOf(blob.slice(at, at + CHUNK)), { stream: true });
  const tail = decoder.decode();
  if (tail) yield tail;
}

function bytesOf(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer();
  // jsdom's Blob (the unit tests) has no arrayBuffer().
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result as ArrayBuffer);
    fr.onerror = () => reject(fr.error ?? new Error('The file could not be read.'));
    fr.readAsArrayBuffer(blob);
  });
}

export type ExportEntry = { key: string; value: unknown; unreadable?: false } | { key: string; value?: undefined; unreadable: true };

/**
 * The members of the file's top-level object, in order: a scalar member as one entry, and each element
 * of an array member as its own entry under the array's name. Only the element being read is held as
 * text, so a history larger than the browser's longest string (a 5 GB snapshot cap allows that) can
 * still be imported. An element that is not valid JSON is reported as unreadable and reading goes on;
 * a file that is not a JSON object at all throws.
 */
export async function* exportEntries(chunks: AsyncIterable<string>): AsyncGenerator<ExportEntry> {
  let depth = 0;
  let inString = false;
  let escaped = false;
  // At depth 1, between members: the next string is a member name.
  let expectKey = false;
  let key = '';
  // Inside an array member: its elements are the entries.
  let arrayKey: string | null = null;
  // The text being read (a member name, or a value) and the depth its parent container is at.
  let parts: string[] | null = null;
  let partStart = 0;
  let readingKey = false;
  let captureDepth = 0;
  let started = false;

  const begin = (i: number, asKey: boolean) => {
    parts = [];
    partStart = i;
    readingKey = asKey;
    captureDepth = depth;
  };
  const end = (s: string, endExclusive: number): string => {
    const text = parts!.join('') + s.slice(partStart, endExclusive);
    parts = null;
    return text;
  };
  const entry = (text: string): ExportEntry => {
    const name = arrayKey ?? key;
    try {
      return { key: name, value: JSON.parse(text) as unknown };
    } catch {
      return { key: name, unreadable: true };
    }
  };
  const atValueStart = () => parts === null && ((depth === 1 && !expectKey) || (depth === 2 && arrayKey !== null));
  const STRING_END = /["\\]/g;

  for await (const s of chunks) {
    let i = 0;
    while (i < s.length) {
      if (inString) {
        if (escaped) {
          escaped = false;
          i++;
          continue;
        }
        STRING_END.lastIndex = i;
        const m = STRING_END.exec(s);
        if (!m) {
          i = s.length;
          break;
        }
        i = m.index;
        if (s[i] === '\\') escaped = true;
        else inString = false;
        i++;
        continue;
      }
      const c = s[i]!;
      if (!started) {
        if (c === '\uFEFF' || /\s/.test(c)) {
          i++;
          continue;
        }
        if (c !== '{') throw new NotAnExportError();
        started = true;
        depth = 1;
        expectKey = true;
        i++;
        continue;
      }
      switch (c) {
        case '"':
          if (parts === null && depth === 1 && expectKey) begin(i, true);
          else if (atValueStart()) begin(i, false);
          inString = true;
          break;
        case '{':
        case '[':
          if (depth === 1 && c === '[' && atValueStart()) {
            arrayKey = key;
          } else if (atValueStart()) {
            begin(i, false);
          }
          depth++;
          break;
        case '}':
        case ']': {
          // A scalar ends where its parent container closes.
          if (parts !== null && !readingKey && depth === captureDepth) yield entry(end(s, i));
          depth--;
          // A container value ends with its own closing bracket.
          if (parts !== null && !readingKey && depth === captureDepth) yield entry(end(s, i + 1));
          if (depth === 1 && arrayKey !== null) arrayKey = null;
          break;
        }
        case ',':
          if (parts !== null && !readingKey && depth === captureDepth) yield entry(end(s, i));
          if (depth === 1) expectKey = true;
          break;
        case ':':
          if (parts !== null && readingKey && depth === 1) {
            key = String(JSON.parse(end(s, i).trim()));
            expectKey = false;
          }
          break;
        default:
          if (!/\s/.test(c) && atValueStart()) begin(i, false);
      }
      i++;
    }
    if (parts !== null) {
      (parts as string[]).push(s.slice(partStart));
      partStart = 0;
    }
  }
  if (!started || depth !== 0) throw new NotAnExportError();
}

// ---- Checking each row ------------------------------------------------------------------------

const TEXT = 200_000;
const SHORT = 2_000;
/** The capture script stops at 1.5 MB of HTML; an older or edited file gets some room. */
const MAX_SNAPSHOT_HTML = 4_000_000;

const str = (max = SHORT) => z.string().max(max);
const optStr = (max = SHORT) => z.string().max(max).optional().catch(undefined);
const link = z.string().max(4096).refine(isHttpUrl);
const num = z.number();
/** An optional field that does not fit is dropped; the rest of the row stays. */
const opt = <T extends z.ZodType>(t: T) => t.optional().catch(undefined);
/** A list keeps the items that fit and drops the others. */
const listOf = <T extends z.ZodType>(item: T, max = 500) =>
  z
    .array(z.unknown())
    .max(max * 4)
    .catch([])
    .transform((xs) =>
      xs
        .flatMap((x) => {
          const r = item.safeParse(x);
          return r.success ? [r.data] : [];
        })
        .slice(0, max),
    );

const ProviderSchema = z.object({ id: z.enum(PROVIDER_IDS), label: str(), model: str() });
const UsageSchema = z.object({ inputTokens: opt(num), outputTokens: opt(num), searches: opt(num), estUsd: opt(num) });
const CaptureSchema = z.object({ url: link, firstCaptured: z.string().max(100).nullable(), archiveUrl: opt(link) });

const ResultSchema = z.object({
  id: str(200).min(1),
  createdAt: num.positive(),
  provider: ProviderSchema,
  narrative: str(TEXT),
  verdict: z.object({ label: str(), kind: VerdictKindSchema, confidence: ConfidenceSchema, summary: str(TEXT) }),
  originalSource: opt(z.object({ title: str(), url: opt(link), publisher: optStr(), date: optStr(), how: optStr(TEXT), sourceId: opt(z.number().int()) })),
  claims: listOf(z.object({ text: str(TEXT), status: ClaimStatusSchema, note: str(TEXT), sourceIds: listOf(z.number().int(), 100) })),
  sources: listOf(z.object({ id: z.number().int(), title: str(), url: link, domain: str(), date: optStr(), verified: z.boolean() })),
  searchQueries: listOf(str(), 100),
  searchSuggestionsHtml: optStr(TEXT),
  usage: opt(UsageSchema),
  notes: optStr(TEXT),
  provenance: opt(
    z.object({
      needsAccessHost: optStr(),
      c2pa: opt(z.object({ present: z.boolean(), summary: optStr(TEXT) })),
      exif: opt(z.record(z.string().max(200), str())),
      aiHints: opt(listOf(str(), 50)),
      phash: optStr(),
      width: opt(num),
      height: opt(num),
      mime: optStr(),
      bytes: opt(num),
      metadataUnread: optStr(),
    }),
  ),
  title: optStr(),
  topic: opt(z.enum(TOPICS)),
  timeline: opt(listOf(z.object({ date: optStr(), event: str(TEXT), sourceId: opt(z.number().int()) }))),
  evidence: opt(z.object({ for: listOf(str(TEXT), 50), against: listOf(str(TEXT), 50) })),
  missingContext: optStr(TEXT),
  wouldChange: optStr(TEXT),
  factChecks: opt(
    listOf(
      z.object({
        claim: str(TEXT),
        claimant: optStr(),
        claimDate: optStr(),
        publisher: str(),
        publisherSite: optStr(),
        url: link,
        title: optStr(),
        rating: str(),
        reviewDate: optStr(),
      }),
    ),
  ),
  pageCapture: opt(CaptureSchema),
  originalCapture: opt(CaptureSchema),
  credibility: opt(
    z.record(
      z.string().max(300),
      z.object({
        name: str(),
        status: z.enum(['reliable', 'no-consensus', 'unreliable', 'deprecated', 'blacklisted', 'mixed']),
        statusLabel: str(),
        summary: str(TEXT),
      }),
    ),
  ),
  mixNotes: opt(listOf(str(TEXT), 50)),
  degraded: opt(z.boolean()),
  truncated: opt(z.boolean()),
  followUps: opt(
    listOf(
      z.object({
        id: str(200),
        createdAt: num,
        question: str(TEXT),
        answer: str(TEXT),
        provider: ProviderSchema,
        sources: listOf(z.object({ title: str(), url: link, domain: str() }), 50),
        usage: opt(UsageSchema),
      }),
      100,
    ),
  ),
});

const SnapshotSchema = z.object({
  url: link,
  title: str(),
  html: z.string().max(MAX_SNAPSHOT_HTML),
  capturedAt: num.positive(),
  highlight: optStr(TEXT),
});

/**
 * The checked content, as the extension's own messages are checked. A question that this version
 * does not know (from a newer one) is dropped: the row stays, shown as a fact-check.
 */
function importedInput(raw: unknown): CheckInput | null {
  if (!raw || typeof raw !== 'object') return null;
  const { ask: rawAsk, ...rest } = raw as Record<string, unknown>;
  const parsed = CheckInputSchema.safeParse(rest);
  if (!parsed.success) return null;
  // The page a check came from is always a web page (or none, for pasted text); the views link to it.
  const webOnly = (u: string) => (isHttpUrl(u) ? u : '');
  const d = parsed.data;
  const input: CheckInput = d.kind === 'page' ? { ...d, url: webOnly(d.url) } : { ...d, pageUrl: webOnly(d.pageUrl) };
  const ask = AskSchema.safeParse(rawAsk);
  return ask.success ? { ...input, ask: ask.data } : input;
}

const note = (v: unknown) => (typeof v === 'string' ? v.slice(0, 20_000) : '');

export function parseImportedCheck(raw: unknown): { check: StoredCheck; snapshot: SnapshotInput | null } | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Partial<StoredCheck> & { snapshot?: unknown };
  if (!row.result || typeof row.result !== 'object') return null;
  let upgraded: StoredCheck;
  try {
    // Exports from older versions lack fields added since; the same upgrade a saved row gets fills them.
    upgraded = upgradeStoredCheck({ ...row, note: note(row.note) } as StoredCheck);
  } catch {
    return null;
  }
  const result = ResultSchema.safeParse(upgraded.result);
  const input = importedInput(upgraded.result.input);
  if (!result.success || !input) return null;
  const snap = SnapshotSchema.safeParse(row.snapshot);
  const checked: CheckResult = { ...(result.data as Omit<CheckResult, 'input' | 'rawText'>), input, rawText: '' };
  return { check: storedCheckFor(checked, upgraded.note, snap.success), snapshot: snap.success ? snap.data : null };
}

const WebRowSchema = z.object({
  id: str(200).min(1),
  createdAt: num.positive(),
  variant: z.enum(WEB_MODE_VARIANTS),
  copied: opt(z.boolean()),
});

export function parseImportedWebCheck(raw: unknown): StoredWebCheck | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = WebRowSchema.safeParse(raw);
  const input = importedInput((raw as { input?: unknown }).input);
  if (!row.success || !input) return null;
  return storedWebCheckFor(
    input,
    { variant: row.data.variant, copied: row.data.copied },
    { id: row.data.id, createdAt: row.data.createdAt, note: note((raw as { note?: unknown }).note) },
  );
}
