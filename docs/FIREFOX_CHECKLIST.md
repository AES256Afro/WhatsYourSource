# Firefox manual checklist

Firefox has had no test run since 1.2. Playwright covers Chromium only. Run this list by hand before a Firefox (AMO) upload, on desktop Firefox 140 or newer, and note the version, the date and anything that failed at the bottom of the matching entry in `docs/SWEEPS.md`.

Setup: `npm run build:firefox`, then about:debugging → This Firefox → Load Temporary Add-on → the `manifest.json` in the Firefox build folder. Use a fresh profile so first-run shows.

## First run and settings

1. The sidebar opens on install with the first-run screen. Pick "On the web (no key)" and finish.
2. Settings → Gemini (your key): paste a key, press Verify. A good key says so; a wrong one says why.
3. Settings → On the web → Where it opens → Gemini. Press Allow. Firefox asks for gemini.google.com once. Refuse: the setting stays on the old choice and says access is needed. Allow: it switches to Gemini.
4. "Give back access to gemini.google.com" removes the grant; web checks move to Google AI Mode and the buttons say so.

## Page checks

5. Select text on a news article. The "Check source" chip appears; press it. The sidebar runs the check (with a key) or a new tab opens next to the article (web mode, with the arrow on the chip).
6. Right-click the selection: every item is there (Fact-check, Explain, Summarize, Timeline behind, Find flaws, Find more sources, saved questions, Open selection in …). Run two of them.
7. Right-click an image on another site than the page: "Fact-check this image". Firefox asks for that site; refuse once (a screenshot is used, with an "Allow … and check again" button), then allow.
8. Right-click inside a post on a social site: "Fact-check this post" reads the post, not the whole page.
   On a reply's own page (x.com/name/status/ID), "This page" in the panel checks that reply, not the first post of the thread.
9. `Alt+Shift+S` with text selected starts a check. Type `wys einstein insanity quote` in the address bar and press Enter.

## Web handoffs

10. Google AI Mode, Google search, claude.ai and Gemini each open with the question in place. claude.ai and Gemini show the quote between the marker lines and do not send it.
11. Gemini without access, started from the sidebar: the question is copied and Gemini opens; paste works.

## Private window

12. Open a private window and its sidebar. Settings show your real settings (they are read through the background).
13. History says it can't be shown in a private window. A check run there finishes and says it was not saved.
14. Back in a normal window, History has none of the private checks.

## History

15. Open a saved check with a saved page. Tab moves from the page controls to Re-check without entering the page; "Move keyboard focus into the saved page" goes in.
16. Export as spreadsheet and as JSON; both files open.

## Popup

17. The toolbar popup shows the current selection and both buttons. "Check in side panel" opens the sidebar and runs the check.
