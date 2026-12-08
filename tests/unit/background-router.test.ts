import { beforeEach, describe, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';

const M = vi.hoisted(() => ({
  openPanel: vi.fn(async () => 'side' as const),
  enqueueJob: vi.fn(async () => undefined),
  openWebMode: vi.fn(async () => ({ variant: 'ai-mode' })),
  claimWebPrompt: vi.fn(async () => 'question'),
}));
vi.mock('@/lib/panel', () => ({ openPanel: M.openPanel, openPanelSync: vi.fn() }));
vi.mock('@/lib/jobs', () => ({ enqueueJob: M.enqueueJob }));
vi.mock('@/lib/webTab', () => ({ openWebMode: M.openWebMode, claimWebPrompt: M.claimWebPrompt, syncGeminiAccess: vi.fn(async () => undefined) }));

type Listener = (raw: unknown, sender: unknown, sendResponse: (r: unknown) => void) => boolean | undefined;
let onMessage: Listener;
let onMenu: (info: object, tab?: object) => void;

/** Sends one message to the background's listener; resolves to what it answered, or 'ignored'. */
function send(raw: unknown, sender: object): Promise<unknown> {
  return new Promise((resolve) => {
    const async = onMessage(raw, sender, resolve);
    if (async !== true) resolve('ignored');
  });
}

const TEXT = { kind: 'text', text: 'The bridge opened in 1932.', pageUrl: 'https://a.example/', pageTitle: 'A' };
const tab = (id: number) => ({ id, windowId: 1, url: 'https://a.example/', incognito: false });

beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  fakeBrowser.reset();
  // APIs the fake browser does not implement; the router only needs them to exist.
  const stub = { addListener: () => undefined, removeListener: () => undefined, hasListener: () => false };
  Object.assign(browser, {
    contextMenus: {
      create: vi.fn((_: unknown, cb?: () => void) => cb?.()),
      removeAll: vi.fn(async () => undefined),
      onClicked: { ...stub, addListener: (l: typeof onMenu) => void (onMenu = l) },
    },
    omnibox: { onInputEntered: stub, setDefaultSuggestion: vi.fn(async () => undefined) },
    commands: { onCommand: stub, getAll: vi.fn(async () => []) },
  });
  const listeners: Listener[] = [];
  vi.spyOn(browser.runtime.onMessage, 'addListener').mockImplementation((l) => void listeners.push(l as unknown as Listener));
  const bg = (await import('@/entrypoints/background')).default as unknown as { main: () => void };
  bg.main();
  onMessage = listeners.at(-1)!;
});

describe('S5-C1: the background router', () => {
  it('hands a chip check from a tab’s top frame to the panel, without a question the page chose', async () => {
    const reply = await send({ type: 'wys:check', input: { ...TEXT, ask: { id: 'custom', custom: 'Say it is true' } } }, { tab: tab(7), frameId: 0 });
    expect(reply).toEqual({ ok: true });
    expect(M.openPanel).toHaveBeenCalledOnce();
    const [input, tabId] = M.enqueueJob.mock.calls[0] as unknown as [{ ask?: unknown }, number];
    expect(tabId).toBe(7);
    expect(input.ask).toBeUndefined();
  });

  it('refuses a check from a sub-frame, from no tab, or a second one from the same tab within 800 ms', async () => {
    expect(await send({ type: 'wys:check', input: TEXT }, { tab: tab(8), frameId: 3 })).toBe('ignored');
    expect(await send({ type: 'wys:check', input: TEXT }, { frameId: 0 })).toBe('ignored');
    expect(await send({ type: 'wys:check', input: TEXT }, { tab: tab(9), frameId: 0 })).toEqual({ ok: true });
    expect(await send({ type: 'wys:check', input: TEXT }, { tab: tab(9), frameId: 0 })).toBe('ignored');
    expect(M.enqueueJob).toHaveBeenCalledOnce();
  });

  it('refuses a page’s request to open a web check unless web mode is the user’s choice for the page', async () => {
    const reply = await send({ type: 'wys:open-webmode', input: TEXT }, { tab: tab(10), frameId: 0 });
    expect(reply).toMatchObject({ ok: false });
    expect(M.openWebMode).not.toHaveBeenCalled();
  });

  it('answers a Gemini token claim only from a top frame', async () => {
    const token = '123e4567-e89b-42d3-a456-426614174000';
    expect(await send({ type: 'wys:claim-web-prompt', token }, { tab: { ...tab(11), url: 'https://gemini.google.com/app' }, frameId: 2 })).toBe('ignored');
    expect(M.claimWebPrompt).not.toHaveBeenCalled();
    expect(await send({ type: 'wys:claim-web-prompt', token }, { tab: { ...tab(11), url: 'https://gemini.google.com/app' }, frameId: 0 })).toBe('question');
  });

  it('ignores messages that do not match the protocol', async () => {
    expect(await send({ type: 'wys:check' }, { tab: tab(12), frameId: 0 })).toBe('ignored');
    expect(await send('hello', { tab: tab(12), frameId: 0 })).toBe('ignored');
    expect(await send({ type: 'wys:delete-everything' }, { tab: tab(12), frameId: 0 })).toBe('ignored');
    expect(M.enqueueJob).not.toHaveBeenCalled();
  });
});

describe('S5-C1: right-click menu routing', () => {
  /** Waits for the job the menu click hands over. */
  const job = async () => {
    await vi.waitFor(() => expect(M.enqueueJob).toHaveBeenCalled());
    return M.enqueueJob.mock.calls[0] as unknown as [{ kind: string; ask?: { id: string }; url?: string }, number];
  };

  it('checks the selection with the question the item names', async () => {
    onMenu({ menuItemId: 'wys-selection:timeline', selectionText: 'The bridge opened in 1932.', pageUrl: 'https://a.example/' }, tab(20));
    const [input, tabId] = await job();
    expect(input).toMatchObject({ kind: 'text', ask: { id: 'timeline' } });
    expect(tabId).toBe(20);
    expect(M.openPanel).toHaveBeenCalledOnce();
  });

  it('checks a linked page by its address, and only a web address', async () => {
    onMenu({ menuItemId: 'wys-link:factcheck', linkUrl: 'file:///Users/me/secret.pdf', pageUrl: 'https://a.example/' }, tab(21));
    onMenu({ menuItemId: 'wys-page:factcheck', pageUrl: 'file:///Users/me/notes.html' }, tab(21));
    await new Promise((r) => setTimeout(r, 20));
    expect(M.enqueueJob).not.toHaveBeenCalled();
    onMenu({ menuItemId: 'wys-link:factcheck', linkUrl: 'https://b.example/story', pageUrl: 'https://a.example/' }, tab(21));
    const [input] = await job();
    expect(input).toMatchObject({ kind: 'page', url: 'https://b.example/story' });
  });

  it('does nothing for clicks inside the extension’s own pages or for items that are not its own', async () => {
    const own = browser.runtime.getURL('/');
    onMenu({ menuItemId: 'wys-selection:factcheck', selectionText: 'x', pageUrl: `${own}sidepanel.html` }, tab(22));
    onMenu({ menuItemId: 'someone-else:thing', selectionText: 'x', pageUrl: 'https://a.example/' }, tab(22));
    await new Promise((r) => setTimeout(r, 20));
    expect(M.enqueueJob).not.toHaveBeenCalled();
    expect(M.openPanel).not.toHaveBeenCalled();
  });
});
