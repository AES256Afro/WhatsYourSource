import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { accountFromUrl } from '@/lib/account/account';
import type { AccountPosts, CheckInput } from '@/lib/messaging/protocol';
import type { AskId } from '@/lib/pipeline/question';
import type { CheckResult } from '@/lib/pipeline/schema';
import { DEFAULT_SETTINGS, type Settings } from '@/lib/storage/settings';
import { AccountCard } from '@/ui/components/AccountCard';
import { AskPicker, type AskChoice } from '@/ui/components/AskPicker';
import { FoundPosts } from '@/ui/components/FoundPosts';
import { HomeView } from '@/ui/components/HomeView';
import { resultToMarkdown, ResultView } from '@/ui/components/ResultView';

/** The questions about an account in the panel: the picker, Home's account card, and the result with its posts. */

const reader = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('@/lib/account/read', () => ({ readAccountPosts: reader.read }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const X = accountFromUrl('https://x.com/ridgeline_rpt')!;
const READ: AccountPosts = {
  site: 'x.com',
  handle: 'ridgeline_rpt',
  readFrom: 'https://x.com/search?q=from%3Aridgeline_rpt%20rent%20control&f=live',
  posts: [
    { text: 'Measure R would cap rent increases at 3% a year.', postedAt: '2026-12-10T15:02:00.000Z', permalink: 'https://x.com/ridgeline_rpt/status/10' },
  ],
  skipped: { replies: 1, reposts: 2, short: 0 },
};

let root: Root;
let el: HTMLDivElement;
beforeEach(() => {
  fakeBrowser.reset();
  reader.read.mockReset().mockResolvedValue({ account: READ, seen: 4, leftOpen: false });
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
});
afterEach(() => {
  act(() => root.unmount());
  el.remove();
});
const wait = async (ms = 10, n = 5) => {
  for (let i = 0; i < n; i++)
    await act(async () => {
      await new Promise((r) => setTimeout(r, ms));
    });
};
const button = (text: string) => [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);
const setValue = async (field: HTMLInputElement | HTMLSelectElement, value: string) => {
  const proto = field instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  });
};

describe('AskPicker: about this account', () => {
  const picker = (selected: AskChoice, account: string | undefined, onSelect = vi.fn(), onTopic = vi.fn()) =>
    act(() =>
      root.render(
        <AskPicker selected={selected} saved={[]} own="" onSelect={onSelect} onOwn={() => undefined} account={account} topic="rent" onTopic={onTopic} />,
      ),
    );

  it('offers the account questions only on an account’s page', () => {
    picker({ kind: 'preset', id: 'factcheck' }, undefined);
    expect([...el.querySelectorAll('optgroup')].map((g) => g.label)).toEqual([
      'Is it true and fair?',
      'Where it comes from',
      'Understand it',
      'Your questions',
    ]);
    picker({ kind: 'preset', id: 'factcheck' }, '@ridgeline_rpt on X');
    const group = [...el.querySelectorAll('optgroup')].find((g) => g.label === 'About this account')!;
    expect([...group.querySelectorAll('option')].map((o) => [o.value, o.textContent])).toEqual([
      ['account-topic', 'Posts about a topic…'],
      ['account-recent', 'Recent posts worth reading'],
    ]);
  });

  it('picks an account question, and takes the topic for a topic search', async () => {
    const onSelect = vi.fn();
    const onTopic = vi.fn();
    picker({ kind: 'preset', id: 'factcheck' }, '@ridgeline_rpt on X', onSelect, onTopic);
    await setValue(el.querySelector('select')!, 'account-topic');
    expect(onSelect).toHaveBeenCalledWith({ kind: 'account', id: 'account-topic' });

    picker({ kind: 'account', id: 'account-topic' }, '@ridgeline_rpt on X', onSelect, onTopic);
    const topic = el.querySelector<HTMLInputElement>('input')!;
    expect(el.querySelector(`label[for="${topic.id}"]`)?.textContent).toBe('Topic');
    expect(topic.value).toBe('rent');
    await setValue(topic, 'rent control');
    expect(onTopic).toHaveBeenCalledWith('rent control');
    expect(el.textContent).toContain('About @ridgeline_rpt on X; not a fact-check.');

    picker({ kind: 'account', id: 'account-recent' }, '@ridgeline_rpt on X');
    expect(el.querySelector('input')).toBeNull();
    expect(el.textContent).toContain('leaving out replies, reposts and one-liners');
  });
});

describe('AccountCard', () => {
  const tab = { id: 3, index: 5, windowId: 1 };
  const card = (ask: { id: AskId; topic?: string }, onRun = vi.fn(), over: Partial<Parameters<typeof AccountCard>[0]> = {}) => {
    act(() =>
      root.render(<AccountCard account={X} ask={ask} tab={tab} providerLabel="Gemini · m" ready onRun={onRun} onSettings={() => undefined} {...over} />),
    );
    return onRun;
  };

  it('reads the account’s posts for the topic, then starts the check with them', async () => {
    const onHold = vi.fn();
    reader.read.mockImplementation((_a, _m, _t, _tab, opts: { onTab: (id: number) => void }) => {
      opts.onTab(9);
      return Promise.resolve({ account: READ, seen: 4, leftOpen: false });
    });
    const onRun = card({ id: 'account-topic', topic: 'rent control' }, vi.fn(), { onHold });
    expect(el.textContent).toContain('@ridgeline_rpt');
    expect(el.textContent).toContain(
      'Opens X’s search of this account in a new tab, reads the posts shown there and closes it, then sends those posts to Gemini · m.',
    );
    expect(el.querySelector('a')?.getAttribute('href')).toBe('https://x.com/search?q=from%3Aridgeline_rpt%20rent%20control&f=live');
    await act(async () => button('Search posts')!.click());
    await wait();
    expect(reader.read.mock.calls[0]!.slice(0, 4)).toEqual([X, 'topic', 'rent control', tab]);
    // The reading tab is this account's while it is open: about to open, open, gone.
    expect(onHold.mock.calls.map((c) => c[0] as unknown)).toEqual([{ account: X, tabId: null }, { account: X, tabId: 9 }, null]);
    expect(onRun).toHaveBeenCalledWith({
      kind: 'page',
      url: 'https://x.com/ridgeline_rpt',
      title: '@ridgeline_rpt on X',
      account: READ,
      ask: { id: 'account-topic', topic: 'rent control' },
    } satisfies CheckInput);
  });

  it('needs a topic for a topic search, and none for recent posts', async () => {
    card({ id: 'account-topic', topic: '' });
    expect(button('Search posts')!.disabled).toBe(true);
    expect(el.textContent).toContain('Type a topic above');
    const onRun = card({ id: 'account-recent' });
    expect(el.textContent).toContain('Opens the account’s page in a new tab');
    await act(async () => button('Find posts')!.click());
    await wait();
    expect(reader.read.mock.calls[0]!.slice(1, 3)).toEqual(['recent', undefined]);
    expect((onRun.mock.calls[0]![0] as CheckInput).ask).toEqual({ id: 'account-recent' });
  });

  it('shows the count while reading, and can be stopped', async () => {
    let signal: AbortSignal | undefined;
    reader.read.mockImplementation((_a, _m, _t, _tab, opts: { signal: AbortSignal; onProgress: (n: number) => void }) => {
      signal = opts.signal;
      opts.onProgress(7);
      return new Promise((resolve) => opts.signal.addEventListener('abort', () => resolve({ account: { ...READ, posts: [] }, seen: 0, leftOpen: false })));
    });
    const onRun = card({ id: 'account-recent' });
    await act(async () => button('Find posts')!.click());
    await wait();
    expect(el.textContent).toContain('Reading posts… 7');
    expect(el.querySelector('a')).toBeNull();
    await act(async () => button('Stop')!.click());
    await wait();
    expect(signal?.aborted).toBe(true);
    expect(onRun).not.toHaveBeenCalled();
    expect(button('Find posts')).toBeDefined();
    expect(el.textContent).not.toContain('showed no posts');
  });

  it('says so when the site showed no posts, and can search the web instead', async () => {
    const none = { ...READ, posts: [], skipped: { replies: 0, reposts: 0, short: 0 } };
    reader.read.mockResolvedValue({ account: none, seen: 0, leftOpen: true });
    const onHold = vi.fn();
    const onRun = card({ id: 'account-topic', topic: 'rent control' }, vi.fn(), { onHold });
    await act(async () => button('Search posts')!.click());
    await wait();
    expect(onRun).not.toHaveBeenCalled();
    expect(el.querySelector('[role="status"]')?.textContent).toContain(
      'X showed no posts by @ridgeline_rpt in the tab that opened for “rent control”. If it asks you to sign in',
    );
    // The tab stays open for the user, and stays this account's.
    expect(onHold).not.toHaveBeenCalledWith(null);
    await act(async () => button('Search the web instead')!.click());
    expect((onRun.mock.calls[0]![0] as Extract<CheckInput, { kind: 'page' }>).account).toEqual(none);
    // Another topic starts clean.
    card({ id: 'account-topic', topic: 'zoning' }, onRun);
    expect(el.textContent).not.toContain('showed no posts');
  });

  it('reports a tab that could not be opened', async () => {
    reader.read.mockRejectedValue(new Error('No window'));
    card({ id: 'account-recent' });
    await act(async () => button('Find posts')!.click());
    await wait();
    expect(el.querySelector('[role="status"]')?.textContent).toBe('Couldn’t open X: No window');
  });

  it('reads nothing when checks go to the web or no model is set up', async () => {
    const onRun = card({ id: 'account-recent' }, vi.fn(), { webName: 'Google AI Mode' });
    await act(async () => button('Open in Google AI Mode')!.click());
    expect(reader.read).not.toHaveBeenCalled();
    expect(onRun.mock.calls[0]![0]).toMatchObject({ kind: 'page', url: 'https://x.com/ridgeline_rpt', account: { posts: [] }, ask: { id: 'account-recent' } });
    const onSettings = vi.fn();
    card({ id: 'account-recent' }, vi.fn(), { ready: false, onSettings });
    await act(async () => button('Set up a model first')!.click());
    expect(onSettings).toHaveBeenCalled();
    expect(reader.read).not.toHaveBeenCalled();
  });
});

describe('Home on an account’s page', () => {
  const settings: Settings = {
    ...DEFAULT_SETTINGS,
    onboarded: true,
    defaultProvider: 'gemini',
    providers: { ...DEFAULT_SETTINGS.providers, gemini: { ...DEFAULT_SETTINGS.providers.gemini, apiKey: 'AIzaTestKey' } },
  };
  const page = (url: string) => {
    const tabs = fakeBrowser.tabs as unknown as Record<string, unknown>;
    tabs.query = () => Promise.resolve([{ id: 3, index: 5, windowId: 1, url, title: 'A page', active: true }]);
    tabs.sendMessage = (_id: number, msg: { type: string }) =>
      Promise.resolve(msg.type === 'wys:get-selection' ? { text: '', pageUrl: url, pageTitle: 'A page' } : null);
  };
  function Harness({ onCheck }: { onCheck: (i: CheckInput) => void }) {
    const [picked, setPicked] = useState<AskId | null>(null);
    return (
      <HomeView
        settings={settings}
        onCheck={onCheck}
        onWebMode={() => undefined}
        onSettings={() => undefined}
        onAskChange={() => undefined}
        picked={picked}
        onPick={setPicked}
      />
    );
  }

  it('offers the account questions, swaps the page’s checks for the account card, and runs the search', async () => {
    page('https://x.com/ridgeline_rpt/status/1999');
    const onCheck = vi.fn();
    await act(async () => root.render(<Harness onCheck={onCheck} />));
    await wait();
    const picker = el.querySelector<HTMLSelectElement>('select[aria-label="Question to ask"]')!;
    expect([...picker.querySelectorAll('optgroup')].map((g) => g.label)).toContain('About this account');
    expect(el.textContent).toContain('This page');
    await setValue(picker, 'account-topic');
    await wait();
    expect(el.textContent).toContain('Account on this page');
    // A question about an account is never offered as the default for other checks.
    expect(el.textContent).not.toContain('Always ask');
    expect(button('Search posts')!.disabled).toBe(true);
    await setValue(el.querySelector<HTMLInputElement>('input[placeholder="e.g. rent control"]')!, ' rent  "control" ');
    await act(async () => button('Search posts')!.click());
    await wait();
    expect(reader.read.mock.calls[0]!.slice(0, 3)).toEqual([expect.objectContaining({ handle: 'ridgeline_rpt' }), 'topic', 'rent control']);
    expect(onCheck).toHaveBeenCalledWith(expect.objectContaining({ kind: 'page', account: READ, ask: { id: 'account-topic', topic: 'rent control' } }));
  });

  it('keeps the account card while its own reading tab is in front, whatever page that tab shows', async () => {
    page('https://x.com/ridgeline_rpt');
    let finish: (r: unknown) => void = () => undefined;
    reader.read.mockImplementation((_a, _m, _t, _tab, opts: { onTab: (id: number) => void; onProgress: (n: number) => void }) => {
      opts.onTab(9);
      opts.onProgress(3);
      return new Promise((resolve) => (finish = resolve));
    });
    const onCheck = vi.fn();
    await act(async () => root.render(<Harness onCheck={onCheck} />));
    await wait();
    await setValue(el.querySelector<HTMLSelectElement>('select[aria-label="Question to ask"]')!, 'account-recent');
    await act(async () => button('Find posts')!.click());
    await wait();

    // The reading tab comes to the front. Its page is the site's sign-in page: no account's.
    const tabs = fakeBrowser.tabs as unknown as Record<string, unknown>;
    tabs.query = () => Promise.resolve([{ id: 9, index: 6, windowId: 1, active: true }]);
    tabs.sendMessage = () => Promise.resolve({ text: '', pageUrl: 'https://x.com/i/flow/login', pageTitle: 'Log in' });
    await act(async () => {
      await fakeBrowser.tabs.onActivated.trigger({ tabId: 9, windowId: 1 });
    });
    await wait();
    expect(el.textContent).toContain('Account on this page');
    expect(el.textContent).toContain('Reading posts… 3');

    // Nothing was read and the tab is left open: the reason stays on screen beside it.
    const none = { ...READ, posts: [] };
    await act(async () => finish({ account: none, seen: 0, leftOpen: true }));
    await wait();
    expect(el.textContent).toContain('X showed no posts by @ridgeline_rpt in the tab that opened.');
    expect(onCheck).not.toHaveBeenCalled();

    // On any other tab that is no account's, the card goes.
    tabs.query = () => Promise.resolve([{ id: 4, index: 0, windowId: 1, active: true }]);
    tabs.sendMessage = () => Promise.resolve({ text: '', pageUrl: 'https://example.com/news', pageTitle: 'News' });
    await act(async () => {
      await fakeBrowser.tabs.onActivated.trigger({ tabId: 4, windowId: 1 });
    });
    await wait();
    expect(el.textContent).not.toContain('Account on this page');
  });

  it('offers nothing about an account on any other page', async () => {
    page('https://example.com/news/story');
    await act(async () => root.render(<Harness onCheck={() => undefined} />));
    await wait();
    expect([...el.querySelectorAll('optgroup')].map((g) => g.label)).not.toContain('About this account');
  });
});

const result: CheckResult = {
  id: 'a1',
  createdAt: Date.now(),
  input: { kind: 'page', url: 'https://x.com/ridgeline_rpt', title: '@ridgeline_rpt on X', account: READ, ask: { id: 'account-topic', topic: 'rent control' } },
  provider: { id: 'gemini', label: 'Gemini', model: 'm' },
  narrative: 'It has posted about it twice.',
  verdict: { label: '2 posts found', kind: 'unverified', confidence: 'high', summary: 'It opposes the measure.' },
  claims: [],
  sources: [],
  searchQueries: [],
  rawText: '',
  posts: [
    {
      text: 'Measure R would cap rent increases at 3% a year.',
      date: '2026-12-10T15:02:00.000Z',
      url: 'https://x.com/ridgeline_rpt/status/10',
      note: 'What it does.',
      read: true,
    },
    { text: 'A post the search turned up, in the model’s words.', date: 'June 2026', read: false },
  ],
  timeline: [{ date: 'June 2026', event: 'Calls a rent cap worth a look.' }],
};

describe('FoundPosts', () => {
  it('shows a post read on the site with its link and a fact-check, and one found by search as unconfirmed', async () => {
    const onCheckPost = vi.fn();
    act(() => root.render(<FoundPosts result={result} onCheckPost={onCheckPost} />));
    const items = [...el.querySelectorAll('li')];
    expect(items).toHaveLength(2);
    expect(items[0]!.querySelector('a')?.getAttribute('href')).toBe('https://x.com/ridgeline_rpt/status/10');
    expect(items[0]!.textContent).toContain('What it does.');
    expect(items[0]!.textContent).not.toContain('2026-12-10T');
    expect(items[1]!.textContent).toContain('June 2026 · Found by search; wording not confirmed');
    expect(items[1]!.querySelector('a')).toBeNull();
    expect(items[1]!.querySelector('button')).toBeNull();
    expect(el.textContent).toContain('Read 1 post by @ridgeline_rpt on x.com. Left out: 1 reply and 2 posts by others.');

    await act(async () => items[0]!.querySelector('button')!.click());
    expect(onCheckPost).toHaveBeenCalledWith({
      kind: 'post',
      pageUrl: 'https://x.com/ridgeline_rpt',
      pageTitle: '@ridgeline_rpt on X',
      site: 'x.com',
      permalink: 'https://x.com/ridgeline_rpt/status/10',
      author: '@ridgeline_rpt',
      postedAt: '2026-12-10T15:02:00.000Z',
      text: 'Measure R would cap rent increases at 3% a year.',
      images: [],
      links: [],
      ask: { id: 'factcheck' },
    } satisfies CheckInput);
  });

  it('says when nothing was found, and when the answer rests on web search alone', () => {
    const none: CheckResult = {
      ...result,
      posts: undefined,
      input: { ...result.input, kind: 'page', url: 'https://x.com/ridgeline_rpt', title: 't', account: { ...READ, posts: [], skipped: undefined } },
    };
    act(() => root.render(<FoundPosts result={none} />));
    expect(el.textContent).toContain('No posts were found for this question.');
    expect(el.textContent).toContain('No posts could be read on x.com, so this answer rests on web search alone.');
  });
});

describe('the result of an account question', () => {
  it('says what was found without rating it, lists the posts, and drops what belongs to a fact-check', async () => {
    const onCheckPost = vi.fn();
    await act(async () =>
      root.render(
        <ResultView
          result={result}
          onRecheck={() => undefined}
          webmodeVariant="ai-mode"
          onWebMode={async () => undefined}
          otherAsks={[{ id: 'factcheck' }]}
          onAsk={() => undefined}
          onCheckPost={onCheckPost}
        />,
      ),
    );
    const headings = [...el.querySelectorAll('h2')].map((h) => h.textContent?.trim());
    expect(headings).toContain('What was found');
    expect(headings).not.toContain('How far to trust it');
    expect(el.querySelector('#wys-verdict-h')?.textContent).toBe('2 posts found');
    expect(el.textContent).not.toContain('confidence');
    expect(el.textContent).toContain('Account');
    expect(el.textContent).toContain('What has this account posted about ‘rent control’?');
    expect(el.textContent).not.toContain('Ask instead');
    expect(headings.some((h) => h?.startsWith('Posts'))).toBe(true);
    expect(headings.some((h) => h?.startsWith('Over time'))).toBe(true);
    expect(headings.some((h) => h?.startsWith('Timeline'))).toBe(false);
    await act(async () => button('Fact-check this post')!.click());
    expect(onCheckPost).toHaveBeenCalledOnce();
    expect(el.textContent).toContain('1 post read from x.com in your browser');
  });

  it('copies as Markdown with the posts and no confidence', () => {
    const md = resultToMarkdown(result);
    expect(md).toContain('**2 posts found**: It opposes the measure.');
    expect(md).toContain('**Posts**\n- 2026-12-10T15:02:00.000Z: Measure R would cap rent increases at 3% a year. (https://x.com/ridgeline_rpt/status/10)');
    expect(md).toContain('- June 2026: A post the search turned up, in the model’s words. [found by search; wording not confirmed]');
  });
});
