import { defineUnlistedScript } from '#imports';
import { browser } from 'wxt/browser';

/**
 * Registered on gemini.google.com/app only after the user grants that site (Settings → On the web →
 * gemini.google.com). Gemini reads no prompt from its URL, so a web check opens
 * `gemini.google.com/app#wys-<token>` and this script trades the token for the question
 * (lib/webTab.ts) and types it into Gemini's message box. It never presses send; the user does.
 */
export default defineUnlistedScript(() => {
  void fill().catch((e: unknown) => console.warn('[wys] could not fill Gemini', e));
});

const EDITOR = 'rich-textarea [contenteditable="true"], .ql-editor[contenteditable="true"]';
const WAIT_MS = 20_000;

async function fill(): Promise<void> {
  const m = /^#wys-([0-9a-f-]{36})$/.exec(location.hash);
  if (!m) return;
  // The token is spent either way; take it out of the address so a reload or a shared link carries nothing.
  history.replaceState(history.state, '', location.pathname + location.search);
  const prompt: unknown = await browser.runtime.sendMessage({ type: 'wys:claim-web-prompt', token: m[1] });
  if (typeof prompt !== 'string' || !prompt) return;
  const box = await waitForEditor();
  if (!box) return;
  box.focus();
  // Gemini's editor keeps its own model of the text and follows input events; insertText goes through
  // them the way typing does, where setting textContent would leave the send button disabled.
  // Deprecated, but no other API inserts text into a contenteditable as a user edit.
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  if (!document.execCommand('insertText', false, prompt)) {
    box.textContent = prompt;
    box.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: prompt }));
  }
}

/** Gemini renders its editor after the app loads, sometimes well after document_idle. */
function waitForEditor(): Promise<HTMLElement | null> {
  const find = () => document.querySelector<HTMLElement>(EDITOR);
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
    observer.observe(document.documentElement, { childList: true, subtree: true });
    const timer = setTimeout(() => done(null), WAIT_MS);
  });
}
