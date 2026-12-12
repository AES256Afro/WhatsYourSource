import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CheckResult } from '@/lib/pipeline/schema';
import { ResultView } from '@/ui/components/ResultView';

/** "Save as image" and "Copy as image" in the result's footer: the PNG itself is checked in e2e. */

const png = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' });
const card = vi.hoisted(() => ({ render: vi.fn(), copy: vi.fn(), canCopy: vi.fn(() => true) }));
vi.mock('@/ui/resultCard', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/ui/resultCard')>()),
  resultCardPng: card.render,
  copyPng: card.copy,
  canCopyImage: card.canCopy,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const result: CheckResult = {
  id: 'r1',
  createdAt: Date.now(),
  input: { kind: 'text', text: 'the definition of insanity', pageUrl: 'https://medium.com/x', pageTitle: 'Why' },
  provider: { id: 'gemini', label: 'Gemini', model: 'gemini-3.8-flash' },
  narrative: 'Not Einstein.',
  verdict: { label: 'Misattributed', kind: 'misattributed', confidence: 'high', summary: 'Not Einstein.' },
  claims: [],
  sources: [],
  searchQueries: [],
  rawText: '',
  title: 'Einstein insanity quote',
};

let el: HTMLDivElement;
let root: Root;
let downloads: string[];
beforeEach(() => {
  el = document.createElement('div');
  document.body.append(el);
  root = createRoot(el);
  card.render.mockReset().mockResolvedValue(png);
  card.copy.mockReset().mockResolvedValue(undefined);
  card.canCopy.mockReset().mockReturnValue(true);
  downloads = [];
  URL.createObjectURL = vi.fn(() => 'blob:card');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push(this.download);
  });
});
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.restoreAllMocks();
});

const view = async () => {
  await act(async () => root.render(<ResultView result={result} onRecheck={() => undefined} webmodeVariant="ai-mode" onWebMode={async () => undefined} />));
};
const button = (name: string) => [...el.querySelectorAll('button')].find((b) => b.textContent === name);
const click = async (b: HTMLButtonElement | undefined) => {
  expect(b).toBeDefined();
  await act(async () => {
    b!.click();
    await new Promise((r) => setTimeout(r, 0));
  });
};

describe('Save as image', () => {
  it('draws the result and downloads it as a PNG named after the verdict and the check', async () => {
    await view();
    await click(button('Save as image'));
    expect(card.render).toHaveBeenCalledWith(result);
    expect(downloads).toEqual(['Misattributed-Einstein-insanity-quote.png']);
    expect(el.querySelector('[role="status"]')?.textContent).toContain('Image saved as a PNG download');
    // The action bar's Copy is for Markdown; it does not claim this as its own.
    expect(el.querySelector('button[aria-label="Copy as Markdown"]')?.textContent).toContain('Copy');
    expect(el.querySelector('button[aria-label="Copy as Markdown"]')?.textContent).not.toContain('Copied');
  });

  it('says why when the image could not be made, and downloads nothing', async () => {
    card.render.mockRejectedValue(new Error('This browser could not draw the image.'));
    await view();
    await click(button('Save as image'));
    expect(downloads).toEqual([]);
    expect(el.querySelector('[role="status"]')?.textContent).toContain('Couldn’t make the image: This browser could not draw the image.');
  });

  it('copies the image where the browser allows it, and offers no copy where it does not', async () => {
    await view();
    await click(button('Copy as image'));
    expect(card.copy).toHaveBeenCalledWith(png);
    expect(el.querySelector('[role="status"]')?.textContent).toContain('Image copied');

    card.copy.mockRejectedValue(new DOMException('Document is not focused.', 'NotAllowedError'));
    await click(button('Copy as image'));
    expect(el.querySelector('[role="status"]')?.textContent).toContain('Couldn’t copy the image. Use Save as image instead');

    card.canCopy.mockReturnValue(false);
    act(() => root.unmount());
    root = createRoot(el);
    await view();
    expect(button('Save as image')).toBeDefined();
    expect(button('Copy as image')).toBeUndefined();
  });
});
