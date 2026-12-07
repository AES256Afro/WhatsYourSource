import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fillGemini, GEMINI_EDITOR } from '@/lib/geminiFill';

const TOKEN = '123e4567-e89b-42d3-a456-426614174000';

function setup(hash: string, claimed: unknown = 'Is this true?') {
  const hist = { state: null, replaceState: vi.fn() };
  const claim = vi.fn(async () => claimed);
  const loc = { hash, pathname: '/app', search: '' };
  return { hist, claim, run: () => fillGemini({ doc: document, loc, hist, claim, waitMs: 200 }) };
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('gemini-fill (audit S2-C15)', () => {
  it('ignores an address without a well-formed token and asks for nothing', async () => {
    for (const hash of ['', '#wys-', '#wys-../../x', `#other-${TOKEN}`, `#wys-${TOKEN}x`]) {
      const t = setup(hash);
      expect(await t.run()).toBe(false);
      expect(t.claim).not.toHaveBeenCalled();
      expect(t.hist.replaceState).not.toHaveBeenCalled();
    }
  });

  it('takes the token out of the address, then types the question into the editor and never sends', async () => {
    document.body.innerHTML = '<rich-textarea><div contenteditable="true"></div></rich-textarea><button aria-label="Send message"></button>';
    const send = vi.fn();
    document.querySelector('button')!.addEventListener('click', send);
    const box = document.querySelector<HTMLElement>(GEMINI_EDITOR)!;
    const input = vi.fn();
    box.addEventListener('input', input);
    const t = setup(`#wys-${TOKEN}`);
    expect(await t.run()).toBe(true);
    expect(t.hist.replaceState).toHaveBeenCalledWith(null, '', '/app');
    expect(t.claim).toHaveBeenCalledWith(TOKEN);
    expect(box.textContent).toBe('Is this true?');
    expect(input).toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it('waits for an editor that appears late, and gives up quietly when none does', async () => {
    const late = setup(`#wys-${TOKEN}`);
    const done = late.run();
    setTimeout(() => (document.body.innerHTML = '<div class="ql-editor" contenteditable="true"></div>'), 20);
    expect(await done).toBe(true);
    expect(document.querySelector('.ql-editor')?.textContent).toBe('Is this true?');

    document.body.innerHTML = '';
    expect(await setup(`#wys-${TOKEN}`).run()).toBe(false);
  });

  it('types nothing when the background hands nothing over (spent, stale, or another site)', async () => {
    document.body.innerHTML = '<rich-textarea><div contenteditable="true"></div></rich-textarea>';
    const t = setup(`#wys-${TOKEN}`, null);
    expect(await t.run()).toBe(false);
    expect(document.querySelector(GEMINI_EDITOR)?.textContent).toBe('');
  });
});
