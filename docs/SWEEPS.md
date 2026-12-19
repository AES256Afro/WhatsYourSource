# Sweep ledger

Rules (from `MILESTONES.md` §4): each sweep reads its whole surface, fixes what it finds, adds a regression test where possible, and logs here. A category leaves the loop after three consecutive clean sweeps.

## Decisions needed

- **Firefox chip behaviour.** Firefox refuses `sidebarAction.open()` from a message handler, so a chip click there opens a small panel *window* (now reused, not stacked) while the context menu and shortcut open the real sidebar. Options: accept (current), or make the chip on Firefox open Google AI Mode / show a hint to use the shortcut. Your call.
- **License.** I added an MIT `LICENSE` under the name "AES256Afro" because the stores and AMO's source submission require one. Change the name or the license if you want something else (Apache-2.0 adds a patent grant; GPL would force forks to stay open).

## Stage 1 status — closed 2026-11-07 after 8 sweeps (by decision; see sweep 8)

| Category | Sweeps run | Consecutive clean | Retired |
|---|---|---|---|
| Code | 8 | 0 | closed |
| Bug | 8 | 0 | closed |
| Security | 8 | 0 (clean in 6 and 7) | closed |

## Stage 2 status

| Category | Sweeps run | Consecutive clean | Retired |
|---|---|---|---|
| Readability | 3 | 0 | retired after 3 (user's rule) |
| Usability | 3 | 0 | retired after 3 (user's rule) |
| Visual | 3 | 0 | retired after 3 (user's rule) |
| Quality of life | 3 | 0 | retired after 3 (user's rule) |
| Platform features | 3 | 0 | retired after 3 (user's rule) |
| Optimization | 3 | 0 | retired after 3 (user's rule) |

Stage 2 closed 2026-11-07 after sweep 3 of every category. As with Stage 1, the owner's instruction ("at least three times each, then remove from the loop") supersedes the three-consecutive-clean criterion written in MILESTONES §M6; no sweep 3 came back clean, and every finding was either fixed or recorded below with the reason it was declined or deferred.

---

## Log

### 2026-11-07 · Code sweep 1

Surface: whole `src/`, `tests/`, configs. Tooling added first: ESLint (typescript-eslint strict + stylistic, type-checked; react-hooks) and Prettier; `npm run lint`, `npm run format`. First lint run: 94 problems, 39 auto-fixable.

Findings and fixes:
- `src/ui/App.tsx`: ref written during render (`settingsRef.current = settings`) → moved into an effect.
- `src/ui/components/CheckingView.tsx`: `import` in the middle of the file; `useState(Date.now())` evaluated every render → import hoisted, lazy initializer.
- `src/ui/components/settings/primitives.tsx`: "sync state from props" via `useEffect(setState)` in two inputs → shared `useDraft` derived-state hook; `Toggle.onChange` optional so disabled toggles need no no-op.
- `src/ui/components/DetailView.tsx`: object URL created inside an effect with setState → `useMemo` + cleanup effect.
- `src/ui/components/settings/GeminiCard.tsx`, `AnthropicCard.tsx`: "verified" status stuck to the key it was run for; status is now derived and resets when the key changes.
- Untyped `browser.tabs.sendMessage` replies in 5 places → `unknown` + zod (`LocateImageReplySchema` added to the protocol).
- `src/lib/image/provenance.ts`: `String(v)` on an unknown that could be an object → explicit primitive handling.
- `src/lib/pipeline/runCheck.ts`, `schema.ts`, `providers/openaiCompat.ts`: `JSON.parse` results typed `any` → `unknown` with narrowing; `String(args.query ?? '')` → `str()` helper.
- `src/lib/post/extract.ts`: dead `?? undefined` after a non-nullable expression.
- `tsconfig.json`: `playwright.config.ts` added to `include` so the type-aware linter can see it.
- Whole tree formatted with Prettier (one-time, separate commit).

`clean: no`

### 2026-11-07 · Bug sweep 1

Findings and fixes:
- `src/entrypoints/background.ts`: the keyboard command awaited `loadSettings()` before `openPanel()`, losing the user gesture so Chrome fell back to a detached window. The background now keeps a copy of the public settings in memory (loaded at start, updated on `storage.onChanged`) and decides synchronously.
- Chip/shortcut with Google AI Mode as the trigger or default opened an empty side panel *and* a google.com tab. New `pageTriggerTarget()` rule (web if either the trigger setting or the default provider is web mode); the content script sends `wys:open-webmode` and the background never opens the panel in that case. Context-menu items follow only the default-provider setting (the trigger setting is labelled as applying to the shortcut and the chip), corrected in sweep 7.
- `mergeSettings` discarded all settings on one invalid field → per-field reset guided by zod issue paths (`tests/unit/settings-storage.test.ts`).
- Paste box attributed pasted text to the current tab's URL → no page URL; prompt says "pasted text (origin unknown)" (`tests/unit/prompts.test.ts`).
- Context menus: "Check source of this post/page" also appeared on selections and images, giving four items → now only on `page` and `link` contexts.
- `Ctrl+Shift+S` is Firefox's screenshot shortcut and `Cmd+Shift+S` is taken on macOS → default is `Alt+Shift+S`; every label reads the live binding through `browser.commands.getAll()` (`src/lib/shortcut.ts`, `useShortcutLabel`).
- Progress row said "Searched Google" for every provider → "Searched".
- `fetchPage.ts`: abort listener leaked per call → `AbortSignal.any` + `AbortSignal.timeout`.

`clean: no`

### 2026-11-07 · Security sweep 1

Findings and fixes:
- API keys were inside the `settings` object that the content script loads on every page. Keys now live under a separate `secrets` storage key; the content script and background read only the public half (`loadPublicSettings`); old installs are migrated on first load (`tests/unit/settings-storage.test.ts`).
- `fetch_page` (the local-model tool) fetched any URL the model named from the extension origin, reachable by prompt injection from page content. New policy: public http(s) hosts only (no loopback, RFC1918, link-local, CGNAT, `.local`/`.internal`, bare names, numeric spellings, mapped IPv6), the user's own model and SearXNG hosts are blocked, redirects are not followed (sweep 4), bodies are capped at 2 MB (`isPublicHttpUrl`, `assertFetchAllowed`, `tests/unit/security.test.ts`). Residual risk noted: a public host that redirects to a private one is only detected after the response arrives; the body is then discarded.
- "Open snapshot in a tab" rendered stored HTML from a `blob:` URL carrying the extension origin → new `snapshot.html` page renders it in the same sandboxed, CSP'd frame as the panel.
- Snapshot sanitizer allowed `data:` as a link target → DOMPurify hook drops `data:` hrefs at capture; `buildSnapshotSrcdoc` also strips any non-http(s) href as a second line (covers old snapshots). `ping` attribute and `<math>` forbidden too.
- Gemini Search Suggestions frame had no CSP of its own → `default-src 'none'; img-src https: data:; style-src 'unsafe-inline'`.
- `LICENSE` (MIT) added; needed for AMO source submission and the store listings.

Checked and found fine: message validation with zod on every boundary; model output rendered as text only; `credentials: 'omit'` on image fetches; keys sent in headers not URLs; `anthropic-dangerous-direct-browser-access` is appropriate for a BYOK extension; no remote code; `npm audit` pending (next sweep).

`clean: no`

### 2026-11-07 · Live verification (part of bug sweep 2)

- Google AI Mode `udm=50`: works (AI Mode tab renders the question and streams an answer).
- Google Lens `lens.google.com/uploadbyurl?url=`: works (redirects to Lens results with Exact/Visual matches).
- TinEye `tineye.com/search?url=`: serves a Cloudflare browser check first in a headless pane; a normal browser passes it. Kept.
- Gemini models (aistudio.google.com/docs/models, 2026-11-07): `gemini-3.8-flash` current, `gemini-3.6-flash`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite` stable, `gemini-4-argon` is the new flagship; 2.5 series deprecated and routed to 3.x from 2026-12-01; 2.0 series shut down. Menu updated (Argon added); the Verify button still lists whatever the key can use.
- Gemini pricing (aistudio.google.com/docs/pricing): the table in `pricing.ts` was double the current price for 3.8 Flash ($0.75/$3.75 per 1M, not $1.50/$7.50). Updated; longest-prefix matching so Flash-Lite is not priced as Flash; test added. Grounding: 5,000 free/month shared across Gemini 3+, then $14/1k — unchanged.
- `npm audit`: 0 vulnerabilities in production dependencies (what ships). 12 remain in dev-only tooling (web-ext's `fx-runner`/`shell-quote`, `sharp`'s libvips for the icon script, `minimatch`, `deepmerge`); none runs in the extension.

### 2026-11-07 · Code sweep 2

- `PanelApis` + open-the-panel logic duplicated in background and popup → `src/lib/panel.ts` `openPanelSync()`.
- `hostOf()` duplicated in `ErrorView` and `LocalCard` → `src/lib/util/url.ts`.
- `App.tsx`: `as { srcUrl: string }` cast replaced by narrowing.

`clean: no`

### 2026-11-07 · Bug sweep 2

- **Firefox local models were broken**: Firefox's MV3 default extension CSP is `script-src 'self'; upgrade-insecure-requests`, which rewrites `http://localhost:11434` to `https://` and every Ollama/LM Studio call fails. Explicit `content_security_policy.extension_pages` set for both browsers (`wxt.config.ts`).
- Chip appeared while selecting text inside inputs, textareas and contenteditable editors (the user's own typing) → suppressed.
- Home view subscribed to `tabs.onUpdated` for every tab and every change, sending a message each time → only a completed load of the active tab.
- "Open all" sources used `window.open` in a loop, which popup blockers stop after the first → `tabs.create` with `active: false`.

`clean: no`

### 2026-11-07 · Security sweep 2

- Extension pages CSP now also `object-src 'none'; base-uri 'none'; frame-ancestors 'none'` (Chrome's default allowed `object-src 'self'`).
- Reviewed and fine: generated manifests for both browsers (no `web_accessible_resources`, `<all_urls>` optional, `storage.session` not exposed to content scripts, `sidebar_action.open_at_install` off); the Gemini key is sent only as a header to `generativelanguage.googleapis.com`; the popup and panel validate every tab reply.

`clean: no`

### 2026-11-07 · Sweep 3 (code, bug, security) — with two independent read-only audits

Two fresh-context auditors (one bug lens, one security lens) read the whole tree. Everything they found was fixed in this sweep; their "checked and sound" lists are kept as regression intent.

**Process finding (code)**: the sweep-2 patch script aborted midway and four fixes logged as done had never landed (CSP, chip-in-editable-fields, `tabs.onUpdated` filter, open-all via `tabs.create`). Caught by the security auditor. Re-applied, and the ledger now only records a fix after the build that contains it is green. A CSP presence check is part of the manifest review below.

**Security**
- Image metadata (EXIF/XMP/IPTC/PNG text, author-controlled) was handed to the model as "trustworthy facts" → split into measured facts (dimensions, format, C2PA presence, field count) and an `untrusted('metadata')` block; the system prompt says attributes are data too. Test: `prompts.test.ts` "page-derived fields".
- `fetch_page` could be steered by injected page text to any public URL carrying the checked content (exfiltration) and the fetched page was then shown as a *verified* source → the tool now only reads URLs that this run's `web_search` returned or that the checked content itself linked; anything else is refused with a hint to search first.
- Pasted text, re-checks and popup/shortcut checks snapshotted *whatever tab was active* (a bank page could land in history) → `captureFromTab` requires the input's page URL and refuses when the content script reports a different URL; pasted text never snapshots.
- Page-derived strings (title, URL, site, author, time, permalink, image and link lists) sat outside the untrusted block and some were unbounded (`<time datetime>` of any length) → all moved inside `untrusted()` blocks or attributes; `LIMITS` in the protocol bound every field, producers truncate first; `permalink`, `images[]`, `links[]` must be http(s).
- The untrusted delimiter could be closed by content (`</untrusted_content>` in a selection) → delimiters in body and attributes are defanged; attribute quotes escaped. Test in `security.test.ts`.
- Raw search/grounding URLs were not scheme-checked before becoming links; `absolute()` in the extractor accepted `javascript:` permalinks → `buildSources` filters with `isHttpUrl`, the extractor returns only http(s), `InputCard` links only http(s) and only renders http/data-image/blob sources.
- A page could create a selection under the pointer so a click meant for the page landed on the chip → the chip shows only within 1.5 s of a trusted `pointerup`/`keyup`, and never inside editable elements.
- Plain-http non-local endpoints sent the API key in cleartext without a word → red warning in the Local card.
- `isPublicHttpUrl` gaps: 192.0.0.0/24, 198.18.0.0/15, 6to4 and NAT64 embeddings; mapped IPv4 was blocked by accident (serialized as `::ffff:7f00:1`) → proper IPv6 expansion; tests for all forms.
- Accepted risk, documented: DNS rebinding (public name resolving to a private address) cannot be detected from an extension page.

**Bugs**
- Starting a check while another streamed left the UI on "Cancelled" for the whole new run (the aborted run's error landed after the new run's view change) → every run carries a token; a superseded run never writes to state again.
- One job ran in every open panel (per-window side panels/sidebars + the fallback window): double provider calls, double history rows → jobs carry `windowId`; panels take only their own.
- The fallback popup window stacked a new window per chip click (Firefox: `sidebarAction.open` cannot be called from a message handler, so the chip always falls back; Chrome sometimes) → an existing panel window is focused instead. Firefox users get a window from the chip and the sidebar from the menu/shortcut; noted in README.
- Model JSON with a `null` source URL or an empty claim text failed the whole parse, triggered the repair pass and then "degraded" → nulls and empties are dropped per item; `label`/`summary` default.
- `visibleText` used `innerText` on a detached clone (= `textContent`, no line breaks) so SPA posts glued author, time and paragraphs together → a walker inserts breaks after block elements. Test in `post.test.ts`.
- Background settings copy is defaults right after a service-worker restart → the shortcut handler re-reads settings in its async half and routes to web mode correctly; empty-page inputs (restricted tabs) are dropped.
- `updateSettings` read-modify-write raced (blur-commit + click) → serialized through a promise chain. Test in `settings-storage.test.ts`.
- Snapshot storage limit input rewrote itself on every keystroke ("5" → 10 → "100") → draft input, committed on blur/Enter.
- Gemini status said "with Google Search" when only URL context was on; auth hint mentioned "AIza" for every provider; settings copy said "only to the default provider" (false with fallback or a search tool); "not set" shortcut rendered as "press not set"; cost footer showed a search charge free-tier users never pay → all reworded (now "up to ≈ $x" with a tooltip).
- Original-source card could link to a *different* page on the same domain through a grounding redirect → links only on an exact URL match.
- Inline (`data:`) images produced a multi-megabyte google.com URL and dead reverse-image links → AI Mode gets a description, reverse-image row explains and hides.
- History "Yesterday" was off by an hour after DST; dates older than a year lacked the year → calendar arithmetic, year shown when it differs.
- `https://localhost` counted as local but has no host permission → only `http://` localhost is "local"; https gets the Allow note.
- Parking a check behind "needs setup" never ran it after the key was entered → "Check now" button appears once a provider is ready.
- SearXNG forced `language=en` → removed.
- `repairJson` replaced smart quotes inside string values, making a near-valid block worse → tried last.

`clean: no` (all three categories)

### 2026-11-07 · Sweep 4 (code, bug, security) — fresh-context review of everything changed since `fe50500`

A reviewer who had not seen the earlier sweeps read the full diff. Findings were all consequences of sweep-3 fixes, which is exactly what this pass is for.

- **Regression (bug, confirmed)**: the per-window job filter dropped every job delivered to the fallback panel *window* (the normal chip path on Firefox; Chrome when the gesture expired), because that window has its own window id → a panel that is itself a tab (the fallback window) now accepts any job; side panels and sidebars still take only their window's.
- **Regression (bug, confirmed)**: the new `LIMITS` were enforced by the schema but tab titles/URLs from the browser were never truncated (an X status title runs past 300 characters) → the job was silently rejected. `clampInput()` at `enqueueJob`, `clampSelection()` for selection replies and the injected reader; test added.
- **Regression (bug, confirmed)**: the chip's trusted-input window hid it after a drag-select slower than 1.5 s (pointerup fires no `selectionchange`) → pointerup/keyup re-evaluate; pointerdown/keydown also count.
- Incomplete fix (bug): `originalSource.title: null` still failed the whole parse → nullish like its siblings; test added.
- Incomplete fix (security): `author` from a page's `author` attribute was unclamped → clamped; test added.
- Too strict (bug): a local model could never `fetch_page` the page the selection came from, and an `http` hit requested as `https` was refused → the page URL is readable, keys are scheme-insensitive.
- Security: `redirect: 'follow'` still *sent* a request to a redirect target before the policy check → `redirect: 'manual'`; a redirecting page is reported to the model as moved. Ledger wording corrected: redirects are not followed.
- `minimum_chrome_version: 116` (sidePanel needs 114, `AbortSignal.any` 116) so Chrome 114–115 users get a clear install refusal rather than a misleading network error.
- Comment accuracy: `storage.onChanged` still delivers the `secrets` change payload to the content script's isolated world; it is ignored, never kept, and the comment now says so.

Verified sound by the reviewer (kept as regression intent): run tokens in `App.tsx`; lenient per-field settings merge and the secrets migration; serialized updates; no double-open between the chip's web-mode path and the panel; snapshot URL matching tolerates fragments, trailing slashes, `www.` and tracking params; `isPublicHttpUrl` on mapped/6to4/NAT64/odd spellings; `untrusted()` framing; schema preprocessing types; the text walker; `ownHosts`; e2e and preview fixtures still consistent.

`clean: no` (bug, security); `clean: no` (code: one comment)

### 2026-11-07 · Sweep 5 (code, bug, security) — fresh-context whole-tree audit, confirmed-only bar

- **Security (confirmed)**: the `fetch_page` allow-list compared URLs after tracking-parameter stripping, so `hit?utm_content=<the selection>` matched the stored hit and was fetched verbatim: an exfiltration channel. The readable set is now a map from identity to the URL *as the search returned it*, and that stored URL is what gets fetched and cited; the model's spelling is never used. Test: `security.test.ts` "fetch_page readable set".
- **Security/privacy (confirmed)**: both screenshot paths captured the window's *active* tab after an `await`, so a tab switch during capture could store a screenshot of another page → both verify the active tab is still the job's tab first.
- **Bug (confirmed)**: a sidebar and a fallback panel window for the same browser window both ran the same job → jobs are claimed (write claim, wait, confirm) before running; at most one panel runs.
- **Bug (confirmed)**: the SSE parser normalised CRLF per chunk, so a `\r\n\r\n` split across chunks merged two events and both were lost → normalised on the accumulated buffer; test added.
- **Bug (confirmed)**: the content script's "nothing selected" reply was unclamped → clamped (long X titles no longer blank the "This page" card).
- **Bug (confirmed)**: an inline `data:` image over the schema limit was enqueued and silently dropped → clamped to a sentinel; the screenshot path locates the right-clicked element; test added.
- **Bug (confirmed)**: the screenshot crop used the image's full height even when part of it was scrolled off, sending neighbouring page pixels as "the image" → crop intersected with the viewport.
- **Bug (confirmed)**: inside the fallback panel window `getTargetTab()` returned the panel's own tab, so "This page" and the selection card never appeared there → falls back to the last focused normal window's active tab.
- **Code (confirmed)**: a `hostOf` duplicate survived in `LocalCard` (the sweep-2 patch for that file had failed); import added, duplicate removed.

Verified sound by the auditor: clamping at every producer; untrusted framing; `isPublicHttpUrl`; `fetchPageText` policy; snapshot sanitising and sandboxing; secrets split and migration; run tokens; `jobIsForWindow` across contexts; Anthropic/Gemini/OpenAI parsers; sources merge; pricing; eviction; privacy/permission docs vs the manifests.

`clean: no` (all three)

### 2026-11-07 · Sweep 6 (code, bug, security) — fresh-context whole-tree audit, confirmed-only bar

**Security: 0 confirmed findings — first clean security sweep.** Verified again: framing, URL policy, snapshot sandboxing, suggestion-frame CSP, link filtering, secrets, docs vs manifests.

**Bugs**
- `enforceSnapshotCap` awaited a read on another store while an IndexedDB cursor was open; real browsers auto-commit the cursor's transaction, so `cursor.continue()` threw `TransactionInactiveError` every time and the storage cap was never enforced (the call site swallows rejections; fake-indexeddb in tests does not auto-commit, so the test passed). Rewritten as three separate passes; comment explains why they must stay separate.
- The first-run screen replaced *every* view except settings, so a check started before "Finish setup" ran invisibly (tokens spent, result saved, nothing shown) → the gate now only covers the home view; running a check with a working provider marks onboarding done; "Finish setup" keeps a provider configured in Settings when the radio was not touched.
- Re-checking an inline, blob or screenshot-sourced image from a result or history could never work and the error pointed at a screenshot path that was never tried → the page's tab is resolved through its content script and used; if the page is not open, a clear "open the page and re-check from there" error.
- An empty model reply (Ollama past its context window, Gemini thoughts-only at MAX_TOKENS) was saved as a verdict card whose summary referred to an assessment that was not there → reported as "The provider returned nothing" with a hint; the fallback chain applies. Test added.
- Links inside the exported saved page never opened (`sandbox=""` plus `target="_blank"`) → `allow-popups`, scripts still blocked.

**Code**
- History was hard-capped at 300 rows while the header counted all checks → paged by `createdAt` ("Load older checks"), `listChecks({ before })`; test added.

`clean: no` (bug, code); `clean: yes` (security, 1 of 3)

### 2026-11-07 · Sweep 7 (code, bug, security) — fresh-context whole-tree audit, confirmed-only bar

**Security: 0 confirmed (clean, 2 of 3).**

**Bugs**
- History "Load older checks" could run twice at once or append a page from the previous filter after the filter changed → in-flight guard and a filter token; stale results dropped.
- An empty model reply (`unknown` code) never reached the fallback provider although the sweep-6 note said it would → its own `empty` code, in the fallback set, with its own hint; the unreachable default in `App.tsx` removed.
- The content script crashed on every XML, SVG, RSS and sitemap document (`attachShadow` throws outside the HTML namespace), and because the chip was built before the message listener, those pages never answered selection or snapshot requests → the script returns early on non-HTML documents.
- A selection inside an iframe (comment widgets, embedded editors) was silently turned into a whole-page check: the content script runs in the top frame only → when the top frame reports no selection, a one-off reader is injected into all frames and the first frame with a selection wins (context menu, shortcut, popup and home view all go through it).
- The popup closed itself before the side panel (or its fallback window) had opened, so a rejected open left the job waiting for whatever panel came next → `openPanelSync` returns a promise and the popup waits for it.

**Code**
- Ledger said context-menu items honour the trigger setting; they follow the default provider, which matches the settings label. Ledger corrected.

`clean: no` (bug, code); `clean: yes` (security)

### 2026-11-07 · Sweep 8 (code, bug, security) — final Stage 1 pass, fresh-context, confirmed-only

- **Store blocker (bug)**: the manifest description was 136 characters; the Chrome Web Store rejects uploads over 132. Shortened, moved to `src/lib/meta.ts`, test asserts the limit.
- **Privacy (security)**: opening an old image check from History fetched the image from its host without asking, while snapshot images needed an opt-in → the history view shows a "Show image (loads it from host)" button instead; the just-run result still previews.
- **Bug**: context-menu selection resolution ignored `info.frameId`, so a stale selection in an earlier frame could beat the one the user right-clicked → the clicked frame is read first; when several frames hold a selection, the one matching the browser's own `selectionText` wins.
- **Bug**: a failed history save gave no feedback; Export, Clear all and Load more swallowed rejections → "Couldn't save to history" in the result footer; history actions report failures in the footer line.
- **Code/perf**: the History view scanned the whole store on every keystroke and `storageStats` deserialised every snapshot (HTML plus screenshot) to sum sizes → search is debounced, stats refresh only when the list changes, and sizes come from a new `by-bytes` index via a key cursor (DB version 2, additive upgrade).
- **Code**: JSON export built one pretty-printed string of every snapshot and would throw past roughly 1 GB → streamed into Blob parts one check at a time.
- **Code**: no error boundary and stored rows dereferenced unguarded → `ErrorBoundary` with "Back to home" around the panel body; `normalizeStored()` fills fields older rows may lack.

`clean: no` (all three), but Stage 1 closes here by decision (two sweeps past sweep 6, as instructed), with the later sweeps' finding rate well down and no security finding in two of the last three.

---

## Stage 2 log

### 2026-11-07 · Readability sweep 1

- `openaiCompat.ts`: the user-turn content type was an inline conditional type (`Msg & {role:'user'} extends infer U ? …`) in two signatures → named `UserContent`.
- `background.ts`: five copies of the "web mode or panel + job" decision → one `route()`; context-menu handlers are now three lines each.
- Settings copy rewritten in plain language (see usability); every error hint now says what to do, never repeating the message.

`clean: no`

### 2026-11-07 · Usability sweep 1 — independent audit (19 findings, 10 accessibility defects), all addressed

- Home was unreachable after the first result (logo and History/Settings toggles routed back to the result) → logo goes home; the result has a primary **New check**; History/Settings toggle back to the running check if there is one, else home; a "Checking…" pill in the top bar leads back to a check in progress; Escape goes back.
- The only primary button on a finished result was "Open in Google AI" → demoted to a "Compare in Google AI Mode ↗" text action beside Sources; one vocabulary everywhere: *Gemini (your key)*, *Google AI Mode (web)*, *Claude (your key)*, *Local or OpenAI-style model* (`PROVIDER_NAMES`).
- First run could "finish" with no key and then show a ready-looking badge → the button reads "Finish without a key (use Google AI Mode)" and sets that; a Verify button checks the Gemini key on the spot; the home badge says "no key set" with a **Set up** link.
- With Google AI Mode as default, "Check source" silently opened a tab → the button is labelled "Open in Google AI Mode ↗", the duplicate secondary is hidden, a note confirms the tab opened; the popup relabels likewise.
- Long selections pushed the verdict below the fold → quiet, clamped input card with "Show all".
- Keyboard focus fell to `<body>` on every transition → focus moves to the progress card, the verdict banner, the error banner, the detail title.
- Error hints repeated the message and misdiagnosed a dead local server → hints never restate the message; local network/server errors say "Is Ollama or LM Studio running? Press Test"; the Settings button opens Settings scrolled to the failing provider's card.
- Onboarding and Settings names differed; "frontier model" misled → same four names in both; the Anthropic option says where GPT users go.
- Settings jargon → "Search Google for sources (recommended)", "Let Gemini read the pages it cites", "Search tool: how the local model finds sources", SearXNG hint points at the repo's docker folder; the legal paragraph became a one-line footnote under Privacy.
- Verify/Test results appeared only in the card header, far from the button → a `role="status"` line directly under the button row (header too).
- Degraded-result copy pointed "above" → "read the assessment below; claims and sources could not be extracted".
- 320 px: action bars overflowed; key fields collapsed → labels drop to icons under 360 px (`.wys-btn-label`), key rows wrap.
- Notes hidden under the Saved page tab; Sources tab duplicated the result; header + input card repeated the subject → Notes on the Result tab, Sources tab removed, input card hidden in the detail view.
- "Open all" opened N tabs unannounced → "Open all N ↗", confirmation above 5.
- "An image" looked clickable → plain help text.
- History: "Export" → "Export all (JSON)"; " · 01:48 PM" leading dot gone; rows show the verdict summary as a second line.
- Cost line → "≈ $0.03 if past the free search allowance".
- Unverified sources → the address is shown as text with a copy button and a one-line explanation.
- Accessibility: live regions on progress, status lines and the saved badge; `role="alert"` on errors; section labels and the verdict are real `<h2>`s; every toggle, select and the storage input is labelled; "Make default" buttons name their provider; detail tabs are a real `tablist` with arrow keys; filter chips have `aria-pressed`; cite links are "Source N"; the onboarding radios sit in a `fieldset`.

`clean: no`

### 2026-11-07 · Visual sweep 1 — independent audit (20 findings), all addressed

- Verdict is now the first tinted block (input card demoted to a label plus quiet text; image preview capped at 120 px), original source second, assessment third.
- Button hierarchy: primary only where it is the natural next step (home Check source, popup, onboarding Finish, result New check).
- Hard-coded light colours in the verdict banner (ok border, confidence rings) → `--color-ok-line` token with a dark value; all rings use the tone's line token; muted verdicts get an Info glyph instead of Alert.
- Non-text contrast: new `--color-line-strong` (3.0:1 light / 3.6:1 dark) for input borders, off toggles, chips and dashed cards; `line-2` stays for decorative card borders.
- "cited by model" badge was 10 px `ink-3` on `surface-2` (4.39:1) → 12 px `ink-2` explanation line.
- Green meant three things → provenance badge and the saved note are neutral; streaming source dots are accent; green is "supported" only.
- Google suggestion chips frame: fixed 72 px that clipped or gapped, light-only in dark mode → 56 px single row inside a card, horizontal scroll, `color-scheme: light dark`.
- Provider pill wrapped in the checking footer → truncated with a tooltip.
- Onboarding fits in 820 px: 18 px title, one-line option rows, privacy defaults collapsed to one line with "Change".
- Export file: every verdict was styled as a warning → tone classes (ok/warn/bad/muted), `color-scheme: light` declared; snapshot documents declare `color-scheme: light` too.
- Chip gets a hairline light border so it separates from dark pages; popup root has `bg-paper`.
- Icon stroke widths unified (2.2; 2.4 only for ≤12 px glyphs); radii reduced to 12 px cards / 8 px tiles; one row padding.
- Narrative, summary and hints are capped at 64 characters per line at wide panel sizes.
- Store scene: panel widened to 520 px so the verdict and source card dominate thumbnails.

`clean: no`

### 2026-11-07 · Features sweep 1 (platform features, M2 start)

- **Evidence layer** (`src/lib/evidence/`), deterministic and provider-independent: published fact-checks via Google's Fact Check Tools (ClaimReview) index with an optional free key; Wayback Machine first-capture dates for the page and for the original source the model names, with an "Archive it now" link; outlet reputation from Wikipedia's perennial-sources list (492 outlets, 828 domains, CC BY-SA, lazy-loaded) shown as pills on sources, with notes when every source is one outlet or an outlet is rated unreliable.
- Fact-checks are handed to the model (as data, inside an untrusted block) when they arrive within 2.5 s, so it can cite them; the archive lookup never delays the model.
- **Schema**: `evidence.for` / `evidence.against`, `missingContext`, `wouldChange`; the prompt asks for the strongest case each way. New "Evidence" card on the result.
- Settings → Extra evidence card with the three toggles and the key field (key stored with the other secrets).
- Host permissions for the two lookup hosts; docs updated (PERMISSIONS, PRIVACY, README, store listing).

`clean: no`

### 2026-11-07 · Quality-of-life sweep 1

- Address-bar keyword: `wys <text or link>` runs a check (opens the panel, or Google AI Mode when that is the default).
- "What was sent, and to whom" block at the bottom of every result: provider and model, the exact content, the page, the searches.
- "Archive it now" (Wayback Save Page Now) on results.

`clean: no`

### 2026-11-07 · Optimization sweep 1

- The always-on content script carried Readability and DOMPurify for page snapshots (165 KB on every page) → snapshot capture moved to `snapshot-capture.js`, injected with `scripting.executeScript` only into the checked tab at check time; the content script is now 103 KB. Remaining weight is zod (message and settings validation) and the post extractor; candidate for sweep 2 (hand-written validators for the content script's two schemas).
- Decoded image bitmaps are released (`ImageBitmap.close()`) as soon as the perceptual hash is computed.
- Reputation dataset is a separate lazy chunk, loaded on the first result that needs it.

`clean: no`

### 2026-11-07 · Optimization sweep 2

- The content script still pulled zod through the settings and protocol modules (103 KB) → `lib/messaging/limits.ts` (clamps, limits, sentinel) and `lib/storage/publicSettings.ts` (a hand-validated reader of the four fields the chip needs) are zod-free; message dispatch in the content script is a plain shape check (only our own extension can message it). Content script: 165 KB → 13 KB on every page. Tests cover the reader.

`clean: no`

### 2026-11-07 · Features sweep 2 (M2 remainder, M3 start) — library half

- **Two-pass checking**: a cheap tool-less first call lists the claims (`lib/pipeline/claims.ts`); each claim gets its own published-fact-check lookup and the main pass is told exactly what to verify. Setting `twoPass` (default on; off for image checks).
- **Native structured output** for the repair pass: Gemini `responseMimeType: application/json`; `response_format: json_object` on hosted OpenAI-style APIs that honour it (OpenAI, OpenRouter, Groq, Together), never on local servers.
- **Local model capability detection** (`lib/providers/localModels.ts`): LM Studio `/api/v0/models` (type, loaded state, context length, tool use) and Ollama `/api/tags` + `/api/show` (vision, tools, context); name-based vision guess elsewhere. A model the server says cannot see images fails an image check up front with a clear hint and falls through to the next provider.
- Presets: Jan, vLLM, OpenRouter, Groq, Together added beside Ollama, LM Studio, llama.cpp, OpenAI.
- **Google AI Overview** beside AI Mode (`webmodeVariant`): a plain search page with its AI Overview, or the conversational AI Mode.
- UI for these (Settings controls, Test button using the detection, the variant select) follows in the UI half of this sweep.

`clean: no`

### 2026-11-07 · Readability sweep 2 — independent review (23 items), library half applied

- `lib/evidence` collided with the model's `CheckResult.evidence` (for/against) → folder is `lib/lookups`; `PreRunLookups`, `SourceLookups`, `attachLookups()` (pure, no more `Object.assign` on an object already in React state), one `LOOKUP_BUDGET_MS` table for the three timing policies.
- `lib/webmode` → `lib/googleAiMode`; the module-level `configureWebMode()` global is gone, callers pass `settings.webmodeVariant`; `openWebMode` → `openGoogleAiMode`; a doc note on `PROVIDER_IDS` says what `'webmode'` is.
- Latent bug: `RunError.endpoint` was never set, so the "Is Ollama or LM Studio running?" hint could not fire → set for OpenAI-style providers; `RunError` and a `CheckErrorCode` union now live in `lib/pipeline/runCheck.ts`, and the hint table is `Record<CheckErrorCode, string>` (exhaustive, which surfaced the missing `unknown` entry).
- `LlmProvider.id` and `CheckResult.provider.id` are `ProviderId`, removing the cast in App; `toneForVerdict` moved to the schema next to `VerdictKind` and the export's copy is gone; `normalizeStored` → `upgradeStoredCheck`; `loadPublicSettings` → `loadSettingsWithoutSecrets`.
- Dead code removed: `RunOptions.repair`, `factCheckError`, `MessageResponse`, an impossible branch in `sourceMixNotes`, `domainOfUrl`, orphan doc blocks; stale comments on `shortcutAction`, `providerReady` and the provider interface corrected; the two settings casts replaced by schema parses.
- UI half (landed after the usability/visual reports): `App.tsx`'s 220-line `startCheck` is now `lib/pipeline/target.ts` (`decideTarget`: web mode / setup / provider order), `lib/pipeline/progress.ts` (pure `reduceProgress` over run events), `lib/pipeline/runProviders.ts` (the provider loop with fallback as an async generator, one `result` or `failed` per run, unit-tested) and `ui/hooks/useCheckRun.ts` (a `Phase` state machine with a sequence number; the panel's view follows each transition through `onPhase`). `App.tsx` only maps phases to views. `prepareImageForCheck` moved next to `prepareImage`.
- `useProviderVerify` shared by the Gemini, Claude and local cards: one implementation of "the tick belongs to the configuration it was run for", so editing the endpoint or model on the local card now drops back to idle (it did not before). `useActionError` shared by History and Detail; `UpdateSettings` type exported from `useSettings`; onboarding's `PrivacyRow` replaced by the settings `Row`; `LocalCard` renamed `OpenAICompatCard` to match the provider id and its OpenAI/OpenRouter presets.
- React compiler rules now pass on the hooks (no ref writes during render, no setState in effects); `npx eslint src tests` is clean.

`clean: no`

### 2026-11-07 · Usability sweep 2 — independent audit (16 findings), all addressed

- Verified broken from sweep 1: the detail title never received focus (focused before the loaded view rendered) → focus runs once the row has loaded. Verified inert: the "Is Ollama running?" hint (no endpoint on the error) → fixed in readability sweep 2.
- First run clipped at 400 px: the options `<fieldset>` had the UA `min-inline-size: min-content` → `min-w-0`.
- Evidence card: "For / Against" with a green tick and red alert read as the opposite of a false verdict → "Why it could be true" / "Why it may not be", no colour, same heading weight for "What it leaves out" / "What would change this".
- Fact-check banner arrived after focus had moved and pushed the verdict down silently → lookups that have resolved are attached before the result's first render; the banner is an `<h2>` section in a polite live region; dates are locale-formatted.
- Verify/Test buttons went `disabled` while checking and dropped keyboard focus → `aria-disabled`, still focusable.
- Three names for one provider → one table (`PROVIDER_LABELS`) used by onboarding, settings, home, checking footer, results, history and Markdown.
- "What was sent, and to whom" under-reported → now lists the surrounding text, page title, nearby text, post links/images, which service ran the searches, the lookups (archive, fact-check) and what was kept locally; the content expands.
- Outlet-reputation pills: shown on unverified rows too, read "Wikipedia: Generally unreliable", 11 px; the general entry wins over section-specific ones for multi-entry domains (Fox News); notes name outlets, not domains.
- Archive line: the capture date now links to that archived copy, and the action reads "view that copy ↗ · save today's version ↗" (or "no copy… Save one now ↗"); locale dates on the original-source card too.
- Focus on arrival at Home (primary action or the hint) and History (heading).
- Google AI Mode default: "This page" subtitle and the paste button say they open a tab.
- Extra evidence: a status line when the lookup is on but no key is set; "No key needed." on the two keyless lookups; a Verify for the fact-check key that runs one real query; the key instructions walk through project → enable API → credentials.
- Copy as Markdown includes fact-checks, evidence, outlet ratings and archive dates; grounding redirect links print the domain.
- Elapsed timer can no longer show negative time; the Checking… pill is named "Back to the check in progress"; the error view's button is "Open Settings"; the no-selection hint mentions the `wys` keyword; scheme-less links in the address bar are treated as links.

`clean: no`

### 2026-11-07 · Features sweep 2 — UI half, and quality-of-life sweep 2

- Settings: "List the claims first, then check each one" toggle (two-pass); "Which Google page" (AI Mode / Search with AI Overview) on the Google AI Mode card.
- Local model card: Test now asks LM Studio or Ollama about the models (vision, tool calling, context length, loaded state), remembers the chosen model's answer, and shows a capability line; a text-only model declines image checks up front.
- **Second opinion** (QoL): buttons under a result run the same input on each other configured provider.

`clean: no`

### 2026-11-07 · Visual sweep 2 — independent audit (15 findings, ~120 captures at 320/400/600 px, both themes), all addressed

- **Every size override on a `wys-*` class was silently ignored**: the component classes sat outside any `@layer`, and unlayered CSS beats Tailwind's layered utilities, so `h-8`, `px-2.5`, `text-[12px]`, `w-auto`, `h-16` on buttons, inputs, selects and textareas never applied (every "small" button was 38 px, the disabled-sites textarea a single line, the popup's select 199 px wide). → `@layer components { … }`; the ~30 call sites now render as written (small buttons 30–32 px, textareas 64 px, selects sized to content). Measured after: settings selects 32 px, Verify 32 px, Make default 30 px, textarea 64 px.
- Fact-check card competed with the verdict (176 px of accent-tinted card above it) → a one-line strip under a bottom rule: "Fact-checked · Quote Investigator: **Misattributed** (date) ↗", with the matched claim, further checks and the Google note in a `<details>`. The verdict is the first tinted block again.
- Focus indicators failed 3:1 (accent-line ring, 1.5:1 on paper) → `outline: 2px solid accent; offset 2px` for inputs and buttons, `ring-accent ring-offset-2 ring-offset-paper` on the verdict, error, checking and provider cards.
- Store scene CSS (`h1`, `p`, `mark`, `figure`) leaked into the panel in every screenshot (17 px body copy, 34 px titles) → rules scoped to `.page`; the panel is laid out at its real 400 px and shown at 1.3× so the store's 440 px thumbnails stay legible; `04-history` renamed `04-saved-page` (that is what it shows); all seven regenerated.
- Reputation pills ("Wikipedia: No consensus / context-dependent", 268 px) wrapped the source meta line onto three rows at 400 px → short labels (Reliable / No consensus / Depends / Unreliable / Deprecated / Blacklisted), full wording in the tooltip and the existing footnote; `shrink-0`. Ratings are looked up by the source's domain rather than its (possibly unresolved redirect) URL, so preview and grounding sources get pills too.
- Sources header broke three ways at 320 px → "Compare in Google AI Mode" moved to the footer row beside the provider badge; the label and count no longer wrap; "Open all N" is one unit.
- Onboarding blurbs truncated to half a sentence with 250 px of empty screen → two-line clamp (still fits 820 px: 706/706).
- "What was sent" Content row expanded with no affordance (clamped `<summary>` loses its marker) → Show all / Show less text action, as the input card does.
- History footer truncated its own status → "On this device · " dropped (the privacy section says it). Evidence bullets and notes one colour (`ink-2`). Source rows `rounded-xl` like their sibling claim cards. Icon base stroke 2.2 everywhere; External 2.4 only at ≤ 12 px. Dark-mode saved page sits in a `surface-2` tile instead of a bare white block.
- Verified from sweep 1: verdict-first order, quiet input card, token borders at 3:1, 320 px action bars, measure cap, onboarding fit — all hold.

`clean: no`

### 2026-11-07 · Readability sweep 3 — independent review (30 items + 5 latent bugs), all but two addressed

- Latent bugs fixed: a cancelled check showed the generic "Something unexpected happened" hint (empty-string fallthrough) → hints are `string | null`, cancelled has none, `unknown` says what to try; the "Which Google page" setting was honoured in five of nine call sites (chip, popup, result "Compare", error-view link ignored it) → the variant is a required parameter and the compiler lists every site; Ollama `/api/show` without `capabilities` erased the name-based vision guess → only defined fields are copied; the fallback status vanished on the next `provider` event → statuses (and the clock) carry over; pre-provider-id history rows got a label string as `provider.id` → an id is guessed from the label.
- Four builders of the provider label → `providerRunLabel` / `providerShortName`; four "is this local?" checks → `localServer()`; three copies of the validate error line → `describeProviderError`; three question strings duplicated between the prompt and Google AI Mode → `IMAGE_QUESTION` / `PAGE_QUESTION` / `POST_QUESTION`; `pageTriggerTarget` lives once in the zod-free module; `LLM_PROVIDER_IDS`; `PROVIDER_NAMES` alias gone; `RawSource.verified` dropped (it was always true); `StoredCheck.provider` → `providerLabel` with an upgrade shim; `useTargetSelection` shared by home and popup; onboarding uses `useProviderVerify`; `View` type; `LIMITS.postText` / `surroundingForPrompt`; magic `'inline:'` compares to the sentinel; `escapeAttr` alias and the redundant `text.trim()` clause gone; 17 exports made private; stale comments about where snapshots are captured rewritten; `COMMAND_ID` used instead of its literal; `useActionError` returns an object.
- UI copy: "Finish setup" says "Continue to settings" when that is where it goes; "AI Mode" → "Google AI Mode ↗"; "Check" → "Check source"; "Test" → "Verify" on the local card; two bare "Allow" buttons name the host / "all sites"; search-tool options say what they need; the setup banner names the provider "Check now with …" will use; popup hint names the provider; "Open N sources in new tabs?"; delete confirm says it cannot be undone; "This check is no longer in your history"; one no-snapshot wording.
- Declined: splitting `toolLoop` (the two tools share the loop's state; a split would pass five parameters around for 96 lines that read top to bottom); the remaining `start()` orchestration split (the phase transitions are the point of the hook; moving them out would hide them). Test-file renames: `evidence.test.ts` → `lookups.test.ts`; the other suggested splits are cosmetic and left.

`clean: no`

### 2026-11-07 · Platform features sweep 3 and Quality-of-life sweep 3 — independent review, before-1.0 set applied

- Two-pass checking made visible and cheap (M2-1): the claim-listing call runs on the provider's cheapest model (`cheapestModel`: Gemini 3.1 Flash-Lite, Claude Haiku), the claims appear as a numbered list in the checking view the moment they exist, the step ticks to done and the clock keeps running; Settings hint and CHANGELOG say what it does. Per-claim *search* stays after 1.0 (it multiplies cost on grounding providers; the fact-check lookup already covers "already checked").
- Second opinion (M2-7) links back: the new result carries "Gemini (model) said: Misattributed · Open that result ↗". Side-by-side comparison after 1.0.
- "Seen before" (M5-2): every image check already computed a pHash; now an earlier check of the same image (Hamming ≤ 10) shows "You checked this image before, on 3 Nov: Older than claimed · Open it ↗". The raw fingerprint row is gone.
- Link context menu: right-clicking a link offers "Check source of linked page" (was: the page menu on `link` contexts, which checked the page you were on). Post/page items are `page`-only.
- Shortcut with nothing selected opens the panel and stops (it used to spend a provider call on a whole-page check the user did not see coming); "This page" is a button on home.
- Local card coherence: switching the server preset clears the model and capability flags, and the key when local/hosted changes (an OpenAI key was being sent to localhost); the capability line is rebuilt from the stored flags on re-open; a model the server said cannot call tools skips the doomed tool round (`tools` flag); a "Test search" button runs one real query through SearXNG / Brave / Tavily; `fetchPages` (always true, dead branch) removed.
- OpenAI-style requests send `max_tokens: 4096` (truncated JSON was the main `degraded` cause); `<think>…</think>` reasoning (Qwen3, DeepSeek-R1) is stripped before parsing and never shown as the assessment.
- Home shows what a check will send ("Sends the selection, 345 characters around it and the page address to Gemini · model"); history search covers source domains and titles and the original source; status rows per query/page replace their predecessor; onboarding has Verify for Claude too; popup label "Default for ⌥⇧S and the chip" matches Settings.
- Declined or deferred with reasons: two-button chip (home already offers both; a wider chip on every selection buys nothing); multiple saved endpoints (settings migration + fallback semantics, after 1.0); on-page claim underlines and site adapters (contradict the shipped single-purpose statement that reviewers read; after the listing is approved, with the statement rewritten); C2PA verification (WASM + CSP change, after 1.0); streaming inside the tool loop and a thinking toggle (flaky across servers / server-side setting); per-provider temperature (no user value for a fact-check); re-check diff and history verdict filter (after 1.0); `<all_urls>` confirm step for chip/menu (adds a click to every check; the post-check "What was sent" block is the audit).
- Still needs a human: click the four reverse-image links once on a real image (Lens `uploadbyurl` was verified live earlier in this project; TinEye shows a Cloudflare check headless; Bing and Yandex unverified).

`clean: no`

### 2026-11-07 · Optimization sweep 3 — independent audit with sourcemap attribution, 9 of 17 applied

- Budgets: per target 880 KB (< 1.5 MB), content script 13.4 KB (< 60 KB), both met before the sweep; after it the panel's first paint drops from 568 KB to ~420 KB of JS.
- exifr (74 KB) loaded with every panel open although only image checks use it → dynamic import inside `readProvenance`; it is now its own chunk fetched on the first image check (sidepanel chunk 169 → 95 KB).
- Settings, History, Detail and Onboarding views are `React.lazy` behind one `Suspense` fallback; `QUESTION` moved to `lib/pipeline/question.ts` so the popup no longer carries the 4.7 KB system prompt.
- Streaming re-rendered the whole checking view per delta (hundreds per Claude answer, each its own microtask) → deltas coalesce into one render per 40 ms; provider, fallback, sources and status events still render at once.
- The whole-tab screenshot bitmap (20+ MB at DPR 2) was never closed → closed after the crop. Fetched image bytes had no cap (a 12,000×9,000 PNG decoded to 432 MB) → 25 MB cap by `Content-Length` and a capped reader.
- Post checks handed Gemini up to eight links for full retrieval (billed as input) → the first three; all links still listed as text.
- The chip's shadow DOM was built on every page load, before settings were known, and `hide()` did class work on every scroll → built on the first qualifying selection, no-op while hidden.
- Declined or deferred with reasons: removing zod from the background (−85 KB, ~3 ms of worker start) — the message boundary is the one place page-derived data enters the privileged side, and a hand-written validator for six schemas is a security regression risk the saving does not justify; `zod/mini` migration (large diff, after 1.0); stubbing old tool results in the tool loop (changes what the model sees mid-run; needs the 20-claim test set first); O(1) storage stats and a precomputed search field (matters at thousands of snapshots; after 1.0); the 80 ms job claim (correctness over 80 ms); Preact aliasing (React 19 ref-as-prop and compiler lint risks for 200 KB).

`clean: no`

### 2026-11-07 · Visual sweep 3 — independent audit (~210 captures, 18 findings), 16 addressed

- Checking view no longer resets mid-check (clock and steps carry over); a "Verdict · pending" placeholder card above the streaming assessment holds the verdict's place, so the text being read no longer jumps 260–380 px when the result lands; skeleton bars are `line-2` with a pulse instead of an invisible 1.1:1 grey.
- Secondary buttons had a 1.4:1 border beside 3:1 inputs → `line-strong`; dark accent fill 2.86:1 on the wash → #2270bd (3.3:1).
- Settings rows at 320 px squeezed labels into a 60 px column → select controls stack under their labels below 360 px (`.wys-row` / `:has(select)`), field labels take their own line, select labels shortened ("Gemini 3.8 Flash · default", "SearXNG · self-hosted"), `max-w` raised to 220 px.
- One badge wording on home, while checking and under a result: "Gemini · gemini-3.8-flash" (`providerShortName`).
- Onboarding titles wrap instead of truncating, the tag is 11 px like every other pill, rows are 12 px like the Settings cards; provider-card subtitles clamp to two lines; the fact-check strip wraps at 320; source titles clamp to two lines; "What was sent" content is no longer clamped inside the details block; history filter chips wrap; the result footer is two deliberate rows (badge + stats, then Compare + Saved).
- Store: the image screenshot was the Einstein answer under a photo → an image-specific canned reply (Older than claimed, Reuters 2019 gallery); focus rings blurred before every shot; onboarding shot at zoom 1.1 so step 2 is whole; providers shot aligned to the Claude card; chip 6 px lower; no doubled curly quotes when the text already starts with one. All seven regenerated.
- Google "Related searches" frame: a light tile in both themes (Google's chips bring light-theme colours), 60 px tall so a wrapped second row is not clipped, scripts stripped before `srcdoc` (the CSP blocked them, but with a console error per result), `focus-within` ring.
- Deferred: "Make default" under the header below 420 px (subtitle clamp covers it); rhythm notes needed no action.

`clean: no`

### 2026-11-07 · Usability sweep 3 — independent audit (keyboard walks, ARIA snapshots, live-region polling; 15 findings), 14 addressed

- Escape inside the note textarea or the history search box navigated away and lost the note → Escape is the field's inside a field; the note is also flushed when the detail view unmounts. Escape on a finished result now goes to a new check.
- A check that needs setup dropped focus on `<body>` → the "Pick how to check sources" banner is a focusable region that receives focus; Settings has a focusable `<h1>` landing like History.
- Cancel did nothing visible for up to 4 s and then showed a red alert → cancel lands at once (the run is made stale, nothing it still awaits can write back) on a quiet "Check cancelled" status card with "Run it again" / "New check".
- The chip showed the shipped default shortcut even when the user rebound or removed it → the background publishes the live binding to storage on every worker start; the chip reads it and hides the hint when unbound.
- Copy had no accessible feedback and no error path → outcome goes into the footer live region ("Copied as Markdown" / "Couldn't copy — select the text instead"); per-source copy announces too.
- Cite links to an unverified source lost focus → the row is focusable; "Has a saved page" is announced; "This page" stays focusable when unavailable (`aria-disabled`); the Home button is 36 px tall and text actions have vertical padding; the verdict banner is a labelled region; second-opinion buttons are named "Second opinion from …" in a group; history chips and settings rows at 320 px as in the visual sweep.
- Not done: the first-run button label follows the committed key, so it flips after Tab or Enter rather than per keystroke (clicking it directly does the right thing; a per-keystroke draft would duplicate the input's own state) — recorded, low.

`clean: no`

### 2026-11-12 · Post-release bug sweep and code audit (owner report: copy/paste freezes, errors on chrome://extensions)

- Reproduced the chrome://extensions errors: six `Unchecked runtime.lastError: Cannot create item with duplicate id wys-…` entries, produced when `onInstalled` and `onStartup` both fire in one worker start (after a Chrome or extension update) and the two `removeAll().then(create×6)` chains interleave → one chain, each `create` with a callback that reads `lastError`.
- The freeze report: not reproduced and, as a cross-application mechanism, refuted for Chrome — the clipboard is written eagerly in the browser process on Windows and macOS (no delayed rendering back into a renderer), the extension has no clipboard listeners, and nothing of it runs outside Chrome. What was real: the chip's handler ran `toString()` + `getClientRects()` on the whole selection after every selection change and every key release including the copy shortcut; measured 55–135 ms per event on a 13 MB page, ~350 ms on 18 MB (our own run). Fixed: no key schedules it, length judged from one text node, one-character end rect, select-all skipped, no `article`/`section` in the surrounding block; Readability skipped above 25,000 elements. After the fix the extension's overhead on the 18 MB page is within noise of no extension.
- Code audit (fresh context): JSON-mode replies (bare object, no fence) were not parsed → claim listing and the repair pass were inert on Gemini and hosted OpenAI-style presets; results are now saved before the slow lookups (a second opinion started during them used to lose the first result); late result updates no longer navigate; context-menu / chip / omnibox routes re-read settings on worker wake; stale queued jobs dropped; menu chain and settings load log instead of rejecting.
- Left as recorded: `claimJob`'s 80 ms window, `updateSettings` cross-page races (need overlapping writes within milliseconds), the omnibox landing in a fallback window on Chrome (query before `sidePanel.open`; unverified), `captureVisibleTab` after cancel (image discarded), `chip.show()`'s one forced layout on first show.

`clean: no` (two confirmed runtime bugs fixed, one user-visible error fixed)

### 2026-11-15 · Five post-release sweeps for 1.0.2 (owner report again: pasting copied text freezes other applications)

Five fresh-context audits, report-only, fixes applied by the main session: (1) everything that runs in pages, (2) background and message boundary, (3) providers, pipeline, network, images, (4) panel, history, snapshots, (5) release readiness (build, manifest, store documents, dependencies).

- **The paste report, measured this time.** A script drives Chromium twice, without and with the extension, drag-selects a line, triple-clicks a paragraph and selects all, copies, and reads every clipboard format back. `text/plain` and `text/html` are byte-for-byte identical in all three cases, for the 1.0.0 store build, 1.0.1 and 1.0.2; paste timing is the same (2–8 ms). The extension has no copy, cut or paste listener and never writes the clipboard from a page. So the content of the clipboard is not changed by the extension, and nothing of it runs in another application. What was changed anyway, so the page is provably untouched at copy time: the chip's host element now exists in the page only while the chip is visible (it used to stay under `<html>` after its first use, inside the range of a select-all); the host cannot be restyled; an orphaned script (after an update or a disable, Chrome keeps it alive in open tabs) retires itself instead of showing a dead chip. Not reproduced: any freeze. If it recurs with 1.0.2, the next step is on the owner's machine: which application, which page, and whether a clipboard manager or another extension is in the chain.
- Sweep 1 (pages), 13 findings, 12 applied: orphan retirement; chip clickjacking (`!important` host, trusted clicks only, size and opacity check); `contextmenu` in capture phase with `composedPath`, trusted only; quadratic `\s+\n` on an unbounded selection → cut first, linear pattern; surrounding text taken around the selection, blocks over 20,000 characters skipped; `findContainer` stops climbing once too long; `document.title` shadowed by a named element no longer throws (five sites); shortener filter anchored; `locate-image` prefers the right-clicked image; snapshot guard also by text length (3 MB); WXT's `postMessage` announcement (extension id to every page) off; triple-click chip placement, and a 1.0.1 regression found while verifying it: a triple-clicked paragraph whose range's common ancestor is `<body>` got no chip (the select-all rule) → the end is stepped back to the selected content first.
- Sweep 2 (background), 9 findings, 7 applied: lone surrogate made `googleAiModeUrl` throw (menu, shortcut, and the result view at render) → `toWellFormed`; menus limited to http, https and file documents; frame selections keep the tab's address and title; "Open selection in Google AI Mode" re-reads settings; the command handler catches; non-web addresses never enter a Google query; chip messages accepted only from a tab's top frame, throttled.
- Sweep 3 (providers), 21 findings, 11 applied: original-source link live only when retrieved; key cleared when the OpenAI-style host changes; AI hints from tool fields only, word-anchored; Fact Check key in a header; decoded dimensions always; `normalizeUrl` unifies the scheme and lowercases the host only; white backdrop for JPEG; private addresses not sent to the Wayback Machine; `.lan`/`.home`/`.corp`/`.intranet`/`.localdomain` refused; whole-tab bitmap closed on the early throw; SSE reader cancelled on early exit.
- Sweep 4 (panel), 11 findings, 9 applied: `ALLOWED_URI_REGEXP` stripped every non-URL attribute (`dir`, `colspan`, `start`) → DOMPurify's default shape with http(s)/data only, `map`/`area` forbidden; late evidence is an update that keeps the note and respects a delete, `setNote` in one transaction; "checking" before the first await; Verify result survives its own model fill and cannot stick; Copy/Export never carry inline image data, multi-line quotes, NULs stripped; `ErrorBoundary` keyed by view; failed DB open not cached; srcdoc built only on the Saved page tab; snapshot wait bounded at 4 s; Export/Clear enabled by total count; `blob:` images not rendered.
- Sweep 5 (release): compile, lint, unit tests, both builds and `npm audit --omit=dev` (0 vulnerabilities) clean; no eval, remote script, sourcemap or secret in the package. Store documents said 1.0.0 → 1.0.2; `scripting` justification, host list, privacy text (posts, claims in fact-check queries, fallback provider, links you click) brought in line with the code; `npm run lint` was red on `preview/store.tsx` and absent from CI → fixed and added with the format check.
- Recorded, not done: API keys live in `storage.local`, readable from a compromised renderer's content-script world (move to extension-origin IndexedDB or `setAccessLevel('TRUSTED_CONTEXTS')`; needs a settings migration, next release). Chip-started checks have no `activeTab`, so no page copy: the listing now says so; making the copy from the content script is a feature. Single-slot job hand-off; no timeout on `tabs.sendMessage` or on Verify/search calls; tool loop bounds rounds, not calls; tool results not wrapped as untrusted on the local path; decoded-size cap for images (a small file can decode to gigabytes); SVG images get no screenshot fallback; charset and content-type in the page fetcher; same-domain grounding chunks; Anthropic `pause_turn`/`max_tokens`; stale selection in an open panel; long link URLs truncated rather than refused; a last paragraph followed directly by a form control gets no chip on triple-click; the Chrome data-usage boxes (owner decision, with the Firefox manifest declaring `websiteContent`).
- Verified: `npm run compile`, `npm run lint`, `npm run format:check`, 130 unit tests (11 new in `tests/unit/sweep-1.0.2.test.ts`), `npm run build:all`, 3 Playwright tests (one extended: no extension element in the page once the chip is dismissed), the clipboard comparison above.

`clean: no` (five sweeps, 39 fixes)

### 2026-11-15 · After 1.0.2: three bug sweeps, three performance sweeps, three usability sweeps; question picker and spreadsheet export added

Owner's instruction: three bug sweeps, then performance until nothing is left to improve, then readability, usability and quality of life three times, then discuss the release. During the sweeps the owner asked for two features, which were built and then swept with everything else: a choice of question (`lib/pipeline/question.ts`, `input.ask`, `settings.ask`) and a spreadsheet log (`lib/history/row.ts`, CSV export, copy-as-row).

- **Bug sweep 1** (two audits, priority on regressions from 1.0.2), 12 fixed. Regressions from 1.0.2: `documentUrlPatterns` hid the menus inside `about:srcdoc`/`blob:` frames → guard in `onClicked` on `pageUrl` and `frameUrl` instead; `composedPath()[0]` broke the post walk at shadow-root boundaries → step to the host; `\b` anchors missed "Imagen3"/"sdxl_turbo" → letter-only lookarounds; `normalizeUrl` became case-sensitive on percent-escapes. Older: hints computed on the 300-character cut of a PNG chunk; reasoning-only replies sent to the repair pass; `doc.title` shadowing in `fetchPage`; chip re-shown 220 ms after its own click; stale model capabilities after a typed model.
- **Bug sweep 2** (the new question feature), 6 fixed: a question typed just before "Check source" could be ignored (storage round trip) → the home screen holds the text itself; the menu guard missed the saved-page frame; a numeric date or odd `topic` failed the whole answer parse → `looseStr`; the up-front search query exceeded Brave's and Tavily's limits with a long custom question → capped at 45 words / 380 characters; blur and click overwrote each other's settings patch; re-check of a pre-feature row asked today's default.
- **Bug sweep 3**, 8 fixed: history search matched every fact-check on "fact"/"check"; the claims budget dropped the fact-check lookup and left the lister running → own controller, lookups wait 3 s; pasted rows with a leading double quote; backup paging skipped rows sharing a timestamp; focus and stale-default details in the picker. **Follow-up check** on those fixes: the paging repair itself lost rows when more than a page shared one timestamp → exact `(createdAt, id)` cursor (`eachCheck`), tested; two small picker items. Everything else reviewed clean.
- **Performance sweep 1** (measured: sourcemap attribution, CDX timings, IndexedDB benchmarks), 9 applied: ratings before the Wayback call; `HistoryRow` in its own module (the lazy `HistoryView` chunk was ineffective); `providers/labels.ts` (popup −6%); paged backup; claim-listing budget; provenance ‖ downscale; `markHighlight` pre-check; shortcut published only on change. **Sweep 2**: all of it verified, nothing worth doing for speed; two tidy-ups applied (paged CSV, `row.ts` out of the file-export module). **Sweep 3**: no regression, sizes equal on both browsers (content script 17.2 kB, background 105 kB, panel first paint ~471 kB); one optional change applied (CSV lines batched per page). Declined: parallel tool calls in a round (rate limits, status order), a kind index for `useSeenBefore`.
- **Usability sweeps 1–3** (each drove the preview with Playwright at 320/360/420 px, light and dark). Sweep 1, 11 must-fix applied: History footer clipped at 320; rows of the same text indistinguishable → question pill, search matches it; the home pick silently changed the default → the pick is for checks started in the panel, "Always ask X" with Undo; checking view shows the question; "Ask instead" at the top, also on saved checks; the answer or timeline right after the verdict; CSV dates local, redirect links named, unretrieved links withheld; plain-language question wording. Sweep 2: the four dropdowns that did not save (`e.target.value` read inside the async updater: one of them shipped in 1.0.0); provider fields off-screen at 320; Answer/Claims/Archived copy columns and "Copy column headings"; onboarding names the questions; chip names a non-default question. Sweep 3: "Ask your own" is the button, "Your question" the name everywhere else; time before site in history rows; the Copy button confirms on itself; Settings copy agrees with the home screen; "How far to trust it" over the verdict when the question was not a fact-check.
- Recorded, not done: typing a new question straight from a result (today: Home or Settings first); a Copy menu in the action bar for the spreadsheet row; automatic append to a sheet (a local file via the File System Access API, Chrome only; or the owner's own Google Apps Script URL, opt-in, with a privacy-policy change) — owner's decision; plus everything in the 1.0.2 entry's list that was not touched here (keys in `storage.local`, chip checks without a page copy, single-slot job hand-off, tool-loop call cap, decoded-size cap, timeouts on Verify/search).
- Verified: `npm run compile`, `npm run lint`, `npm run format:check`, 151 unit tests (21 new), `npm run build:all`, 3 Playwright tests on the built extension, and the panel walked in the preview (picker, custom question, timeline result, history).

`clean: no` (bug sweeps: 12, 6, 8, then 3 on the follow-up; performance: the second and third found nothing required)

### 2026-11-25 · Eight-stage audit of 1.2.0 (stopped by the owner at Stage 5), then fixes

Report-only audit of commit 048fc37: Stage 1 (design, QoL, function, usability, 10 sweeps each), Stage 2 (code, bug, security, 10 sweeps each; none reached three clean in a row), Stage 3 (six categories × 3), Stage 4 (blind spots), Stage 6 (six categories × 3) and Stage 5 partly (code 10, bug 7, security 7). About 340 distinct findings, none Critical. Methods beyond reading: the panel rendered at 320–600 px, 200 % zoom and forced colours; the built extension driven in real Chromium with all network mocked (soak test, 137 forced worker restarts, frames, settings profiles with every request logged); 4,825 marker strings traced into prompts; 53 security and 122 bug fixes replayed (none regressed); parser fuzzing (250,000+ cases); 182 privacy claims checked. Reports, the merged catalogue and the milestone plan were kept outside the repo.

The owner then asked to stop sweeping and fix what needs fixing. Fixed in this pass: every item in CHANGELOG [Unreleased]. Verified: `npm run compile`, `npm run lint`, `npm run format:check`, 253 unit tests (96 new, in `tests/unit/fix-*.test.ts`), `npm run build:all`, `web-ext lint` (0 errors), 3 Playwright tests, and the panel in the preview (buttons render at their class weight and size, no console errors).

Recorded, not done (owner decisions or larger work):
- **Host access is not optional on Chrome.** The content script matches `<all_urls>`, which Chromium treats as host access for the extension's own pages, so `fetch_page` and image downloads succeed without the optional "Allow all sites" grant (measured). PRIVACY.md, PERMISSIONS.md and the store form describe the grant as optional. Choose: gate those fetches on `permissions.contains()` in code, or reword the docs.
- **Keys and endpoints in `storage.local`** are readable and writable from a compromised page process (reproduced end to end); moving keys alone does not close it, because rewriting the endpoint sends the key elsewhere. `setAccessLevel` needs Chrome 140; Firefox has no equivalent.
- **Privacy and store wording**: "What was sent" omits lookups that found nothing, pages a local model read, and the first provider on fallback; follow-ups are not in PRIVACY.md; the Home note says content goes only to the model though lookups also run. Edge policy wants opt-in for the Wayback lookup (on by default).
- **Accuracy is unmeasured**: the 20-claim and 30-image test sets (MILESTONES M2/M5 exit) were never built.
- **Page checks send only the URL and title** (the excerpt has no producer); image checks carry no alt or caption text; post images are not attached.
- **Selection trust**: a page can swap the selection after a right-click (top frame and frames) or at chip click, or hide and move the chip (S7-01, P5S4-01, P5S6-01/02, S10-01, S10-02).
- **History restore** (the JSON export cannot be imported), settings export, the HTML export missing fact-checks/evidence/ratings (one result rendered four ways), and the run engine living inside a React hook (largest test gap).
- Post extraction on feeds and embedded posts, the follow-up box taking 21–29 % of the panel, onboarding button/provider mismatch, and the long tail of Low items.

Released as 1.2.1 on 2026-11-27 (PR #1 merged; tag v1.2.1).

### 2026-11-27 · 1.3.0: host access enforced, saved questions, direct questions, trackers stripped

Owner asked for the host-access fix, the ability to ask the panel model questions, several editable right-click questions (plus Summarize and Find more sources, "this article" wording, Explain asking what they are talking about) and tracker-free source links. Host access was measured in real Chromium before and after: `permissions.contains` does not count the `<all_urls>` content-script match, so gating on it makes the optional grant real (without it: no request to search-result pages, image read from a screenshot with an Allow button). Verified: compile, lint, format:check, 304 unit tests, build:all, web-ext lint, Playwright, and the panel in the preview (picker with the new questions and saved ones, the Ask box end to end with follow-ups, the Settings editor). Closes from the 2026-11-25 "Recorded, not done" list: host access not optional on Chrome; follow-ups missing from PRIVACY.md; the Settings privacy line.

### 2026-11-27 · Keys and settings out of storage.local (S1-03)

Settings and API keys moved to an extension-origin IndexedDB (`src/lib/storage/settingsStore.ts`); `storage.local` keeps only a public mirror for the content script (`public`: chip, disabled sites, trigger, default question name, rev) and the shortcut label. Saves write the database first, then bump the mirror's rev, which is the change signal for panels and the background (it wakes the service worker); the background repairs a tampered mirror and rebuilds menus against a list stored in the database. Migration from `settings`/`secrets` runs once under `navigator.locks`; a fresh install creates its record in `onInstalled` so it never reads `storage.local`. Firefox private-window pages go through background messages that accept only the extension's own pages. Attack re-run in Chromium: 1.3.0 leaks the key and redirects the next check; the new build exposes no key and the next check goes to the configured provider. Verified: compile, lint, format:check, 312 unit tests, build:all, web-ext lint, 4 Playwright tests (one new: storage.local holds no key after migration). Not run: Firefox (including private windows). Residual: a page can still rewrite the public mirror and the shortcut label (chip display only); downgrading to 1.3.0 shows empty settings.

Released as 1.3.1. During release checks one of the new unit tests failed in 2 of 6 full runs: `onSettingsChanged` reloads from IndexedDB on each mirror change, and the test asserted after one `setTimeout(0)`, before the second reload had finished. The product code was right; the two affected assertions now wait with `vi.waitFor`. After the change: 7 full runs and 12 runs of the file, no failures. The PR had also renamed the 1.3.0 CHANGELOG heading to Unreleased; restored.

### 2026-11-27 · Selection trust (S7-01, P5S4-01, P5S6-01, P5S6-02, S10-01, S10-02)

Owner asked for the selection-swap hardening from the 2026-11-25 "Recorded, not done" list.
- Menu path (`background.ts` `resolveSelection`, `src/lib/messaging/selectionTrust.ts`): with `info.selectionText` known, the content-script or frame reply is used only on whitespace-collapsed equality (not prefix, so an extended selection fails); no `found[0]` fallback for frames; otherwise the job carries `selectionText` with no surrounding paragraph. The keyboard shortcut has no browser text and still reads the live selection.
- Chip (`content.ts`): the selection's anchor/focus is recorded at `show()`; the click is refused if it differs; a selection change with no trusted input since `show()` hides the chip; input on the chip no longer counts as user input. Click-time checks: button where `show()` put it (±1 px), size, computed opacity/visibility/filter/clip-path/mask/transform/translate/scale/rotate/blend/zoom of the host and `<html>`, and IntersectionObserver v2 `isVisible` (Chromium). A MutationObserver on the host's attributes throws the chip away. `:host::before/::after` suppressed from the shadow style.
- Lifetime: page listeners use the script's own AbortController; WXT's context invalidation retires the script only when `browser.runtime.id` is gone, so a forged `<id>:content:wxt:content-script-started` event no longer kills the chip.
Verified: compile, lint, format:check, 320 unit tests (8 new, three runs), build:all, web-ext lint 0 errors, 11 Playwright tests. The six new attack tests (swap at press, swap while shown, root fade, host move, top-layer overlay, forged start event) each fail against the 1.3.1 content script and pass on this build; the genuine chip click passes on both. Not covered: Firefox has no IntersectionObserver v2, so a click-through overlay is not detected there; a page that rewrites the text inside the selected nodes (same nodes and offsets) is not detected; a selection the page moves within the 220 ms before the chip first appears is shown as if the user made it; the keyboard shortcut trusts the live selection.

Released as 1.3.2 on 2026-11-27 (PR #4 merged; tag v1.3.2).

### 2026-11-29 · Light audit of 1.3.2, then M1 (reliability and correctness)

Owner pasted the light eight-stage audit plan (report only). 29 sweeps by seven report-only auditors on 378f7ab: no Critical or High, 12 Medium and 37 Low open; security went clean on its fresh Stage 5 sweep, code still produces test and tooling findings. The package (murals, summary, plan M1 to M6, every open finding) was published as a private page for the owner. Owner then said "start M1".

M1 closes S2-C1 (settings load error with retry, save failures reported, settings view remounts on a failed save, onboarding stays), S2-B1 (`openPanel` moved to `lib/panel.ts`; the popup tags its job with the surface it opened and the tab's private flag), S2-C2 (the result phase carries `rerun: {tabId, incognito}` into Check again, Ask instead and Second opinion), S3-U1 (chip hides on window blur; click refused without document focus), R-1 (chip shows a non-clickable "Right-click to check this text" hint when the page draws it filtered or zoomed; IntersectionObserver v2 is not used for the hint because any filter reads as hidden), R-2 (a reply cut at `LIMITS.text` matches when it is a prefix of the browser's text), S2-C3 (one `jobClaim` key instead of a `claim:<id>` per job), S2-C4 (catches on `onJob`, `takeJob`, the popup's hand-off with an error line, and the content script's first storage read), S2-C5 (menu create errors other than duplicate ids are thrown and the built-from list is not written), S2-C8 (`eventJson` skips non-object stream events in all three providers), S2-B2 (`wantsClaimListing` is false for a page without an excerpt) and the history "Load more" tie-break (`beforeId`).
Verified: compile, lint, format:check, 330 unit tests (10 new, two runs), build:all, web-ext lint 0 errors, 13 Playwright tests (2 new: iframe selection hides the chip; a greyscale page shows the hint and sends nothing). Both new e2e tests fail against the 1.3.2 content script. Fresh-install check in Chromium: settings record and mirror created, chip appears. Not covered: the settings error banners were tested as hook behaviour, not seen in a browser; Firefox not run; menu create failure has no test (no background test harness yet, M3).

Released as 1.3.3 on 2026-11-29 (PR #5 merged; tag v1.3.3).

### 2026-11-29 · Store screenshots regenerated from 1.3.3

The five store screenshots dated from 1.1.0. `npm run screenshots` broke on the Home screen's second text box (Ask a question). Image 3 now shows a question asked from Home, its answer and History (`03-ask-a-question.png` replaces `03-your-question.png`); image 4 picks a history row with a saved page through the With snapshot filter; image 5's middle panel now includes Your questions. Images 1, 2 and 4 show the 1.3.x picker (Summarize, Find more sources, saved questions). Promo tiles came out byte-identical. Not shown anywhere: the right-click menu, the chip on a page, the popup (browser UI the preview cannot render). The first-run panel still says "press Check" (S3-R2, M5).

### 2026-12-01 · claude.ai and Gemini handoffs (1.4.0)

Owner asked to sign in with a Claude subscription instead of API keys. Not allowed for third-party apps without Anthropic's approval (Agent SDK overview), so no sweep and no sign-in: the no-key web provider instead gained claude.ai (`claude.ai/new?q=`) and the Gemini app beside Google AI Mode, and at the owner's word "Same for Gemini" the Gemini route was built. Gemini reads no prompt from its URL; the question goes through a one-time token in `storage.session` and `gemini-fill.js`, registered only while the optional gemini.google.com origin is granted. The manifest asks for no new permission.

Verified: compile, lint, format:check, 339 unit tests (9 new in `web-handoff.test.ts`), build:all, 13 Playwright tests, CI on PR #7. Gemini fill run once in Chromium against the live site with a test copy that had gemini.google.com granted: question typed in, send not pressed, token spent, hash removed. Settings card and home view checked in the preview harness.

Recorded, not done: the Gemini fill was not tried by hand in Firefox; store screenshots still show Google AI Mode only.

Released as 1.4.0 on 2026-12-01 (PR #7 merged; tag v1.4.0).

### 2026-12-07 · H1: web handoff fixes from the 2026-12-01 audit

Owner said "Yes, start H1" to my defaults: copy the question when Gemini access is off, keep the claude.ai link with honest wording, cap handoff quotes at 2,000 characters. Branch `fix/h1-web-handoffs`; the uncommitted `dist/` move from 2026-12-01 was left out of this change.

Closes S2-B10 (Settings switches to Gemini only after the grant, from a button; `syncGeminiAccess` in `lib/webTab.ts` unregisters the fill script and moves the setting to Google AI Mode when access is gone; `openWebMode` checks access and copies from pages or opens AI Mode from the background), S1-F12 and S3-U12 (no prompt from the select), S2-S10 (chat prompt with a random marker, `\p{Cf}` stripped for every variant, 2,000-character quote), R3-4 (claude.ai `q` capped at 8,000 encoded characters), S1-F13 and S2-S12 (PRIVACY, popup and Settings say the link carries the text), S1-U10 and S1-D10 (`webModeName`: Google search, Gemini; `WEB_MODE_CHOICES` start with the name, with a test), S1-D11, R3-3 (expired prompts swept), R3-5 and S2-C14 (`ui/webOpen.ts` reports every result in App's status line or the popup's error line), S1-Q11 (give back access), S1-Q12 (`openerTabId` and `index` from background routes), S1-U13 (chip arrow and label), S2-C10 (`lib/webModeSites.ts`), S2-C15 (`lib/geminiFill.ts` with jsdom tests; `syncGeminiAccess` tested), S1-F14 (popup shows a settings load error and disables its buttons), and the 1.4.0 widening of S2-S2 (`wys:open-webmode` needs the web-mode page trigger). Also S1-F11 in part: chat prompts carry the page address, not the title (the title is page-written text).

Verified: compile, lint, format:check, 354 unit tests (15 new in `web-handoff.test.ts` and `gemini-fill.test.ts`), build:all, 13 Playwright tests, manifest permissions unchanged, `gemini-fill.js` 1.6 KB with no question code. In the preview harness: picking Gemini without access shows the Allow button and saves nothing; a refused prompt keeps Google AI Mode with a message; an accepted one switches; with access off, Home's Gemini button copies the fenced question and opens Gemini, and with the clipboard refused opens Google AI Mode and says why. Not covered: the fill script was not run against the live gemini.google.com this time (its logic moved to `lib/geminiFill.ts` unchanged apart from a guard for a missing `execCommand`); Firefox not run; the background routes' AI Mode fallback is unit-tested only.

### 2026-12-08 · H2: reliability fixes from the 2026-12-01 audit

Owner said "start H2", and asked mid-way for the handoff quote cap to stay at 2,000 with a setting to raise it. Branch `fix/h2-reliability` from main after PR #8; the uncommitted `dist/` move is still left out.

Closes S5-C20 (`rateDomains` keys a section rating by the source URL and a site rating by domain; `ratingInput` uses the URL except for grounding redirects; `ratingFor` reads both, so rows saved before keep their ratings; `sourceMixNotes` takes sources), S2-C13 (`runProviders` gives each attempt its own controller and a 2-minute idle watchdog that ends it as `network`, so fallback runs, while a user Cancel stays `cancelled`; search backends time out after 15 s; Verify calls after 15 s; `TimeoutError` maps to `network`), R3-1 (`openPanel` takes `beforeWindow`, and the popup writes its job there, before the fallback window takes focus), R3-2 (no surface on the no-API path; the popup writes the job before asking the background), S1-U11 (no remount on a failed save: `useDraft` resets only a field that committed since the last failure, through `SaveFailuresContext`), S2-C11 (`clearMenusBuiltFrom` before `removeAll`, and `createMenus(false)` on every worker wake), S2-C12 (error, cancel and setup phases carry `tabId`), S5-C21 (`saveCheck` retries without the snapshot on a quota error; the cap runs after a failed save too), and S5-C23 (`useFollowUps` holds follow-ups until the result is saved). S1-F14 was already closed in H1. Owner request: `webmodeQuoteMax` setting (2,000, 4,000 or 6,000) for claude.ai and Gemini; claude.ai still shrinks the quote to fit 8,000 encoded characters.

Verified: compile, lint, format, 368 unit tests (14 new, in `runProviders`, `m1-reliability`, `settings-storage`, `fix-ui-checkrun`, `fix-pipeline-lookups`, `web-handoff`, and the new `h2-settings-drafts` and `h2-history-saves`), build:all, 13 Playwright tests. Preview harness: Longest quote shows for claude.ai and Gemini only and saves. Not covered: the popup fallback-window path in a real toolbar popup (Playwright opens the popup as a tab); a real stalled provider; a real full disk.

### 2026-12-08 · H3: documentation and wording from the 2026-12-01 audit

Owner said "start H3", then to keep going through the follow-ups. Branch `fix/h3-docs` from main after PR #9; the uncommitted `dist/` move is still left out.

Closes S3-R11 (PERMISSIONS, STORE_LISTING, the Chrome store form and PRIVACY match the code: every menu item, `storage.session` for the Gemini token, the registered `gemini-fill.js`, gemini.google.com in the optional list, the no-key route in each single-purpose statement, storage no longer said to hold API keys), S3-R13 (no em dashes in UI strings, exports or the store docs), S1-Q13 (History's empty state says web checks are not saved instead of "press Check source"), and the carried M5 items: S3-R1 (the page-copy setting says the copy holds signed-in content, stays on the device and is skipped in private windows; making it opt-in for chip checks is a later change), S3-R2 and S3-R3 (no "press Check" left in onboarding, PRIVACY or README; "frontier model" is "your own API key"), S3-R4 (eight doc comments moved onto the symbols they describe, two file headers separated from the first export), and the store form's "Every check is saved locally". `EXTENSION_DESCRIPTION` ends "Your AI key, a local model or no key." (131 of 132 characters), mirrored in STORE_LISTING and the form.

Follow-up model context (`followUp.ts`) keeps its dashes: it is prompt text, never shown.

### 2026-12-08 · M2: Wayback lookups skip secret links (S2-S3)

Carried item, done on my recommendation after the owner asked for the best path with security, performance and privacy first. Branch `fix/m2-wayback-secrets` on top of H3.

The query and fragment were already dropped (M1). `archiveLookupUrl` now also returns nothing for hosts that serve one person's pages (`PRIVATE_HOST`: webmail, Docs, Drive, Calendar, Outlook, OneDrive, Dropbox, SharePoint, box, iCloud) and for any path segment that `secretSegment` flags: a one-person word (`reset`, `invite`, `token`, `login`, `share`, `s`, ...), a 32+ character word run, or a 20+ character piece mixing letters and digits, unless the segment also carries two plain words (a headline slug with its id). Tests cover ten private addresses and four article addresses that must still be dated. "Save this page" uses the same filtered address, so it inherits the rule.

### 2026-12-08 · H4: accessibility and visual fixes from the 2026-12-01 audit

Branch `fix/h4-a11y` on top of M2.

Closes S3-U10 (the saved-page iframe has `tabIndex=-1` and a visible button that focuses it; a jsdom test checks both; in the e2e run no check has a saved page, because capture needs a real gesture), S3-V10 (`TextAction` and 13 in-text links underlined; standalone links, cards and buttons unchanged), S3-V11 (dark `--color-accent-fill-hover` #1b5fa3, white 6.5:1), S3-V12 (chip focus: 2px #0A4A85 outline over a 6px #8FC1F2 ring; 9:1 on white, 11:1 on black), S1-U12 (`SettingsSaveError`: `plainSaveError` wording, raw text under Details, Try again through `retrySave` in `useSettings`, focus returned to the element active when the banner appeared), S3-U11 (the history save failure reason and the export notes are visible text; the export buttons point to the note with `aria-describedby`), and axe in e2e: `@axe-core/playwright` (dev only) checks Home, a result, History and Settings for serious or critical WCAG 2.1 A/AA findings. Its first run found `label-content-name-mismatch` on the logo button, Ask instead and Make default; each name now starts with the visible words. Source rating pills keep their tooltip; their text is not part of S3-U11 as written.

### 2026-12-08 · H5: storage and performance from the 2026-12-01 audit

Branch `fix/h5-storage` on top of H4.

Closes S3-O11 (history DB version 3 adds a `by-captured` index on snapshots; `capPass` collects ids with a key cursor on it instead of reading every check row; a test opens a version 2 database with snapshots and evicts through the new index), S5-C24 and S5-C22 (`forHistory` blanks `rawText` and swaps a `data:` image address over 2,048 characters for `INLINE_IMAGE_SENTINEL`, which Re-check already resolves on the page), S5-C25 (`pngChunks` and `riffChunks` are generators capped at 20,000 chunks; a 200,000-chunk file stops at the cap), S3-O13 (`SettingsView` and `HistoryView` wrapped in `memo`, `openDetail` in `useCallback`; no render-count test, App has no test harness), and S5-C26 as "say so" (History shows a private-window message when `inPrivateExtensionPage()`; routing History through the background like settings was not done, since checks from private windows are not saved anyway). Added `docs/FIREFOX_CHECKLIST.md` for the owner's manual Firefox pass.

Not done: S3-O12 (zod/mini in the background). Settings and protocol schemas are about 100 lines of zod shared with every page and `mergeSettings` reads zod issue paths; the gain is about 25 KB gzipped in a worker loaded from disk. Left for a time when the schemas change anyway.

### 2026-12-08 · M6 S1-U1 answer language, and S3-R1 wording

Carried items, on my recommendation after the owner asked for the best path. Branch `fix/m6-language` on top of H5.

S1-U1: `answerLanguage` setting (`browser`, default, or `content`). `answerLanguageLine` in `src/lib/pipeline/language.ts` returns one instruction (free-text fields in that language; JSON keys, the `kind`/`status`/`confidence` values, URLs and quotations unchanged), or nothing for an English browser, so English users send the same prompt as before. `runProviders` computes it once and `buildRequest` puts it last. Follow-ups and web handoffs are untouched: a follow-up continues the earlier answer's language and web sites answer in their own. PRIVACY lists the language name as sent data.

S3-R1: the page-copy label and hint (Settings, first run) say copies come from right-click and shortcut checks only, since only those grant activeTab; chip and panel checks are "usually" saved without one (a site the user allowed still works). Capturing for chip checks would need a per-site host permission request; not built, left for the owner.

### 2026-12-08 · M6 S1-F1: images pasted or chosen in the panel

On my recommendation, after H5 bounded PNG parsing (S5-C25) and stopped history rows keeping large inline images (S5-C22). Branch `feat/image-paste` on top of the language branch.

Home's text box takes a pasted image, and the image line has a "choose a file" button (a hidden `input type=file`). `src/ui/imageFile.ts` refuses non-images and files over 25 MB, reads the file into a `data:` address and builds an image check with no page and no file name. `fetchImageBytes` now reads `data:` images through `readBytesCapped` with the download's type check. `prepareImageForCheck` lets a `data:` image run with no tab, and there is no screenshot fallback without a page URL. Web mode says it cannot take an image. Tests: four unit tests, and an e2e that picks a PNG on Home and gets the mocked result in Chromium (its first run found the "lives inside its page" gate).

Known: Re-check from History of a pasted image over 2 KB says the image's page is not open (the row keeps the sentinel, by design). Drag and drop is not wired.

### 2026-12-08 · M2 S2-S1: invisible characters in model prompts

`untrusted()` in `prompts.ts`, the one wrapper for page text, search results, fetched pages, claims and earlier answers, now drops `\p{Cf}` from the body and attributes before defanging, so a zero-width character can no longer split `untrusted_content` past the defang either. The random per-block seal suggested in the audit was not added: `defang` already blocks literal closing tags, and the tag shape is pinned by a dozen tests for little gain. S2-S2 (`wys:open-webmode` input from the page) is partly covered by H1, which refuses the chip's request unless web mode is the user's choice; not revisited here.

### 2026-12-08 · M3 S5-C1: first tests of the background router

`tests/unit/background-router.test.ts` imports `src/entrypoints/background.ts` under the fake browser (menus, omnibox and commands stubbed; panel, jobs and web tab mocked) and drives its message listener: a chip check from a top frame reaches `enqueueJob` with the page's question removed; sub-frame, tab-less and repeated (under 800 ms) checks are refused; `wys:open-webmode` is refused when web mode is not the page trigger; a Gemini token claim is answered from a top frame only; malformed and unknown messages are ignored. Menu clicks: a selection item queues a check with that item's question; link and page items queue only web addresses (a file: link or page sends nothing); clicks inside the extension's own pages or on foreign items do nothing. Address bar: a bare domain or http(s) address is checked as a page, anything else (a javascript: string included) as text with no page, blank input does nothing, and web mode opens a web check instead of a job. Keyboard command: the selection is checked in the tab the key was pressed in; with nothing selected the panel opens but no check runs; in web mode with nothing selected only a web page is checked; other commands are ignored. Removing the nothing-selected guard fails a test.


### 2026-12-08 · Release 1.4.1

Everything on main since 1.4.0: H1 web handoff fixes (PR #8), H2 reliability (#9), H3 docs and wording (#10), M2 S2-S3 Wayback secret links (#11), H4 accessibility (#12), H5 storage and performance (#13), M6 answer language and S3-R1 page-copy wording (#14), S1-F1 image paste (#15), M2 S2-S1 and M3 S5-C1 (#16). Owner asked for 1.4.1 by number; it carries two features (image paste, answer language), which would normally be a minor release.

Verified from a clean worktree of main (none of the uncommitted `dist/` move): compile, lint, format:check, 401 unit tests, zip and zip:firefox, 15 Playwright tests, web-ext lint (0 errors, the same 9 warnings as 1.4.0). The sources zip holds no stray zip.

Recorded, not done: S3-O12 (zod/mini), S5-C2 (job runner tests), M4; Gemini fill still untried by hand in Firefox; store screenshots do not show image paste or the language setting; the `dist/` output move is still uncommitted.

Released as 1.4.1 on 2026-12-08 (PR #17; tag v1.4.1).

### 2026-12-11 · Save as image

Owner wanted a way to show visually why a post is misleading and floated a model-made infographic. Declined: image models garble text and invent details. Built instead, a card drawn by the extension from the result's own fields. Branch `claude/jolly-tesla-86c3a8` from main 18df8b2; the uncommitted question work on main is not in it.

`src/lib/history/card.ts` is pure: `cardContent` (what goes on the card), `fitLines` (wrapping with an ellipsis on the last line; long words and CJK break between grapheme clusters; bidi overrides and zero-width characters dropped), `layoutCard` (draw operations at 600 CSS pixels wide), and `CARD_PALETTES`, copies of the app.css tokens kept equal by a test. `src/ui/resultCard.ts` draws the layout on a canvas at 2x with `measureText`, makes the PNG with `toBlob`, and copies it with `ClipboardItem` where `ClipboardItem.supports('image/png')` says so. The footer row under a result gains "Save as image" and "Copy as image"; the embedded result in History has them too. `toneForClaim` and the claim status labels moved to `schema.ts` so the panel and the card share them. The Copy button no longer says "Copied" after the row or image actions.

Verified: compile, lint, format:check, 428 unit tests (24 in `result-card.test.ts`: fitting, content, layout bounds, pill overlap, palette sync; 3 in `result-card-ui.test.tsx`), build:all, 16 Playwright tests. The new e2e test downloads the PNG from the built extension in Chromium (1200 px wide, PNG signature), copies it, and records no network request while it does. Looked at in the preview harness in light and dark, and with a long post (URL, Chinese, Arabic, six claims, nine sources, a truncated answer). Not covered: Firefox (not run; `ClipboardItem` needs 127 or later, older versions get no Copy as image), and the clipboard is not read back in e2e (Playwright cannot grant clipboard access to an extension origin).

### 2026-12-11 · Web checks in History, and History import

Owner asked to be able to go back to a past check, show it to someone or run it again, kept on the device. Checks run with a key were already saved in full; two gaps were closed. Branch `claude/history-web-import` from main 3f2e23a; the uncommitted question work on main is not in it.

Web checks: the history database moves to version 4 with a `web` store. A `StoredWebCheck` holds the input with the question that was sent, where it opened, whether Gemini got the question by clipboard, and a note. The answer is never read back from Google or Anthropic pages. `listEntries` merges both stores from the same (time, id) cursor, `eachEntry` pages through both for the spreadsheet export, and `exportAll` writes version 2 with a `web` array. Rows are written by `openWebFromPage` (panel and popup) and by the background's `openWeb` (menu, shortcut, address bar, chip), after the tab has opened. Nothing is written from a private window: the panel passes the run's incognito lookup, the popup its tab, and the address bar, which has no tab, asks for the focused window's active tab; when that cannot be told, nothing is written. "Compare in" writes nothing, since that check is already saved. History rows say "On the web" and where it opened. `WebCheckView` offers Open again (same place, no new row), Check with the provider that is set up, the note, and Delete.

Import: `src/lib/history/import.ts`. `exportEntries` reads the file a megabyte at a time and yields each element of the top-level arrays, so only one row is held as text (a 5 GB snapshot cap can produce a file longer than the engine's string limit). Each row is rebuilt through a zod schema of `CheckResult`. Optional fields that do not fit are dropped, lists keep the items that fit, and unknown fields go. Links that are not http(s) are dropped (sources, original source, fact-checks, captures, follow-up sources, the input's page address). A saved page must come from an http(s) page and be under 4 M characters. A question this version does not know is dropped, and the row shows as a fact-check. The first member must be `version` 1 or 2, or nothing is written. Ids already in History are skipped and keep their notes. The saved-page cap runs after an import.

Copy: Settings → On the web and the popup hint said web checks are "not saved to this extension's history". They now say "History keeps the question, not the answer"; the popup says "not saved from a private window" for a private tab. PRIVACY, README and the store form are updated.

Verified: compile, lint, format:check, 449 unit tests (11 in `history-import.test.ts`: the reader at every chunk size from 1 character to the whole file, merged paging across both stores, the version 3 to 4 upgrade, the round trip, re-import, untrusted rows; 10 in `history-web-ui.test.tsx`), build:all, and 17 Playwright tests, run twice. The new e2e test opens a web check from the popup in the built extension, finds it in History, adds a note, exports, clears and imports the file back, then imports it again and gets "Nothing new". One earlier full run failed the Save-as-image test with the panel showing setup (the test's Gemini key not loaded yet); it passed 4 of 4 on its own and in both later full runs. Looked at in the preview harness in light and dark at 400 px.

Not covered: Firefox (not run); an import of a multi-gigabyte file (the reader is tested on chunk boundaries, not on size); a background write after a check opened from the address bar (no e2e drives the omnibox). Closes "History restore" from the 2026-11-27 recorded list.

### 2026-12-11 · Onboarding copy; e2e settings seeding race

- Onboarding's "On the web (no key)" choice still said "Not saved to history." It now says "History keeps the question, not the answer.", as Settings and the popup do since the web checks went into History.
- The e2e `beforeEach` plants old-format settings, deletes the settings record and lets the options page migrate them. The service worker's own first settings load can still be running at that moment: `migrate()` removes the old-format keys when it ends, and a first load that finds a record sweeps them. The options page then migrates defaults and the panel opens on setup. Seen twice in full runs on 2026-12-11 (the Save as image test, then the axe test). The fixture now reads the migrated key back through an extension page and plants again, up to three times, when it is missing; it prints a warning when it does.
- Verified: 452 unit, build:all, Playwright 18 tests × 4 (72 passed, no retry needed), and the retry path forced once (warning printed, settings planted again, test passed).

### 2026-12-12 · Release 1.5.0

Everything on main since 1.4.1: Save as image and Copy as image (PR #18), web checks kept in History and History → Import (#19), three new questions with grouped question dropdowns and the chip's ▾, plus the onboarding copy and e2e seeding fix (#20), and the build output in `dist/` (#21). A minor version for the new features. The history database is now version 4, so History does not survive going back to 1.4.1.

Store copy: the description in `CHROME_WEB_STORE_FORM.md` lists the nine questions in the picker's order, the chip's ▾, and JSON export and import; the single-purpose sentence, the `contextMenus` justification and `PERMISSIONS.md` name the current right-click items. Permissions are unchanged from 1.4.1.

Verified on main plus this commit: compile, lint, format:check, 452 unit tests, build:all, zip and zip:firefox into `dist/` (the manifest says 1.5.0; the sources zip holds no zip), web-ext lint (0 errors, the same 9 warnings), 18 Playwright tests.

Recorded, not done: S3-O12 (zod/mini), S5-C2 (job runner tests), M4; nothing in 1.5.0 tried by hand in Firefox, Gemini fill included; the store screenshots do not show image paste, the language setting, the question dropdown or Save as image.

Released as 1.5.0 on 2026-12-12 (tag v1.5.0).

### 2026-12-12 · Store screenshots from 1.5.0

The five store screenshots were last made from 1.3.3. `scripts/screenshots.mjs` picked Timeline with a radio button, which the question dropdown replaced; it now chooses it from the "Question to ask" dropdown. Regenerated all five (1280×800, dark): they show the question dropdown on Home and "Ask instead" on a result, History with Import, the Answer language setting, and the first-run screen with the corrected "On the web" line. Promo tiles came out byte-identical. File names and order are unchanged, so the README and the store form need no edit.

Not shown: a pasted image, Save as image, a web check in History. A native dropdown's open list does not appear in a page screenshot, so image 2 shows the closed dropdown with Timeline in it.

### 2026-12-14 · New icon

The owner picked form 6F from the icon mockups: a magnifier over a pair of quotation marks, ink (#16181B) on an amber (#E3A008) tile, with the handle running off the corner. It replaces the white lens and tick on blue.

- `scripts/icon-svg.mjs` is the drawing, with three sets of weights: 16 px, 32 px, and 48 px and up. At 16 px a ring that is right at 128 px would be under two pixels wide, and quotation marks inside a lens inside a tile about two pixels across; so the lens fills the tile and the small sizes get a heavier ring and handle. `make-icons.mjs` renders it to `public/icon/` (16, 32, 48, 96, 128) and `screenshots.mjs` uses it for the two promo tiles.
- `src/lib/mark.ts` is the same shape in one color on a 24 grid, used by `Logo` (top bar, popup, options, saved-page view, the Check source and New check buttons) and by the highlight chip. It imports nothing, so the content script stays small. The panel keeps its blue accent; only the mark's shape changed.
- An amber tile needs no rim on a dark toolbar. A dark tile does, and white on amber is too faint at 16 px; both were tried in the mockups and dropped.
- Store images regenerated: the five screenshots (the new mark in the top bar and on the buttons) and both promo tiles.

Not done: the store listings still show the old icon until the next release is uploaded. Nothing tried by hand in Firefox.

### 2026-12-14 · Image to share; questions about an account

Two features on `claude/account-questions-and-images`, not released (the version stays 1.5.0).

**Image to share.** "Make image to share" under a result's verdict opens a screen that draws the result at a size made for posting: a note for replies (1200 × 675), a correction (1080 × 1080), a timeline (1080 × 1080, or 1080 × 1350 for a long one) and a side-by-side (1200 × 675), in light or dark. `lib/history/shareImage.ts` is the pure part (what goes on each layout, the fit to a fixed frame, the reply text); `ui/resultCard.ts` draws it on a canvas, as it does the saved card. No model draws anything and nothing is fetched. The note is the extension's own design; `noteFooter` always ends "shared by a reader. Not a label from this site.", with nothing that can switch it off. Text is tried at smaller sizes before it is cut, one sentence that can never fit does not shrink the rest, and a timeline that drops events says how many.

**Questions about an account.** Ask ids `account-topic` and `account-recent`, offered only in the panel and only when the tab is an account's page (`lib/account/account.ts`: X, Bluesky, Reddit, and `/@name` on any site). They are never presets, defaults, menu rows or "Ask instead" choices. The panel opens the account's page, or on X and Bluesky the site's search of that account, in a tab beside the user's, reads the posts through a new `wys:collect-posts` request to the content script, scrolls that tab a few times, and closes it (`lib/account/read.ts`). No new permission: `tabs.create` and a message to the manifest's own content script need none. The posts go to the model as untrusted content with a prompt of their own (`accountSystemPrompt`), the verdict kind is forced to `unverified` whatever the model answers, lookups and outlet ratings are skipped, and a post in the answer is shown in the site's words when the extension read it (`resolvePosts`), else marked as found by search and linked only if the search retrieved its page. The background drops `account` from anything a content script sends.

Found while testing, and fixed:
- The account card was taken away, and its reading cancelled, as soon as its own reading tab came to the front: Home follows the active tab, and a search or sign-in page is no account's page. On X this would have happened every time. Home now keeps the account for the tab the card opened (`AccountHold`), and only Stop ends a reading early. Found by the e2e test.
- "Same site" for the page a reading landed on was a suffix test, so `notx.com` passed for `x.com`. It is now the host or a subdomain of it.
- X's signed-out pages have no `data-testid` and no `<time>` (seen 2026-12-14): the post's words are found by their `lang` attribute and the date on the link to the post. Mastodon keeps unseen posts as transparent stand-ins holding raw markup; blocks that are not drawn are skipped. Reddit names the author in an attribute inside an `article`.
- The Save PNG button's accessible name ("Save as a PNG file") did not start with its label (axe: label-content-name-mismatch).

Verified: compile, lint, format:check, 542 unit tests (new: `share-image.test.ts` 25, `share-image-ui.test.tsx` 10, `account.test.ts` 27, `account-read.test.ts` 12, `account-ui.test.tsx` 15, one more in `background-router.test.ts`), build:all, web-ext lint (0 errors, the same 9 warnings), 20 Playwright tests. The two new e2e tests run in the built extension: one saves every layout and reads the PNG's size from its header, with nothing requested but the screen's own script; the other asks about an account on a site served from the test's own machine (accounts at `/@name`, the account's page redirecting to a search page as X does), and checks the tab is opened and closed, what reached the model, and the result. Both scan with axe. On real pages: the reader code, bundled, read a signed-in X search page in the owner's Chrome (20 posts over seven scroll steps, each with date, address and counts; 14 by the account kept, 6 reposts left out), and Bluesky, Mastodon and Reddit profile pages in headless Chromium.

Not covered: the built extension doing the whole reading on live X (tab opened, read, closed); pasting a copied picture into X's reply box; Firefox (not run); Reddit and `/@name` sites have no search of one account's posts here, so a topic is looked for in what the account's page lists and by the model's web search; the store screenshots show neither feature; the store description in `CHROME_WEB_STORE_FORM.md` does not mention them yet (the single-purpose sentence and the content-script justification do). "Recent posts worth reading" leaves out replies, posts by others and posts under 15 words, then lets the model pick up to six that make a claim, cite a source or give detail; the owner has not confirmed that definition.

Merged with main after the new icon landed (same day): the pictures draw the new mark, a magnifier over quotation marks, from `lib/mark.ts` (`drawMark` in `ui/resultCard.ts`), as `Logo` does in the panel. Checked again after the merge: compile, lint, format:check, 542 unit tests, build:all, web-ext lint, 20 Playwright tests, and the note and the correction looked at in light and dark.

### 2026-12-14 · Release 1.6.0

Everything on main since 1.5.0: the new icon (PR #24), and the image-to-share screen with its four layouts plus the two questions about an account (PR #25). A minor version for the new features; the owner named the number. The history database and the settings are unchanged from 1.5.0, and so are the permissions.

Store copy: the description in `CHROME_WEB_STORE_FORM.md` gains an Accounts line under "Check more than text", a line on images sized for posting under "Keep a log", and the privacy paragraph names the posts read for a question about an account among what is sent. The single-purpose sentence and the content-script justification already covered them (#25). Version strings and release links in the store documents say 1.6.0.

Store images regenerated from this commit: the five screenshots now show the "Make image to share" button under a verdict. File names and order are unchanged. The account questions are in the question dropdown, whose open list a page screenshot does not show.

Verified on main plus this commit: compile, lint, format:check, 542 unit tests, build:all (both manifests say 1.6.0), web-ext lint (0 errors, the same 9 warnings), 20 Playwright tests.

Recorded, not done: S3-O12 (zod/mini), S5-C2 (job runner tests), M4; nothing in 1.6.0 tried by hand in Firefox; the built extension has not read live X end to end (the reader's code was run on a signed-in X search page on 2026-12-14, the whole flow only against the e2e fixture); pasting a copied picture into X's reply box is untried; the store screenshots show neither the image screen nor an account result; "posts worth reading" is the rule in the 2026-12-14 entry above, which the owner has not confirmed.

### 2026-12-14 · Store screenshots show the new screens; preview squashed on Image to share

The owner asked for store screenshots that show the two features of 1.6.0. The stores take five images, so the set was rearranged rather than extended (`scripts/screenshots.mjs`):

1. `01-fact-check.png`: unchanged in content.
2. `02-image-to-share.png`: the Image to share screen three times: the note for replies in dark, the correction in light, the timeline.
3. `03-account-posts.png`: "Posts about a topic…" with a topic typed on an account's page, the posts found, and "Over time". The preview's account scenario supplies a made-up account and posts.
4. `04-timeline-and-questions.png`: a timeline answer, a directly asked question with its answer, the history list.
5. `05-image-check-and-settings.png`: an image check, the provenance read on the device, the ways to check in Settings.

Dropped to make room: Home with Timeline picked, the check while it runs, Home with a question typed, a saved page, the default question and saved questions in Settings, the first-run screen. File names 02 to 05 changed; the README, `STORE_LISTING.md` and the upload order in `CHROME_WEB_STORE_FORM.md` name the new ones.

Found while making image 2, and fixed: the preview on the Image to share screen was squashed whenever the screen's content was taller than the panel. The box that holds the picture clips it (`overflow-hidden`), which makes it a flex item that may shrink to nothing, so a full column squeezed it instead of scrolling. With a 760 px panel that is every square layout, and the note too. It now has `shrink-0`. Only the on-screen preview was wrong; the PNG was always drawn at its full size. 1.6.0 shipped with this. The e2e test of the screen now compares the preview's shape on screen with the picture's own for every layout; it failed before the fix and passes after.

Verified: compile, lint, format:check, 542 unit tests, build, 20 Playwright tests; all five images looked at.

Not done: no release; 1.6.0 on GitHub still has the squashed preview until the owner asks for 1.6.1.

### 2026-12-14 · Release 1.6.1

One fix since 1.6.0: the preview on the Image to share screen was squashed whenever the screen was taller than the panel (PR #27, the entry above). A patch version; the owner asked for it. The same pull request rearranged the store screenshots, which are not part of the extension. Permissions, the history database and the settings are unchanged.

Version strings and release links in the store documents say 1.6.1. The store description is unchanged from 1.6.0.

Verified on main plus this commit: compile, lint, format:check, 542 unit tests, build:all (both manifests say 1.6.1), web-ext lint (0 errors, the same 9 warnings), 20 Playwright tests.

Recorded, not done: the list under Release 1.6.0 stands, except that the store screenshots now show the image screen and an account result.

### 2026-12-14 · Check the reply in the address; release 1.6.2

The owner reported that on person B's reply to person A, opened at B's own address, a check focused on A's post. Cause: "This page" (panel, popup, shortcut, page menu) sent only `{ url, title }`; the model cannot read X, so it searched for the thread and checked its first post. Nothing named the post the address points at.

Fix (PR #29): `postKeyOf` names the post a single-post address points at (X/Twitter `/status/ID`, Bluesky `/profile/h/post/ID`, Threads `/@h/post/ID`, Mastodon-style `/@h/123`). `extractFocusedPost` reads the post on the page whose permalink has that key, and the posts above it as `thread` (the first and the two nearest, 1,000 characters each). `focusPostOfPage` (`src/lib/post/focus.ts`) turns a page check into that post check, read from the tab with a 1.5 s budget; it keeps the page check when the tab shows another address, does not answer, or returns a different post, and never touches account questions. Called in `useCheckRun.start`, `openWebFromPage` (new checks only, not "Compare in"), and the background page menu, the post menu's fallback and the shortcut. The prompt puts `thread` in `earlier-post` untrusted blocks after the post and says whose post the question is about; the chat handoff keeps the answered post inside the quote fence. Right-click "this post" gets the same context; a reply below the page's post gets the posts up to and including it. Bluesky's thread items (`postThreadItem-by-`) were added to the list of post containers.

Verified: compile, eslint on src/tests/preview/scripts, format:check, 553 unit tests (11 new in `reply-focus.test.ts`), build:all, 20 Playwright tests. Release 1.6.2: version strings in the store documents; one sentence added to the store description's "Posts" line. Permissions, the history database and the settings are unchanged.

Recorded, not done: not tried on live X (the fix needs the page's own post to link to `/status/ID` through its time; if X stops doing that, checks fall back to page checks). Bluesky thread pages may not link a post to itself, with the same fallback. `npm run lint` (`eslint .`) also scans `.claude/worktrees/` in this checkout and fails there.


### 2026-12-14 · Neutral example in the topic box; release 1.6.3

The owner asked for a neutral example in the "Posts about a topic" box, first on the getnerp.com demo, then in the extension. `AskPicker.tsx` now shows `e.g. memory` instead of `e.g. rent control`; the unit test that finds the box by its placeholder follows it.

Verified: compile, eslint on src/tests/preview, format:check, 553 unit tests, build:all, 20 Playwright tests. Merged as PR #30.

Release 1.6.3 on the owner's word: version strings in `package.json`, the lock file and the store documents; the CHANGELOG's Unreleased section becomes 1.6.3. Checked again at 1.6.3: compile, eslint on src/tests/preview/scripts, format:check, 553 unit tests, build:all, 20 Playwright tests. Permissions, the history database, the settings, the store description and the screenshots are unchanged.

Recorded, not done: the preview harness (`preview/fakes.ts`), the store screenshot `03-account-posts` (`scripts/screenshots.mjs` types "rent control") and several unit tests still use rent control as their sample topic.

### 2026-12-14 · Store screenshots: a neutral sample account

The owner asked for the store screenshot to match the neutral topic example. The preview harness's account (`preview/fakes.ts`, still @ridgeline_report) now posts about memory: brain-training games in June, researchers' doubts in October, sleep in November, a review in December, plus the reply, repost and one-liners the "recent posts" question leaves out. Both canned answers, their topic (science) and the search hint follow. The 14 October post was added to the topic answer's sources so its timeline entry cites the right post. `scripts/screenshots.mjs` types "memory".

Regenerated: `03-account-posts.png`, and `04-timeline-and-questions.png`, whose History panel lists the account check. 01, 02, 05 and the promo tiles came out pixel-identical and were left as committed.

Verified: compile, eslint on src/tests/preview/scripts, format:check, 553 unit tests, build:all, 20 Playwright tests.

Recorded, not done: unit tests (`account*.test.ts*`) and one e2e test still use rent control or Measure R as sample data; they are not shown to users.

### 2026-12-18 · US spelling in user-facing text

Surface: interface strings, error messages, the saved-page title, the Explain prompt, README and the Chrome Web Store form text.

Fixed: Settings "Behaviour" → "Behavior"; "Check cancelled" → "Check canceled" and the `Cancelled.` messages → `Canceled.` (the error code stays `cancelled`); "not recognised" and the `unrecognised format` label → "recognized"; "organisations" in the Explain prompt; README "licences"; "labelled" and "recognised" in `docs/CHROME_WEB_STORE_FORM.md`. The saved page's tab title had an em dash and is now "WhatsYourSource: saved page". Identifiers (`UNRECOGNISED_FORMAT`, `CancelledError`) and comments are unchanged.

Verified: compile, lint, format:check, 553 unit tests, build. Playwright not run.

Recorded, not done: the model prompts still write number ranges such as "2 to 6 sentences" with an en dash; they are read by the model, not by people.
