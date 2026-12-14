import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShareOptions } from '@/lib/history/shareImage';
import type { CheckResult } from '@/lib/pipeline/schema';
import { ResultView } from '@/ui/components/ResultView';

/** "Make image to share" on a result, and the screen it opens. The PNG itself is checked in e2e. */

const png = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' });
const card = vi.hoisted(() => ({ share: vi.fn(), copy: vi.fn(), canCopy: vi.fn(() => true) }));
vi.mock('@/ui/resultCard', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/ui/resultCard')>()),
  shareImagePng: card.share,
  copyPng: card.copy,
  canCopyImage: card.canCopy,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const base: CheckResult = {
  id: 'r1',
  createdAt: Date.now(),
  input: { kind: 'text', text: 'the definition of insanity', pageUrl: 'https://medium.com/x', pageTitle: 'Why', ask: { id: 'factcheck' } },
  provider: { id: 'gemini', label: 'Gemini', model: 'gemini-3.8-flash' },
  narrative: 'Not Einstein.',
  verdict: { label: 'Misattributed', kind: 'misattributed', confidence: 'high', summary: 'Einstein never said this.' },
  claims: [],
  sources: [{ id: 1, title: 'QI', url: 'https://quoteinvestigator.com/2017/03/23/same/', domain: 'quoteinvestigator.com', verified: true }],
  evidence: { for: [], against: ['It first appears in print in 1981.'] },
  searchQueries: [],
  rawText: '',
  title: 'Einstein insanity quote',
};
const NOTE = 'Einstein never said this. It first appears in print in 1981.';

let el: HTMLDivElement;
let root: Root;
let downloads: string[];
let clipboard: string[];
let dark = false;
beforeEach(() => {
  el = document.createElement('div');
  document.body.append(el);
  root = createRoot(el);
  card.share.mockReset().mockResolvedValue({ png, truncated: false, width: 1200, height: 675 });
  card.copy.mockReset().mockResolvedValue(undefined);
  card.canCopy.mockReset().mockReturnValue(true);
  downloads = [];
  clipboard = [];
  dark = false;
  URL.createObjectURL = vi.fn(() => 'blob:share');
  URL.revokeObjectURL = vi.fn();
  window.matchMedia = ((q: string) => ({ matches: dark && q.includes('dark') })) as unknown as typeof window.matchMedia;
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t: string) => (clipboard.push(t), Promise.resolve()) } });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push(this.download);
  });
});
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.restoreAllMocks();
});

const wait = async (ms = 60) => {
  for (let i = 0; i < 4; i++)
    await act(async () => {
      await new Promise((r) => setTimeout(r, ms));
    });
};
const view = async (result: CheckResult = base) => {
  await act(async () => root.render(<ResultView result={result} onRecheck={() => undefined} webmodeVariant="ai-mode" onWebMode={async () => undefined} />));
};
const button = (name: string) => [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === name);
const open = async (result: CheckResult = base) => {
  await view(result);
  await act(async () => button('Make image to share')!.click());
  await wait();
};
const lastOptions = () => card.share.mock.calls.at(-1) as [CheckResult, ShareOptions, boolean];
const select = async (label: string, value: string) => {
  const s = el.querySelector<HTMLSelectElement>(`#${el.querySelector(`label[for$="-${label}"]`)!.getAttribute('for')!.replace(/:/g, '\\:')}`)!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(s, value);
    s.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await wait();
};
const checkbox = (label: string) => [...el.querySelectorAll('label')].find((l) => l.textContent?.trim().startsWith(label))!.querySelector('input')!;

describe('Make image to share', () => {
  it('is offered on a result with a structured answer, and not without one or for an account’s posts', async () => {
    await view();
    expect(button('Make image to share')).toBeDefined();
    await view({ ...base, id: 'r2', degraded: true });
    expect(button('Make image to share')).toBeUndefined();
    await view({
      ...base,
      id: 'r3',
      input: {
        kind: 'page',
        url: 'https://x.com/ridgeline_rpt',
        title: '@ridgeline_rpt on X',
        account: { site: 'x.com', handle: 'ridgeline_rpt', posts: [] },
        ask: { id: 'account-recent' },
      },
    });
    expect(button('Make image to share')).toBeUndefined();
    expect(button('Save as image')).toBeUndefined();
  });

  it('opens on the note for replies, drawn from the check’s own words in the panel’s colors', async () => {
    await open();
    expect(el.querySelector('h2')?.textContent).toBe('Image to share');
    expect(document.activeElement).toBe(el.querySelector('h2'));
    const [result, options, isDark] = lastOptions();
    expect(result).toBe(base);
    expect(options).toEqual({ layout: 'note', subject: false, sources: true, date: true, brand: true, text: NOTE });
    expect(isDark).toBe(false);
    expect(el.querySelector('img')?.getAttribute('src')).toBe('blob:share');
    expect(el.querySelector('img')?.getAttribute('alt')).toContain('Misattributed');
    expect(el.textContent).toContain('The note always says a reader shared it.');
    expect(el.textContent).toContain('nothing is sent anywhere');
    // No dated events in this check, so no timeline layout.
    expect([...el.querySelectorAll('select')[0]!.options].map((o) => o.value)).toEqual(['note', 'correction', 'sides']);
  });

  it('starts in dark when the panel is dark, and redraws when the colors change', async () => {
    dark = true;
    await open();
    expect(lastOptions()[2]).toBe(true);
    await select('colors', 'light');
    expect(lastOptions()[2]).toBe(false);
  });

  it('redraws for another layout, with what was checked and the line beside the verdict', async () => {
    await open();
    await select('layout', 'correction');
    expect(lastOptions()[1]).toMatchObject({ layout: 'correction', subject: true, text: 'Einstein never said this.' });
    await select('layout', 'sides');
    expect(lastOptions()[1]).toMatchObject({ layout: 'sides', subject: true });
    expect(checkbox('What was checked').disabled).toBe(true);
  });

  it('leaves out what is unticked', async () => {
    await open();
    for (const [label, key] of [
      ['Sources', 'sources'],
      ['Date checked', 'date'],
      ['WhatsYourSource name', 'brand'],
    ] as const) {
      await act(async () => checkbox(label).click());
      await wait();
      expect(lastOptions()[1][key], label).toBe(false);
    }
    await act(async () => checkbox('What was checked').click());
    await wait();
    expect(lastOptions()[1].subject).toBe(true);
  });

  it('takes the user’s wording, and gives the check’s back', async () => {
    await open();
    const box = el.querySelector('textarea')!;
    expect(box.value).toBe(NOTE);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, 'He never said it.');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await wait();
    expect(lastOptions()[1].text).toBe('He never said it.');
    expect(el.textContent).toContain('Your wording.');
    await act(async () => button('Use the check’s words')!.click());
    await wait();
    expect(lastOptions()[1].text).toBe(NOTE);
    // The note's wording and the verdict line are kept apart.
    await select('layout', 'correction');
    expect(el.querySelector('textarea')!.value).toBe('Einstein never said this.');
  });

  it('copies the picture that is on screen, saves it under the check’s name, and copies a line with the source', async () => {
    await open();
    const drawn = card.share.mock.calls.length;
    await act(async () => button('Copy image')!.click());
    expect(card.copy).toHaveBeenCalledWith(png);
    expect(el.querySelector('[role="status"]')?.textContent).toBe('Image copied. Paste it into your reply or post');
    await act(async () => [...el.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Save PNG')!.click());
    expect(downloads).toEqual(['Misattributed-Einstein-insanity-quote-note.png']);
    await act(async () => [...el.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Copy reply text')!.click());
    expect(clipboard).toEqual([`${NOTE}\nSources: https://quoteinvestigator.com/2017/03/23/same/`]);
    expect(card.share.mock.calls.length).toBe(drawn);
  });

  it('says so when the picture could not be copied or drawn', async () => {
    card.copy.mockRejectedValue(new Error('denied'));
    await open();
    await act(async () => button('Copy image')!.click());
    expect(el.querySelector('[role="status"]')?.textContent).toBe('Couldn’t copy the image. Use Save PNG instead');
    card.share.mockRejectedValue(new Error('no canvas'));
    await select('layout', 'correction');
    expect(el.querySelector('[role="alert"]')?.textContent).toBe('Couldn’t draw the image: no canvas');
    expect(button('Copy image')!.disabled).toBe(true);
  });

  it('offers only Save where the browser cannot copy an image, and says when text was shortened', async () => {
    card.canCopy.mockReturnValue(false);
    card.share.mockResolvedValue({ png, truncated: true, width: 1200, height: 675 });
    await open();
    expect(button('Copy image')).toBeUndefined();
    expect([...el.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Save PNG')!.className).toContain('wys-btn-primary');
    expect(el.textContent).toContain('Some text was shortened to fit.');
  });

  it('goes back to the result by its button or Escape, with focus on the button that opened it', async () => {
    await open();
    await act(async () => el.querySelector<HTMLButtonElement>('[aria-label="Back to the result"]')!.click());
    expect(button('Make image to share')).toBeDefined();
    expect(document.activeElement).toBe(button('Make image to share'));
    await act(async () => button('Make image to share')!.click());
    await wait();
    const outer = vi.fn();
    document.addEventListener('keydown', outer);
    await act(async () => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    document.removeEventListener('keydown', outer);
    expect(button('Make image to share')).toBeDefined();
    // The panel's own Escape (to Home) never saw it.
    expect(outer).not.toHaveBeenCalled();
  });
});
