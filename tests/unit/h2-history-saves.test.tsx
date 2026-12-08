import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getCheck, isQuotaError, resetDbForTests, saveCheck } from '@/lib/history/db';
import type { CheckResult, FollowUp } from '@/lib/pipeline/schema';
import { DEFAULT_SETTINGS } from '@/lib/storage/settings';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const FOLLOW: FollowUp = {
  id: 'f1',
  createdAt: 2,
  question: 'And then?',
  answer: 'Then this.',
  provider: { id: 'gemini', label: 'Gemini', model: 'm' },
  sources: [],
};

vi.mock('@/lib/pipeline/followUp', async (orig) => ({
  ...(await orig<typeof import('@/lib/pipeline/followUp')>()),
  async *runFollowUp() {
    yield { type: 'done', followUp: FOLLOW };
  },
}));

const result = (id: string): CheckResult =>
  ({
    id,
    createdAt: 1,
    input: { kind: 'text', text: `text ${id}`, pageUrl: 'https://a.example/', pageTitle: 'A' },
    verdict: { label: 'Accurate', kind: 'supported', confidence: 'high', summary: 's' },
    narrative: 'n',
    rawText: '',
    claims: [],
    sources: [],
    searchQueries: [],
    provider: { id: 'gemini', label: 'Gemini', model: 'm' },
  }) as unknown as CheckResult;

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  resetDbForTests();
  vi.restoreAllMocks();
});

describe('S5-C21: a full disk loses the page copy, not the check', () => {
  it('keeps the check without its snapshot when the write runs out of space', async () => {
    const put = IDBObjectStore.prototype.put;
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['put']>) {
      if (this.name === 'snapshots') throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      return put.apply(this, args);
    });
    const stored = await saveCheck(result('q'), { url: 'https://a.example/', title: 't', html: '<p>x</p>', capturedAt: 1 });
    expect(stored.hasSnapshot).toBe(false);
    expect((await getCheck('q'))?.hasSnapshot).toBe(false);
  });
  it('recognises the error on its own and on an aborted transaction', () => {
    expect(isQuotaError(new DOMException('x', 'QuotaExceededError'))).toBe(true);
    expect(isQuotaError({ target: { error: new DOMException('x', 'QuotaExceededError') } })).toBe(true);
    expect(isQuotaError(new Error('constraint failed'))).toBe(false);
  });
});

describe('S5-C23: a follow-up answered before the first save is kept', () => {
  it('is written once the check is saved', async () => {
    const { useFollowUps } = await import('@/ui/hooks/useFollowUps');
    const s = structuredClone(DEFAULT_SETTINGS);
    s.providers.gemini.apiKey = 'k';
    const r = result('late');
    const api: { ask?: (q: string) => Promise<boolean> } = {};
    function H({ saved }: { saved: boolean }) {
      const t = useFollowUps(r, s, saved);
      useEffect(() => {
        api.ask = t.ask;
      });
      return null;
    }
    const root = createRoot(document.createElement('div'));
    await act(async () => root.render(<H saved={false} />));
    await act(async () => {
      await api.ask!('And then?');
    });
    // The first save lands after the answer.
    await saveCheck(r);
    expect((await getCheck('late'))?.result.followUps).toBeUndefined();
    await act(async () => root.render(<H saved />));
    await vi.waitFor(async () => expect((await getCheck('late'))?.result.followUps?.map((f) => f.id)).toEqual(['f1']));
    act(() => root.unmount());
  });
});
