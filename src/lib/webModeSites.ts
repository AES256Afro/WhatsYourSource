/**
 * Addresses and markers of the Gemini handoff, shared by the panel, the background and gemini-fill.js.
 * Kept apart from webMode.ts so the fill script does not bundle the question code.
 */
export const GEMINI_APP_URL = 'https://gemini.google.com/app';
/** The optional host permission the user grants in Settings → On the web. */
export const GEMINI_ORIGIN = 'https://gemini.google.com/*';
/** Where gemini-fill.js is registered to run. */
export const GEMINI_APP_MATCH = 'https://gemini.google.com/app*';
/** A handoff tab opens at `GEMINI_APP_URL + GEMINI_HASH + token`. */
export const GEMINI_HASH = '#wys-';
/** The token is a `crypto.randomUUID()`. */
export const HANDOFF_TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
