import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { menuItems, MENU_SELECTION_WEB } from '@/lib/menus';
import type { CheckInput } from '@/lib/messaging/protocol';
import { providerRunLabel, providerShortName } from '@/lib/providers/labels';
import { DEFAULT_SETTINGS, SettingsSchema } from '@/lib/storage/settings';
import { GEMINI_APP_URL, webModeName, webModeQuery, webModeUrl } from '@/lib/webMode';
import { claimWebPrompt, GEMINI_HASH, openWebMode } from '@/lib/webTab';

beforeEach(() => fakeBrowser.reset());

const text = (t: string): CheckInput => ({ kind: 'text', text: t, pageUrl: 'https://example.com/a', pageTitle: 'A' });
const GEMINI_TAB = 'https://gemini.google.com/app';

describe('claude.ai handoff', () => {
  it('opens a new claude.ai chat with the question in q, and nothing else', () => {
    const url = new URL(webModeUrl(text('The moon is made of cheese.'), 'claude'));
    expect(url.origin + url.pathname).toBe('https://claude.ai/new');
    expect([...url.searchParams.keys()]).toEqual(['q']);
    expect(url.searchParams.get('q')).toContain('"The moon is made of cheese."');
  });

  it('quotes far more of a long selection than Google gets, within claude.ai’s 14,000-character q', () => {
    const long = 'word '.repeat(3000);
    const claude = new URL(webModeUrl(text(long), 'claude')).searchParams.get('q') ?? '';
    const google = new URL(webModeUrl(text(long), 'ai-mode')).searchParams.get('q') ?? '';
    expect(claude.length).toBeGreaterThan(5000);
    expect(claude.length).toBeLessThan(14_000);
    expect(google.length).toBeLessThan(1100);
  });

  it('still keeps file: paths out of the query', () => {
    const q = new URL(webModeUrl({ kind: 'page', url: 'file:///Users/x/private.html', title: '' }, 'claude')).searchParams.get('q');
    expect(q).not.toContain('file:');
  });
});

describe('Gemini handoff', () => {
  it('never puts the question in the Gemini URL', () => {
    expect(webModeUrl(text('secret words'), 'gemini')).toBe(GEMINI_APP_URL);
  });

  it('opens Gemini with a one-time token and hands the question to that tab once', async () => {
    const create = vi.spyOn(fakeBrowser.tabs, 'create').mockResolvedValue({} as never);
    await openWebMode(text('Is this true?'), 'gemini');
    const url = String(create.mock.calls[0]?.[0].url);
    expect(url.startsWith(GEMINI_APP_URL + GEMINI_HASH)).toBe(true);
    const token = url.slice((GEMINI_APP_URL + GEMINI_HASH).length);
    expect(await claimWebPrompt(token, `${GEMINI_TAB}?pli=1`)).toBe(webModeQuery(text('Is this true?'), 'gemini'));
    // Spent on first use.
    expect(await claimWebPrompt(token, GEMINI_TAB)).toBeNull();
  });

  it('gives nothing to another site, a made-up token, or a stale one', async () => {
    const create = vi.spyOn(fakeBrowser.tabs, 'create').mockResolvedValue({} as never);
    await openWebMode(text('x'), 'gemini');
    const token = String(create.mock.calls[0]?.[0].url).split(GEMINI_HASH)[1]!;
    expect(await claimWebPrompt(token, 'https://evil.example/app')).toBeNull();
    expect(await claimWebPrompt(crypto.randomUUID(), GEMINI_TAB)).toBeNull();
    expect(await claimWebPrompt('../../etc', GEMINI_TAB)).toBeNull();

    await openWebMode(text('y'), 'gemini');
    const stale = String(create.mock.calls[1]?.[0].url).split(GEMINI_HASH)[1]!;
    expect(await claimWebPrompt(stale, GEMINI_TAB, Date.now() + 3 * 60_000)).toBeNull();
  });

  it('opens the other variants as plain URLs, with nothing kept in session storage', async () => {
    const create = vi.spyOn(fakeBrowser.tabs, 'create').mockResolvedValue({} as never);
    await openWebMode(text('z'), 'claude');
    expect(String(create.mock.calls[0]?.[0].url)).toMatch(/^https:\/\/claude\.ai\/new\?q=/);
    expect(Object.keys(await fakeBrowser.storage.session.get(null))).toEqual([]);
  });
});

describe('names follow the choice', () => {
  it('labels, badges and the right-click item name the site the check opens on', () => {
    for (const variant of ['ai-mode', 'claude', 'gemini'] as const) {
      const s = { ...DEFAULT_SETTINGS, defaultProvider: 'webmode' as const, webmodeVariant: variant };
      expect(providerShortName('webmode', s)).toBe(webModeName(variant));
      expect(providerRunLabel('webmode', s)).toContain(webModeName(variant));
      const item = menuItems([], undefined, webModeName(variant)).find((i) => i.id === MENU_SELECTION_WEB);
      expect(item?.title).toBe(`Open selection in ${webModeName(variant)}`);
    }
  });

  it('settings accept the new choices and still read the old ones', () => {
    for (const v of ['ai-mode', 'overview', 'claude', 'gemini']) {
      expect(SettingsSchema.safeParse({ ...DEFAULT_SETTINGS, webmodeVariant: v }).success).toBe(true);
    }
    expect(SettingsSchema.safeParse({ ...DEFAULT_SETTINGS, webmodeVariant: 'bing' }).success).toBe(false);
  });
});
