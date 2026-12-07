import { GEMINI_HASH, HANDOFF_TOKEN } from './webModeSites';

/**
 * What gemini-fill.js does on gemini.google.com/app: trade the `#wys-<token>` in the address for the
 * question (lib/webTab.ts) and type it into Gemini's message box. It never presses send; the user does.
 * Kept here, apart from the entrypoint, so tests can run it against a document.
 */
export const GEMINI_EDITOR = 'rich-textarea [contenteditable="true"], .ql-editor[contenteditable="true"]';
const WAIT_MS = 20_000;

export type FillDeps = {
  doc: Document;
  loc: Pick<Location, 'hash' | 'pathname' | 'search'>;
  hist: Pick<History, 'replaceState' | 'state'>;
  claim: (token: string) => Promise<unknown>;
  waitMs?: number;
};

/** Resolves to whether the question was put in the box. */
export async function fillGemini({ doc, loc, hist, claim, waitMs = WAIT_MS }: FillDeps): Promise<boolean> {
  if (!loc.hash.startsWith(GEMINI_HASH)) return false;
  const token = loc.hash.slice(GEMINI_HASH.length);
  if (!HANDOFF_TOKEN.test(token)) return false;
  // The token is spent either way; take it out of the address so a reload or a shared link carries nothing.
  hist.replaceState(hist.state, '', loc.pathname + loc.search);
  const prompt = await claim(token);
  if (typeof prompt !== 'string' || !prompt) return false;
  const box = await waitForEditor(doc, waitMs);
  if (!box) return false;
  box.focus();
  // Gemini's editor keeps its own model of the text and follows input events; insertText goes through
  // them the way typing does, where setting textContent would leave the send button disabled.
  // Deprecated, but no other API inserts text into a contenteditable as a user edit.
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  const inserted = typeof doc.execCommand === 'function' && doc.execCommand('insertText', false, prompt);
  if (!inserted) {
    box.textContent = prompt;
    box.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: prompt }));
  }
  return true;
}

/** Gemini renders its editor after the app loads, sometimes well after document_idle. */
function waitForEditor(doc: Document, waitMs: number): Promise<HTMLElement | null> {
  const find = () => doc.querySelector<HTMLElement>(GEMINI_EDITOR);
  const now = find();
  if (now) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = (el: HTMLElement | null) => {
      observer.disconnect();
      clearTimeout(timer);
      resolve(el);
    };
    const observer = new MutationObserver(() => {
      const el = find();
      if (el) done(el);
    });
    observer.observe(doc.documentElement, { childList: true, subtree: true });
    const timer = setTimeout(() => done(null), waitMs);
  });
}
