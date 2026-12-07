import { defineUnlistedScript } from '#imports';
import { browser } from 'wxt/browser';
import { fillGemini } from '@/lib/geminiFill';

/**
 * Registered on gemini.google.com/app only while the user has granted that site (Settings → On the web;
 * see `syncGeminiAccess` in lib/webTab.ts). The work is in lib/geminiFill.ts.
 */
export default defineUnlistedScript(() => {
  void fillGemini({
    doc: document,
    loc: location,
    hist: history,
    claim: (token) => browser.runtime.sendMessage({ type: 'wys:claim-web-prompt', token }),
  }).catch((e: unknown) => console.warn('[wys] could not fill Gemini', e));
});
