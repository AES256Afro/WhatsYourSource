import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { accountFromUrl } from '@/lib/account/account';
import { collectFromTab, readAccountPosts } from '@/lib/account/read';

/** Reading an account's posts from a tab: the rounds of reading, when it stops, and what happens to the tab. */

const FAST = { stepMs: 1, budgetMs: 600 };
const X = accountFromUrl('https://x.com/ridgeline_rpt')!;
const post = (n: number, handle = 'ridgeline_rpt') => ({
  text: `Post number ${n}, long enough to say something that a reader of the account could use today.`,
  permalink: `https://x.com/${handle}/status/${n}`,
});
const page = (posts: unknown[], pageUrl = 'https://x.com/search?q=from%3Aridgeline_rpt%20rent&f=live') => ({ pageUrl, posts, more: true });

type Reply = unknown;
let script: (call: number) => Reply;
let sent: [number, unknown][];
let created: Record<string, unknown>[];
let removed: number[];
let activated: [number, unknown][];
let newTab: { id?: number };

beforeEach(() => {
  fakeBrowser.reset();
  sent = [];
  created = [];
  removed = [];
  activated = [];
  newTab = { id: 9 };
  script = () => page([]);
  const tabs = fakeBrowser.tabs as unknown as Record<string, unknown>;
  tabs.sendMessage = (id: number, msg: unknown) => {
    sent.push([id, msg]);
    const reply = script(sent.length - 1);
    return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply);
  };
  tabs.create = (props: Record<string, unknown>) => {
    created.push(props);
    return Promise.resolve(newTab);
  };
  tabs.remove = (id: number) => {
    removed.push(id);
    return Promise.resolve();
  };
  tabs.update = (id: number, props: unknown) => {
    activated.push([id, props]);
    return Promise.resolve({});
  };
});

describe('collectFromTab', () => {
  it('reads again as the page is moved down, keeps each post once, and stops when nothing new comes', async () => {
    const rounds = [page([post(1), post(2)]), page([post(2), post(3)])];
    script = (i) => rounds[i] ?? page([post(3)]);
    const progress = vi.fn();
    const got = await collectFromTab(4, { ...FAST, onProgress: progress });
    expect(got?.posts.map((p) => p.permalink)).toEqual([1, 2, 3].map((n) => post(n).permalink));
    expect(got?.pageUrl).toContain('x.com/search');
    // Two rounds that brought posts, then three with nothing new.
    expect(sent).toHaveLength(5);
    expect(sent.every(([id, msg]) => id === 4 && JSON.stringify(msg) === JSON.stringify({ type: 'wys:collect-posts', scroll: true }))).toBe(true);
    expect(progress.mock.calls.map((c) => c[0])).toEqual([2, 3, 3, 3, 3]);
  });

  it('waits for a page that has not loaded far enough to answer', async () => {
    script = (i) => (i < 3 ? new Error('Could not establish connection') : page([post(1)]));
    expect((await collectFromTab(4, FAST))?.posts).toHaveLength(1);
  });

  it('is null when the tab never answers, or answers with something else', async () => {
    script = () => new Error('Could not establish connection');
    expect(await collectFromTab(4, { ...FAST, budgetMs: 60 })).toBeNull();
    script = () => ({ pageUrl: 5, posts: 'no' });
    expect(await collectFromTab(4, { ...FAST, budgetMs: 60 })).toBeNull();
  });

  it('gives a page with no posts yet longer, then returns what it has: nothing', async () => {
    const got = await collectFromTab(4, FAST);
    expect(got).toEqual({ pageUrl: page([]).pageUrl, posts: [] });
    expect(sent).toHaveLength(8);
  });

  it('stops once it has enough posts', async () => {
    script = (i) => page(Array.from({ length: 30 }, (_, k) => post(i * 30 + k)));
    const got = await collectFromTab(4, FAST);
    expect(got?.posts).toHaveLength(60);
    expect(sent).toHaveLength(2);
  });

  it('stops when told to, and when time runs out', async () => {
    const controller = new AbortController();
    controller.abort();
    expect(await collectFromTab(4, { ...FAST, signal: controller.signal })).toBeNull();
    expect(sent).toHaveLength(0);
    let n = 0;
    script = () => page([post(n++)]);
    const got = await collectFromTab(4, { stepMs: 20, budgetMs: 90 });
    expect(got!.posts.length).toBeGreaterThan(1);
    expect(got!.posts.length).toBeLessThan(10);
  });
});

describe('readAccountPosts', () => {
  const beside = { id: 3, index: 5, windowId: 1 };

  it('opens the site’s search of the account beside the user’s tab, reads it, closes it and goes back', async () => {
    script = (i) => (i === 0 ? page([post(1), post(2), post(7, 'oakdale_renters')]) : page([post(2)]));
    const onTab = vi.fn();
    const got = await readAccountPosts(X, 'topic', 'rent control', beside, { ...FAST, onTab });
    // The caller learns which tab is the reading tab before anything is read from it.
    expect(onTab).toHaveBeenCalledExactlyOnceWith(9);
    expect(created).toEqual([
      { url: 'https://x.com/search?q=from%3Aridgeline_rpt%20rent%20control&f=live', active: true, openerTabId: 3, index: 6, windowId: 1 },
    ]);
    expect(sent[0]![0]).toBe(9);
    expect(got.account).toMatchObject({ site: 'x.com', handle: 'ridgeline_rpt', readFrom: created[0]!.url, skipped: { replies: 0, reposts: 1, short: 0 } });
    expect(got.account.posts.map((p) => p.permalink)).toEqual([post(1).permalink, post(2).permalink]);
    expect(got.seen).toBe(3);
    expect(got.leftOpen).toBe(false);
    expect(removed).toEqual([9]);
    expect(activated).toEqual([[3, { active: true }]]);
  });

  it('reads the account’s own page for its recent posts, and for a topic on a site with no search of one account', async () => {
    script = () => page([post(1)], 'https://x.com/ridgeline_rpt');
    await readAccountPosts(X, 'recent', 'ignored', null, FAST);
    expect(created[0]).toEqual({ url: 'https://x.com/ridgeline_rpt', active: true });
    const mastodon = accountFromUrl('https://mastodon.example/@ridgeline')!;
    await readAccountPosts(mastodon, 'topic', 'rent', null, FAST);
    expect(created[1]!.url).toBe('https://mastodon.example/@ridgeline');
  });

  it('leaves the tab open when the page shows no posts, so the user can see why', async () => {
    script = () => page([], 'https://x.com/i/flow/login');
    const got = await readAccountPosts(X, 'recent', undefined, beside, FAST);
    expect(got).toMatchObject({ seen: 0, leftOpen: true });
    expect(got.account.posts).toEqual([]);
    expect(removed).toEqual([]);
    expect(activated).toEqual([]);
  });

  it('counts nothing from a page the site redirected away from itself', async () => {
    for (const elsewhere of ['https://accounts.example/login', 'https://notx.com/ridgeline_rpt']) {
      script = () => page([post(1)], elsewhere);
      const got = await readAccountPosts(X, 'recent', undefined, beside, FAST);
      expect(got.account.posts, elsewhere).toEqual([]);
      expect(got.leftOpen, elsewhere).toBe(true);
    }
    script = () => page([post(1)], 'https://mobile.x.com/ridgeline_rpt');
    expect((await readAccountPosts(X, 'recent', undefined, beside, FAST)).account.posts).toHaveLength(1);
  });

  it('closes the tab when the reading is stopped', async () => {
    const controller = new AbortController();
    script = () => {
      controller.abort();
      return page([]);
    };
    const got = await readAccountPosts(X, 'recent', undefined, beside, { ...FAST, signal: controller.signal });
    expect(got.leftOpen).toBe(false);
    expect(removed).toEqual([9]);
  });

  it('reads nothing when the browser gave no tab', async () => {
    newTab = {};
    const got = await readAccountPosts(X, 'recent', undefined, beside, FAST);
    expect(got).toMatchObject({ seen: 0, leftOpen: true });
    expect(sent).toEqual([]);
  });
});
