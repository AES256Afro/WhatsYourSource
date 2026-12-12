import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { getEntry, isWebCheck, listEntries, resetDbForTests, saveWebCheck } from '@/lib/history/db';
import { DEFAULT_SETTINGS, type Settings } from '@/lib/storage/settings';
import { openWebFromPage } from '@/ui/webOpen';
import { importNotice } from '@/ui/components/HistoryView';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let el: HTMLDivElement;
let root: Root;
const ext = browser as unknown as { extension?: { inIncognitoContext?: boolean } };
let savedExt: typeof ext.extension;
beforeEach(() => {
  indexedDB = new IDBFactory();
  resetDbForTests();
  savedExt = ext.extension;
  el = document.createElement('div');
  document.body.append(el);
  root = createRoot(el);
});
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  ext.extension = savedExt;
  vi.restoreAllMocks();
});

const wait = (ms = 30) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
const button = (name: string | RegExp) =>
  [...el.querySelectorAll('button')].find((b) => (typeof name === 'string' ? b.textContent === name : name.test(b.textContent ?? '')));
const quote = { kind: 'text' as const, text: 'The definition of insanity is doing the same thing', pageUrl: 'https://medium.com/@a/b', pageTitle: 'Why' };

describe('recording a check opened on the web', () => {
  it('writes what was asked and where once the tab has opened, with the question the page was sent', async () => {
    vi.spyOn(fakeBrowser.tabs, 'create').mockResolvedValue({} as never);
    const r = await openWebFromPage(quote, 'claude', { id: 'explain' }, { record: Promise.resolve(true) });
    expect(r.ok).toBe(true);
    const [row] = await listEntries();
    expect(row && isWebCheck(row) ? [row.variant, row.input.ask, row.site] : null).toEqual(['claude', { id: 'explain' }, 'medium.com']);
  });

  it('writes nothing for a private window, for Compare in (no record), or from a Firefox private window page', async () => {
    vi.spyOn(fakeBrowser.tabs, 'create').mockResolvedValue({} as never);
    await openWebFromPage(quote, 'ai-mode', undefined, { record: Promise.resolve(false) });
    await openWebFromPage(quote, 'ai-mode');
    ext.extension = { ...(savedExt ?? {}), inIncognitoContext: true };
    await openWebFromPage(quote, 'ai-mode', undefined, { record: true });
    expect(await listEntries()).toEqual([]);
  });

  it('writes nothing when the tab could not be opened', async () => {
    vi.spyOn(fakeBrowser.tabs, 'create').mockRejectedValue(new Error('no window'));
    const r = await openWebFromPage(quote, 'ai-mode', undefined, { record: true });
    expect(r).toEqual({ ok: false, note: 'Could not open Google AI Mode: no window' });
    expect(await listEntries()).toEqual([]);
  });
});

describe('History with web checks and import', () => {
  it('lists a web check by where it opened, not by a verdict', async () => {
    await saveWebCheck(quote, { variant: 'claude' }, { id: 'factcheck' });
    const { HistoryView } = await import('@/ui/components/HistoryView');
    await act(async () => root.render(<HistoryView onOpen={() => undefined} />));
    await wait();
    const row = button(/definition of insanity/)!;
    expect(row.textContent).toContain('On the web');
    expect(row.textContent).toContain('Opened in claude.ai. The answer is on that site.');
    expect(el.textContent).toContain('1 check');
  });

  it('imports an export file from the Import button and says what it did', async () => {
    const onImported = vi.fn();
    const { HistoryView } = await import('@/ui/components/HistoryView');
    await act(async () => root.render(<HistoryView onOpen={() => undefined} onImported={onImported} />));
    await wait();
    const file = new File(
      [
        JSON.stringify({
          version: 2,
          exportedAt: 'x',
          checks: [],
          web: [{ source: 'web', id: 'w1', createdAt: 5, input: quote, variant: 'ai-mode', note: 'from my other laptop' }, { id: 'broken' }],
        }),
      ],
      'whatsyoursource-history.json',
      { type: 'application/json' },
    );
    const input = el.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));
    await wait(80);
    expect(el.textContent).toContain('Imported 1 check. 1 row couldn’t be read.');
    await wait();
    expect(button(/definition of insanity/)?.textContent).toContain('On the web');
    expect(onImported).toHaveBeenCalledOnce();
    expect((await getEntry('w1'))?.note).toBe('from my other laptop');
  });

  it('says so, and writes nothing, for a file that is not an export', async () => {
    const { HistoryView } = await import('@/ui/components/HistoryView');
    await act(async () => root.render(<HistoryView onOpen={() => undefined} />));
    await wait();
    const input = el.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, 'files', { value: [new File(['{"checks":[]}'], 'other.json')], configurable: true });
    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));
    await wait(50);
    expect(el.textContent).toContain('Import failed: This file is not a WhatsYourSource history export.');
    expect(await listEntries()).toEqual([]);
  });

  it('words the result of an import', () => {
    expect(importNotice({ added: 3, present: 0, unreadable: 0, withoutPage: 0 })).toBe('Imported 3 checks.');
    expect(importNotice({ added: 0, present: 2, unreadable: 0, withoutPage: 0 })).toBe('Nothing new to import. 2 were already in History.');
    expect(importNotice({ added: 1, present: 1, unreadable: 2, withoutPage: 1 })).toBe(
      'Imported 1 check. 1 was already in History. 2 rows couldn’t be read. 1 check without the saved page (out of space).',
    );
    expect(importNotice({ added: 0, present: 0, unreadable: 0, withoutPage: 0 })).toBe('No checks found in the file.');
  });
});

describe('a web check opened from History', () => {
  const withKey: Settings = { ...DEFAULT_SETTINGS, providers: { ...DEFAULT_SETTINGS.providers, gemini: { ...DEFAULT_SETTINGS.providers.gemini, apiKey: 'k' } } };

  async function open(settings?: Settings) {
    const web = await saveWebCheck(quote, { variant: 'claude' }, { id: 'explain' });
    const onRunWith = vi.fn();
    const onDeleted = vi.fn();
    const { DetailView } = await import('@/ui/components/DetailView');
    await act(async () =>
      root.render(
        <DetailView
          id={web.id}
          onRecheck={() => undefined}
          onDeleted={onDeleted}
          webmodeVariant="ai-mode"
          onWebMode={async () => undefined}
          settings={settings}
          onRunWith={onRunWith}
        />,
      ),
    );
    await wait();
    return { web, onRunWith, onDeleted };
  }

  it('shows the question and where it went, opens it again there without a second History row, and keeps a note', async () => {
    const create = vi.spyOn(fakeBrowser.tabs, 'create').mockResolvedValue({} as never);
    const { web } = await open();
    expect(el.textContent).toContain('Question asked');
    expect(el.textContent).toContain('The answer is on claude.ai and was not saved here.');
    // No provider is set up: the only way to see an answer is the site.
    expect(button(/Check with/)).toBeUndefined();
    await act(async () => button(/Open again in claude.ai/)!.click());
    await wait();
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ url: expect.stringMatching(/^https:\/\/claude\.ai\/new\?q=/) }));
    expect(el.textContent).toContain('Opened in a new claude.ai tab. Press send there.');
    expect(await listEntries()).toHaveLength(1);

    const note = el.querySelector('textarea')!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
      set.call(note, 'Claude said it is misattributed');
      note.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => note.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));
    await wait();
    expect((await getEntry(web.id))?.note).toBe('Claude said it is misattributed');
  });

  it('offers to run the check here when a provider is set up', async () => {
    const { web, onRunWith } = await open(withKey);
    await act(async () => button(/Check with Gemini/)!.click());
    expect(onRunWith).toHaveBeenCalledWith(web.input, 'gemini');
  });

  it('deletes it after asking', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { web, onDeleted } = await open();
    await act(async () => button(/Delete/)!.click());
    await wait();
    expect(onDeleted).toHaveBeenCalledOnce();
    expect(await getEntry(web.id)).toBeUndefined();
  });
});
