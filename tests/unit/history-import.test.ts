import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import {
  clearHistory,
  eachEntry,
  exportAll,
  getCheck,
  getEntry,
  getSnapshot,
  isWebCheck,
  listEntries,
  resetDbForTests,
  saveCheck,
  saveWebCheck,
  setNote,
  storageStats,
} from '@/lib/history/db';
import { exportEntries, importHistory, NotAnExportError, parseImportedCheck, type ExportEntry } from '@/lib/history/import';
import type { CheckResult } from '@/lib/pipeline/schema';

function fakeResult(over: Partial<CheckResult> = {}): CheckResult {
  return {
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    input: {
      kind: 'text',
      text: 'The definition of insanity is doing the same thing',
      pageUrl: 'https://medium.com/@a/b',
      pageTitle: 'Why',
      ask: { id: 'factcheck' },
    },
    provider: { id: 'gemini', label: 'Google AI', model: 'gemini-3.8-flash' },
    narrative: 'Quote Investigator traced it.',
    verdict: { label: 'Misattributed', kind: 'misattributed', confidence: 'high', summary: 'Not Einstein.' },
    claims: [{ text: 'Einstein said it', status: 'disputed', note: 'no', sourceIds: [1] }],
    sources: [{ id: 1, title: 'QI', url: 'https://quoteinvestigator.com/x', domain: 'quoteinvestigator.com', verified: true }],
    searchQueries: ['q'],
    rawText: '',
    ...over,
  };
}

async function* pieces(text: string, size: number): AsyncGenerator<string> {
  for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size);
}

async function entries(text: string, size = text.length || 1): Promise<ExportEntry[]> {
  const out: ExportEntry[] = [];
  for await (const e of exportEntries(pieces(text, size))) out.push(e);
  return out;
}

function readText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader(); // jsdom's Blob has no .text()
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(new Error('read failed'));
    fr.readAsText(blob);
  });
}

const jsonFile = (v: unknown) => new Blob([JSON.stringify(v)], { type: 'application/json' });

describe('reading an export a piece at a time', () => {
  const doc = {
    version: 2,
    exportedAt: '2026-12-11T22:00:00.000Z',
    checks: [
      { id: 'a', text: 'quote "with" quotes, commas, ] and } and \\ backslash', nested: { list: [1, [2, { x: '}' }]] } },
      { id: 'b', text: 'émoji 🧭 and 中文', empty: [], obj: {} },
    ],
    web: [],
    extra: { ignored: [1, 2] },
    tail: null,
  };

  it('yields scalars, and each array element under its array name, whatever the chunk size', async () => {
    const want = [
      { key: 'version', value: 2 },
      { key: 'exportedAt', value: doc.exportedAt },
      { key: 'checks', value: doc.checks[0] },
      { key: 'checks', value: doc.checks[1] },
      { key: 'extra', value: doc.extra },
      { key: 'tail', value: null },
    ];
    for (const text of [JSON.stringify(doc), JSON.stringify(doc, null, 2), `\uFEFF ${JSON.stringify(doc)}\n`]) {
      for (const size of [1, 2, 3, 7, 64, text.length]) expect(await entries(text, size)).toEqual(want);
    }
  });

  it('reads scalar elements of an array too', async () => {
    expect(await entries('{"version":1,"checks":[1,"two",true,null]}', 3)).toEqual([
      { key: 'version', value: 1 },
      { key: 'checks', value: 1 },
      { key: 'checks', value: 'two' },
      { key: 'checks', value: true },
      { key: 'checks', value: null },
    ]);
  });

  it('reports an element that is not valid JSON and reads on', async () => {
    expect(await entries('{"version":1,"checks":[{"a":tru},{"b":2}]}')).toEqual([
      { key: 'version', value: 1 },
      { key: 'checks', unreadable: true },
      { key: 'checks', value: { b: 2 } },
    ]);
  });

  it('refuses a file that is not a JSON object, or is cut off', async () => {
    await expect(entries('[1,2]')).rejects.toBeInstanceOf(NotAnExportError);
    await expect(entries('')).rejects.toBeInstanceOf(NotAnExportError);
    await expect(entries('{"version":1,"checks":[{"a":1}')).rejects.toBeInstanceOf(NotAnExportError);
  });
});

describe('History with checks opened on the web', () => {
  beforeEach(() => {
    indexedDB = new IDBFactory();
    resetDbForTests();
  });

  it('records what was asked and where, lists both kinds newest first, and searches the web ones', async () => {
    const answered = await saveCheck(fakeResult({ createdAt: 1000 }));
    const web = await saveWebCheck({ kind: 'page', url: 'https://example.com/story', title: 'A story' }, { variant: 'claude' }, { id: 'explain' }, 2000);
    expect(web).toMatchObject({ source: 'web', kind: 'page', title: 'A story', site: 'example.com', variant: 'claude', note: '' });
    // The question the page was sent travels with the input, so Open again asks the same.
    expect(web.input.ask).toEqual({ id: 'explain' });
    expect((await listEntries()).map((e) => e.id)).toEqual([web.id, answered.id]);
    expect((await listEntries({ query: 'claude.ai' })).map((e) => e.id)).toEqual([web.id]);
    expect((await listEntries({ kind: 'text' })).map((e) => e.id)).toEqual([answered.id]);
    // None has a saved page.
    expect(await listEntries({ withSnapshot: true })).toEqual([]);
    await setNote(web.id, 'answer: it is real');
    const back = await getEntry(web.id);
    expect(back && isWebCheck(back) && back.note).toBe('answer: it is real');
    expect(await storageStats()).toMatchObject({ checks: 1, web: 1 });
  });

  it('pages through both stores exactly once when their rows share timestamps', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 7; i++) {
      ids.push((await saveCheck(fakeResult({ createdAt: 5000 }))).id);
      ids.push((await saveWebCheck({ kind: 'text', text: `web ${i}`, pageUrl: '', pageTitle: '' }, { variant: 'ai-mode' }, undefined, 5000)).id);
    }
    const seen: string[] = [];
    for await (const e of eachEntry({}, 3)) seen.push(e.id);
    expect(seen).toHaveLength(14);
    expect(new Set(seen)).toEqual(new Set(ids));
  });

  it('opens a version 3 database and adds the web store, keeping the checks', async () => {
    resetDbForTests();
    globalThis.indexedDB = new IDBFactory();
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('whatsyoursource', 3);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('checks', { keyPath: 'id' }).createIndex('by-created', 'createdAt');
        const snaps = db.createObjectStore('snapshots', { keyPath: 'checkId' });
        snaps.createIndex('by-bytes', 'bytes');
        snaps.createIndex('by-captured', 'capturedAt');
        const r = fakeResult({ id: 'kept', createdAt: 1 });
        req.transaction!.objectStore('checks').put({
          ...r,
          kind: 'text',
          title: 't',
          site: 's',
          verdictLabel: 'v',
          verdictKind: 'supported',
          providerLabel: 'p',
          model: 'm',
          hasSnapshot: false,
          note: '',
          result: r,
        });
      };
      req.onsuccess = () => {
        req.result.close();
        resolve();
      };
      req.onerror = () => reject(new Error(String(req.error)));
    });
    await saveWebCheck({ kind: 'text', text: 'x', pageUrl: '', pageTitle: '' }, { variant: 'gemini', copied: true });
    expect((await listEntries()).map((e) => (isWebCheck(e) ? `web:${String(e.copied)}` : e.id))).toEqual(['web:true', 'kept']);
  });
});

describe('importing an export', () => {
  beforeEach(() => {
    indexedDB = new IDBFactory();
    resetDbForTests();
  });

  it('restores checks, saved pages, notes and web checks, and adds nothing twice', async () => {
    const a = await saveCheck(fakeResult({ createdAt: 1000 }), {
      url: 'https://medium.com/@a/b',
      title: 'Why',
      html: '<p>hello</p>',
      capturedAt: 1000,
      highlight: 'hello',
    });
    const b = await saveCheck(fakeResult({ createdAt: 2000, input: { kind: 'page', url: 'https://example.com', title: 'Example' } }));
    const w = await saveWebCheck(
      { kind: 'text', text: 'Is this real?', pageUrl: 'https://x.com/p', pageTitle: 'Post' },
      { variant: 'ai-mode' },
      { id: 'factcheck' },
      3000,
    );
    await setNote(a.id, 'mine');
    await setNote(w.id, 'pasted answer');
    const file = await exportAll();
    const text = await readText(file);
    expect(JSON.parse(text)).toMatchObject({ version: 2, checks: [{ id: b.id }, { id: a.id }], web: [{ id: w.id }] });

    await clearHistory();
    expect(await importHistory(file)).toEqual({ added: 3, present: 0, unreadable: 0, withoutPage: 0 });
    expect((await listEntries()).map((e) => e.id)).toEqual([w.id, b.id, a.id]);
    expect((await getCheck(a.id))?.note).toBe('mine');
    expect((await getCheck(a.id))?.hasSnapshot).toBe(true);
    expect((await getSnapshot(a.id))?.html).toBe('<p>hello</p>');
    expect((await getSnapshot(a.id))?.bytes).toBe('<p>hello</p>'.length * 2);
    const web = await getEntry(w.id);
    expect(web && isWebCheck(web) ? [web.note, web.variant, web.input.ask] : null).toEqual(['pasted answer', 'ai-mode', { id: 'factcheck' }]);

    // Again: everything is already there, and a note changed since the export is not overwritten.
    await setNote(a.id, 'changed since');
    expect(await importHistory(file)).toEqual({ added: 0, present: 3, unreadable: 0, withoutPage: 0 });
    expect((await getCheck(a.id))?.note).toBe('changed since');
    expect(await storageStats()).toMatchObject({ checks: 2, web: 1, snapshots: 1 });
  });

  it('reads a version 1 file (no web checks) and counts rows it cannot use', async () => {
    const good = { id: 'g', note: '', result: fakeResult({ id: 'g', createdAt: 10 }) };
    const badVerdict = { id: 'v', result: fakeResult({ id: 'v', verdict: { label: 'x', kind: 'nonsense' as never, confidence: 'high', summary: '' } }) };
    const noInput = { id: 'n', result: { ...fakeResult({ id: 'n' }), input: { kind: 'video' } } };
    const r = await importHistory(jsonFile({ version: 1, exportedAt: 'x', checks: [good, badVerdict, noInput, 'not a row'] }));
    expect(r).toEqual({ added: 1, present: 0, unreadable: 3, withoutPage: 0 });
    expect((await listEntries()).map((e) => e.id)).toEqual(['g']);
  });

  it('writes nothing from a file that is not an export', async () => {
    await expect(importHistory(jsonFile({ checks: [{ id: 'g', result: fakeResult({ id: 'g' }) }] }))).rejects.toBeInstanceOf(NotAnExportError);
    await expect(importHistory(jsonFile({ version: 7, checks: [] }))).rejects.toBeInstanceOf(NotAnExportError);
    await expect(importHistory(new Blob(['not json']))).rejects.toBeInstanceOf(NotAnExportError);
    expect(await listEntries()).toEqual([]);
  });

  it('treats the file as untrusted: drops links that are not web addresses, unknown fields and unknown questions', () => {
    const r = fakeResult({
      id: 'u',
      input: { kind: 'text', text: 'quote', pageUrl: 'javascript:alert(1)', pageTitle: 't', ask: { id: 'no-such-question' as never } },
      sources: [
        { id: 1, title: 'ok', url: 'https://ok.example/a', domain: 'ok.example', verified: true },
        { id: 2, title: 'bad', url: 'javascript:alert(1)', domain: 'bad', verified: true },
      ],
      originalSource: { title: 'Origin', url: 'data:text/html,<script>1</script>', publisher: 'P' },
      timeline: 'not a list' as never,
      rawText: 'the raw reply',
    });
    const parsed = parseImportedCheck({
      id: 'u',
      note: 42,
      result: { ...r, injected: '<b>x</b>' },
      snapshot: { url: 'file:///etc/passwd', title: 't', html: '<p/>', capturedAt: 1 },
    });
    expect(parsed).not.toBeNull();
    const { check, snapshot } = parsed!;
    expect(check.result.sources.map((s) => s.url)).toEqual(['https://ok.example/a']);
    expect(check.result.originalSource).toEqual({ title: 'Origin', publisher: 'P' });
    expect(check.result.input).toEqual({ kind: 'text', text: 'quote', pageUrl: '', pageTitle: 't' });
    // A list that is not a list is read as empty; a field the file leaves out stays out.
    expect(check.result.timeline).toEqual([]);
    expect('factChecks' in check.result && check.result.factChecks !== undefined).toBe(false);
    expect(check.result.rawText).toBe('');
    expect('injected' in check.result).toBe(false);
    expect(check.note).toBe('');
    // A saved page from anywhere but a web page is not kept; the check is.
    expect(snapshot).toBeNull();
  });
});
