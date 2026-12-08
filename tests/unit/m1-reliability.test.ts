import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { enqueueJob, takeJob } from '@/lib/jobs';
import { LIMITS } from '@/lib/messaging/limits';
import { sameSelection } from '@/lib/messaging/selectionTrust';
import { openPanel } from '@/lib/panel';
import { wantsClaimListing } from '@/lib/pipeline/claims';
import { eventJson } from '@/lib/util/sse';

beforeEach(() => fakeBrowser.reset());

describe('the job hand-off leaves nothing behind', () => {
  it('a taken job leaves no per-job claim keys in storage.session', async () => {
    for (let i = 0; i < 3; i++) {
      const job = await enqueueJob({ kind: 'text', text: `claim ${i}`, pageUrl: '', pageTitle: '' });
      expect((await takeJob())?.id).toBe(job.id);
    }
    const keys = Object.keys(await fakeBrowser.storage.session.get(null));
    expect(keys.filter((k) => k.startsWith('claim:'))).toEqual([]);
    expect(keys.filter((k) => k !== 'jobClaim')).toEqual([]);
  });
});

describe('the popup knows which panel it opened', () => {
  it('a side panel that opens is "side"', async () => {
    (fakeBrowser as unknown as { sidePanel: unknown }).sidePanel = { open: vi.fn(async () => undefined) };
    vi.spyOn(fakeBrowser.windows, 'getLastFocused').mockResolvedValue({ type: 'normal', tabs: [] } as never);
    expect(await openPanel({ id: 1, windowId: 2 })).toBe('side');
  });

  it('a refused side panel falls back to the panel window, and says so', async () => {
    (fakeBrowser as unknown as { sidePanel: unknown }).sidePanel = { open: vi.fn(async () => Promise.reject(new Error('no gesture'))) };
    vi.spyOn(fakeBrowser.windows, 'getAll').mockResolvedValue([] as never);
    vi.spyOn(fakeBrowser.windows, 'create').mockResolvedValue({ id: 9 } as never);
    vi.spyOn(fakeBrowser.windows, 'getLastFocused').mockResolvedValue({
      type: 'popup',
      tabs: [{ url: fakeBrowser.runtime.getURL('/sidepanel.html') }],
    } as never);
    expect(await openPanel({ id: 1, windowId: 2 })).toBe('window');
  });
});

describe('H2: the popup hand-off survives the fallback window', () => {
  it('R3-1: beforeWindow finishes before the fallback window opens', async () => {
    (fakeBrowser as unknown as { sidePanel: unknown }).sidePanel = { open: vi.fn(async () => Promise.reject(new Error('no gesture'))) };
    vi.spyOn(fakeBrowser.windows, 'getAll').mockResolvedValue([] as never);
    const create = vi.spyOn(fakeBrowser.windows, 'create').mockResolvedValue({ id: 9 } as never);
    vi.spyOn(fakeBrowser.windows, 'getLastFocused').mockResolvedValue({
      type: 'popup',
      tabs: [{ url: fakeBrowser.runtime.getURL('/sidepanel.html') }],
    } as never);
    let windowsAtJob = -1;
    const surface = await openPanel({ id: 1, windowId: 2 }, undefined, async () => {
      await enqueueJob({ kind: 'text', text: 'x', pageUrl: '', pageTitle: '' }, 1, 2, { surface: 'window' });
      windowsAtJob = create.mock.calls.length;
    });
    expect(windowsAtJob).toBe(0);
    expect(create).toHaveBeenCalledOnce();
    expect(surface).toBe('window');
  });

  it('R3-2: with no panel API, the surface is left open for whichever panel the background opens', async () => {
    (fakeBrowser as unknown as { sidePanel: unknown }).sidePanel = undefined;
    const onNoApi = vi.fn();
    expect(await openPanel({ id: 1, windowId: 2 }, onNoApi)).toBeUndefined();
    expect(onNoApi).toHaveBeenCalledOnce();
  });
});

describe('long right-click selections keep their context', () => {
  const long = 'word '.repeat(4000).trim(); // 19,999 characters

  it('a reply cut at the limit that starts the browser text matches', () => {
    expect(sameSelection(long, long.slice(0, LIMITS.text))).toBe(true);
  });

  it('a short reply that merely starts the browser text does not (a page shrinking the selection)', () => {
    expect(sameSelection(long, long.slice(0, 500))).toBe(false);
  });

  it('a reply at the limit with different words does not', () => {
    expect(sameSelection(long, `PAGE ${long}`.slice(0, LIMITS.text))).toBe(false);
  });
});

describe('page checks without text skip the claim-listing step', () => {
  it('is off for a page with only an address, on when the page has an excerpt', () => {
    expect(wantsClaimListing({ kind: 'page', url: 'https://example.com/a', title: 'A' })).toBe(false);
    expect(wantsClaimListing({ kind: 'page', url: 'https://example.com/a', title: 'A', excerpt: 'The bridge opened in 1931.' })).toBe(true);
  });
});

describe('stream events that are not objects are skipped', () => {
  it('null, scalars, arrays and broken JSON give null; objects pass', () => {
    for (const d of ['null', '1', '"ping"', 'true', '[1,2]', '{broken']) expect(eventJson(d)).toBeNull();
    expect(eventJson('{"type":"ping"}')).toEqual({ type: 'ping' });
  });
});
