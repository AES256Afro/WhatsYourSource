import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import {
  clearHistory,
  deleteCheck,
  eachCheck,
  enforceSnapshotCap,
  exportAll,
  getCheck,
  getSnapshot,
  listChecks,
  resetDbForTests,
  saveCheck,
  setNote,
  storageStats,
} from '@/lib/history/db';
import { buildSnapshotSrcdoc, markHighlight } from '@/lib/history/snapshot';
import { checkToStandaloneHtml } from '@/lib/history/export';
import type { CheckResult } from '@/lib/pipeline/schema';

function fakeResult(over: Partial<CheckResult> = {}): CheckResult {
  return {
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    input: { kind: 'text', text: 'The definition of insanity is doing the same thing', pageUrl: 'https://medium.com/@a/b', pageTitle: 'Why' },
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

describe('history db', () => {
  beforeEach(() => {
    indexedDB = new IDBFactory();
    resetDbForTests();
  });

  it('saves, lists newest-first, filters and deletes', async () => {
    const a = await saveCheck(fakeResult({ createdAt: 1000 }), {
      url: 'https://medium.com/@a/b',
      title: 'Why',
      html: '<p>hello</p>',
      capturedAt: 1000,
      highlight: 'hello',
    });
    const b = await saveCheck(fakeResult({ createdAt: 2000, input: { kind: 'page', url: 'https://example.com', title: 'Example' } }));
    const all = await listChecks();
    expect(all.map((c) => c.id)).toEqual([b.id, a.id]);
    expect((await listChecks({ kind: 'text' })).map((c) => c.id)).toEqual([a.id]);
    expect((await listChecks({ withSnapshot: true })).map((c) => c.id)).toEqual([a.id]);
    expect((await listChecks({ query: 'example' })).map((c) => c.id)).toEqual([b.id]);
    expect((await getSnapshot(a.id))?.html).toBe('<p>hello</p>');
    await setNote(a.id, 'remember this');
    expect((await getCheck(a.id))?.note).toBe('remember this');
    await deleteCheck(a.id);
    expect(await getCheck(a.id)).toBeUndefined();
    expect(await getSnapshot(a.id)).toBeUndefined();
    await clearHistory();
    expect(await listChecks()).toHaveLength(0);
  });

  it('search does not match every fact-check on the word "fact", but finds other questions by name', async () => {
    const plain = await saveCheck(fakeResult({ createdAt: 1000 }));
    const tl = await saveCheck(fakeResult({ createdAt: 2000, input: { kind: 'page', url: 'https://example.com', title: 'Example', ask: { id: 'timeline' } } }));
    expect((await listChecks({ query: 'fact-check' })).map((c) => c.id)).not.toContain(plain.id);
    expect((await listChecks({ query: 'timeline' })).map((c) => c.id)).toEqual([tl.id]);
  });

  it('backs up every check, including ones that share a timestamp at a page boundary', async () => {
    for (let i = 0; i < 199; i++) await saveCheck(fakeResult({ createdAt: 5000 + i }));
    for (let i = 0; i < 3; i++) await saveCheck(fakeResult({ createdAt: 4000 }));
    const blob = await exportAll();
    const text = await new Promise<string>((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result));
      fr.onerror = () => reject(fr.error ?? new Error('read failed'));
      fr.readAsText(blob);
    });
    const parsed = JSON.parse(text) as { checks: { id: string }[] };
    expect(new Set(parsed.checks.map((c) => c.id)).size).toBe(202);
    expect(parsed.checks).toHaveLength(202);
  });

  it('pages exactly once through checks that share a timestamp, however many', async () => {
    for (let i = 0; i < 10; i++) await saveCheck(fakeResult({ createdAt: 1000 }));
    for (const t of [3000, 2000, 500, 400]) await saveCheck(fakeResult({ createdAt: t }));
    const ids: string[] = [];
    for await (const c of eachCheck({}, 3)) ids.push(c.id);
    expect(ids).toHaveLength(14);
    expect(new Set(ids).size).toBe(14);
    expect(ids).toEqual((await listChecks()).map((c) => c.id));
  });

  it('evicts the oldest snapshots first when over the cap, keeping the results', async () => {
    const big = 'x'.repeat(10_000);
    const ids: string[] = [];
    for (let i = 0; i < 4; i++) {
      const c = await saveCheck(fakeResult({ createdAt: 1000 + i }), { url: 'u', title: 't', html: big, capturedAt: 1000 + i });
      ids.push(c.id);
    }
    const before = await storageStats();
    expect(before.snapshots).toBe(4);
    const removed = await enforceSnapshotCap(before.snapshotBytes / 2);
    expect(removed).toBe(2);
    const after = await storageStats();
    expect(after.snapshots).toBe(2);
    expect(after.checks).toBe(4);
    expect((await getCheck(ids[0]!))?.hasSnapshot).toBe(false);
    expect((await getCheck(ids[3]!))?.hasSnapshot).toBe(true);
  });
});

describe('S5-C24 / S5-C22: what a history row keeps', () => {
  it('drops the raw model reply and a large inline image, keeping small ones', async () => {
    const big = `data:image/png;base64,${'A'.repeat(100_000)}`;
    const small = 'data:image/png;base64,AAAA';
    const image = (srcUrl: string) => ({ kind: 'image' as const, srcUrl, pageUrl: 'https://a.example/', pageTitle: 'A' });
    const a = await saveCheck(fakeResult({ rawText: 'long reply', input: image(big) }));
    const b = await saveCheck(fakeResult({ input: image(small) }));
    const ra = (await getCheck(a.id))!.result;
    expect(ra.rawText).toBe('');
    expect(ra.input.kind === 'image' && ra.input.srcUrl).toBe('inline:oversize');
    const rb = (await getCheck(b.id))!.result;
    expect(rb.input.kind === 'image' && rb.input.srcUrl).toBe(small);
  });
});

describe('S3-O11: database version 3', () => {
  it('indexes the snapshots a version 2 database already holds, so the cap can evict them', async () => {
    resetDbForTests();
    globalThis.indexedDB = new IDBFactory();
    // A version 2 database as 1.4.0 left it: two checks with snapshots, no capture-time index.
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('whatsyoursource', 2);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('checks', { keyPath: 'id' }).createIndex('by-created', 'createdAt');
        db.createObjectStore('snapshots', { keyPath: 'checkId' }).createIndex('by-bytes', 'bytes');
        const tx = req.transaction!;
        for (const [id, at] of [
          ['old', 1],
          ['new', 2],
        ] as const) {
          tx.objectStore('checks').put({
            ...fakeResult({ id, createdAt: at }),
            id,
            createdAt: at,
            hasSnapshot: true,
            note: '',
            result: fakeResult({ id, createdAt: at }),
          });
          tx.objectStore('snapshots').put({ checkId: id, url: 'u', title: 't', html: 'x'.repeat(1000), capturedAt: at, bytes: 1000 });
        }
      };
      req.onsuccess = () => {
        req.result.close();
        resolve();
      };
      req.onerror = () => reject(new Error(String(req.error)));
    });
    expect(await enforceSnapshotCap(1000)).toBe(1);
    expect(await getSnapshot('old')).toBeUndefined();
    expect(await getSnapshot('new')).toBeDefined();
  });
});

describe('snapshot rendering', () => {
  it('marks the smallest element containing the highlight', () => {
    const doc = new DOMParser().parseFromString(
      '<article><p>Intro.</p><p>As Einstein put it, “the definition of insanity is doing the same thing over and over”.</p><p>Outro.</p></article>',
      'text/html',
    );
    expect(markHighlight(doc, 'the definition of insanity is doing the same thing')).toBe(true);
    const marked = doc.querySelectorAll('[data-wys-mark]');
    expect(marked).toHaveLength(1);
    expect(marked[0]?.tagName).toBe('P');
    expect(marked[0]?.textContent).toContain('Einstein');
  });
  it('builds a sandboxed document with a CSP and no scripts', () => {
    const html = buildSnapshotSrcdoc({
      html: '<p>hi <script>alert(1)</script><a href="https://x.y/z">link</a><img src="https://x.y/i.png"></p>',
      title: 'T',
      url: 'https://x.y',
      capturedAt: 0,
      highlight: 'hi',
    });
    expect(html).toContain('Content-Security-Policy');
    expect(html).not.toContain('<script');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('data-wys-mark');
    expect(html).toContain('img-src data:;');
    expect(buildSnapshotSrcdoc({ html: '', title: 'T', url: 'u', capturedAt: 0 }, { loadImages: true })).toContain('img-src data: https: http:');
  });
  it('exports a standalone html file', async () => {
    indexedDB = new IDBFactory();
    resetDbForTests();
    const c = await saveCheck(fakeResult(), {
      url: 'https://medium.com/@a/b',
      title: 'Why',
      html: '<p>The definition of insanity is doing the same thing</p>',
      capturedAt: 1,
    });
    const html = checkToStandaloneHtml(c, (await getSnapshot(c.id)) ?? null);
    expect(html).toContain('Misattributed');
    expect(html).toContain('quoteinvestigator.com');
    expect(html).toContain('srcdoc=');
  });
});

describe('history paging', () => {
  it('lists strictly older checks when given a cursor', async () => {
    indexedDB = new IDBFactory();
    resetDbForTests();
    for (let i = 0; i < 5; i++) await saveCheck(fakeResult({ createdAt: 1000 + i }));
    const first = await listChecks({ limit: 2 });
    expect(first.map((c) => c.createdAt)).toEqual([1004, 1003]);
    const next = await listChecks({ limit: 2, before: first[1]!.createdAt });
    expect(next.map((c) => c.createdAt)).toEqual([1002, 1001]);
  });
});

describe('export and stats', () => {
  it('exports a valid JSON blob and sums snapshot bytes from the index', async () => {
    indexedDB = new IDBFactory();
    resetDbForTests();
    await saveCheck(fakeResult({ createdAt: 1 }), { url: 'u', title: 't', html: '<p>x</p>', capturedAt: 1 });
    await saveCheck(fakeResult({ createdAt: 2 }));
    const { exportAll, storageStats, upgradeStoredCheck } = await import('@/lib/history/db');
    const blob = await exportAll();
    const text = await new Promise<string>((resolve, reject) => {
      const fr = new FileReader(); // jsdom's Blob has no .text()
      fr.onload = () => resolve(String(fr.result));
      fr.onerror = () => reject(new Error('read failed'));
      fr.readAsText(blob);
    });
    const parsed = JSON.parse(text) as { version: number; checks: { snapshot?: { html: string } }[]; web: unknown[] };
    expect(parsed.version).toBe(2);
    expect(parsed.web).toEqual([]);
    expect(parsed.checks).toHaveLength(2);
    expect(parsed.checks.some((c) => c.snapshot?.html === '<p>x</p>')).toBe(true);
    const stats = await storageStats();
    expect(stats.snapshots).toBe(1);
    expect(stats.snapshotBytes).toBe('<p>x</p>'.length * 2);
    // Old rows without newer fields render without throwing.
    const old = upgradeStoredCheck({
      id: 'o',
      createdAt: 1,
      kind: 'post',
      title: 'x',
      site: 's',
      verdictLabel: 'v',
      verdictKind: 'supported',
      providerLabel: 'p',
      model: 'm',
      hasSnapshot: false,
      note: undefined as unknown as string,
      result: { ...fakeResult(), input: { kind: 'post', pageUrl: 'https://x', pageTitle: '', site: 'x', text: 't' } as never },
    });
    expect(old.note).toBe('');
    expect((old.result.input as { images: string[] }).images).toEqual([]);
  });
});
