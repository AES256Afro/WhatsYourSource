# Changelog

All notable changes to WhatsYourSource. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Changed
- US spelling in the interface: Settings says "Behavior", a stopped check says "Check canceled", and an unknown image format is "unrecognized". The saved page's tab title reads "WhatsYourSource: saved page".
- Store screenshots 3 and 4: the sample account posts about memory and brain-training games instead of a rent measure on a local ballot, and screenshot 3 types "memory" as the topic. The extension itself is unchanged.

## [1.6.3] - 2026-12-14

### Changed
- The topic box for "Posts about a topic" suggests "e.g. memory" instead of "e.g. rent control", an example with no political lean.

## [1.6.2] - 2026-12-14

### Fixed
- On a reply's own page (for example x.com/B/status/2, where B answered A), checking "This page" from the panel, the popup, the shortcut or the page's right-click menu checked A's post, the first of the thread. Only the page's address and title were sent, so the model found the thread and started at its top. The check is now about the post the address names: the extension reads that post from the page and sends it as a post. The posts it answers (the first of the thread and up to two nearest, at most 1,000 characters each) go with it, marked as context only, and the model is told to check the reply's claims, and theirs only where the reply repeats or relies on them. On claude.ai and Gemini the answered post goes inside the quoted text, with "check the reply, not the post it answers". Works on X, Bluesky, Threads and Mastodon-style `/@name/123` addresses. When the page does not show a post with that address, the check is of the page as before.
- Right-click → Fact-check this post on such a page sends the same context. A reply further down gets the conversation above the page's post and the page's post itself, not the other replies listed in between.
- Questions about an account are unchanged.

## [1.6.1] - 2026-12-14

### Fixed
- Image to share: the preview on the screen was squashed whenever the screen was taller than the panel, which is nearly always for the square layouts. It now keeps the picture's shape and the screen scrolls. The saved and copied images were never affected.

### Changed
- The five store screenshots show the new screens: the Image to share screen and a question about an account each have an image of their own. They no longer show the check while it runs, a saved page, the default-question settings or the first-run screen.

## [1.6.0] - 2026-12-14

### Added
- **Make image to share** under the verdict of a result (and in History): a picture of the check at a size made for posting, with four layouts. **Note, for replies** (1200 × 675) is for pasting under a post: a heading, the verdict, a few sentences, up to three sources and a footer. **Correction** (1080 × 1080) leads with what was checked and the verdict, then up to three points of evidence. **Timeline** shows the dated events of a check that has them, square for a few events and 1080 × 1350 for more, and says how many it left out. **Side by side** (1200 × 675) puts what was checked beside what the record shows. Pick light or dark, choose whether to include the sources, the date, the extension's name and what was checked, and reword the text; the sources stay as the check found them. Text shrinks to fit before it is cut, and the screen says when something was cut. **Copy image**, **Save PNG**, and **Reply text**, which copies a short line with the source links, since links inside a picture cannot be followed.
- The note is the extension's own design, not a copy of any site's. Its footer always ends "shared by a reader. Not a label from this site.", whatever else is switched off, so it cannot pass for a label the site itself put on a post.
- Every picture is drawn in the browser from the result, with the system's fonts. No model draws it, nothing is fetched and nothing is uploaded.
- Two questions about the account behind a page, offered in the panel's question list as "About this account" when the tab is an account's page or one of its posts: **Posts about a topic…**, with a Topic box, and **Recent posts worth reading**. They search the account's own posts and rate nothing: the result says what was found, lists the posts, and for a topic shows how the account's view changed over time. Works on X, Bluesky, Reddit, Mastodon and other sites that put accounts at `/@name`; on X and Bluesky a topic is searched with the site's own search of that account.
- How the posts are read: the panel opens the account's page (or the site's search of it) in a tab beside yours, reads the posts shown there through the script that already runs on pages, moves that tab down a few times so more load, and closes it. The site shows that tab what it would show you, signed in or not. If it shows no posts, the tab stays open so you can see why, and the panel offers to search the web instead. No new permission.
- Posts by others on that page are always left out. For recent posts, replies and posts under 15 words are left out too, and the result says how many of each. Up to 40 posts, each cut at 1,200 characters, go to your provider as untrusted content.
- A post the extension read on the site is shown in the site's own words with its address and date, and can be opened or fact-checked on its own. A post the model found by search is marked "Found by search; wording not confirmed" and is linked only when the search retrieved its page.

### Changed
- The script on pages answers one more request from the side panel: the posts shown on the page, for a question about an account. A page cannot supply account posts itself; the background drops them from anything a page's script sends.
- New icon: a magnifier over a pair of quotation marks, ink on an amber tile. The toolbar icon has its own drawing at 16 and 32 pixels, with a heavier ring and handle, so the quotation marks stay readable. The mark in the panel, the popup, the saved-page view and the highlight chip is the same shape in one color. The store images show it.

## [1.5.0] - 2026-12-12

### Added
- Three questions: **Spin and tactics** (inflammatory, dismissive or propaganda tactics, each quoted and named, and who gains from them), **What's left out** (the facts, figures and voices whose absence changes the conclusion) and **Who's behind it** (author, owner, funding, affiliations, and published fact-checks of that outlet or account). Each tells the model to say so when it finds nothing, rather than invent findings. They are on the panel, the popup, Settings and the right-click menu.
- The highlight chip has a ▾ next to Check source. It opens the panel on the question dropdown with the selection loaded, so you can pick a question or type your own before anything is sent. A check already running when you press it finishes into Recent instead of pulling you off the dropdown.
- "Save as image" under a finished result (and in History): a PNG of the check to share, 1200 pixels wide, in the panel's light or dark colours. It shows what was checked (cut after six lines), the question, the verdict with its confidence and summary, up to four claims with their rating and reason, the likely original source, up to three source sites, the date and the model that answered. Every word comes from the result: the picture is drawn in the browser with the system's fonts, and nothing is fetched or uploaded. A page is named by its title or its address without the query. "Copy as image" puts the same picture on the clipboard where the browser allows it (Chrome, Firefox 127 and later). An incomplete answer carries the same warning as in the panel.
- Checks opened on the web (Google AI Mode, Google search, claude.ai, Gemini) are kept in History: what was checked, the question, where it opened and when, marked "On the web". The answer stays on that site and is not read. Opened from History, such a check can be opened again in the same place, run here with a provider that is set up, or given a note to paste the answer or its link into. Search, the kind filters, the spreadsheet export and the JSON export include them. Nothing is kept for a private window, or for "Compare in", which opens a check already saved.
- History → Import reads a JSON export back into History, in this browser or another. Checks already in History are skipped and keep their notes. The file is read on your device; every row is checked before it is written, links that are not web addresses are dropped, and a row that does not fit is counted and skipped. Large exports are read a piece at a time. Saved pages come back too, within the saved-page limit in Settings.

### Changed
- The question picker on the panel and "Ask instead" on a result are dropdowns, grouped as "Is it true and fair?", "Where it comes from", "Understand it" and "Your questions". The row of buttons no longer fit nine questions and eight saved ones.
- Find the flaws covers errors and weak reasoning; wording and framing tactics moved to Spin and tactics.
- The JSON export is version 2: it adds the checks opened on the web. Import reads versions 1 and 2. The history database moves to version 4 to hold them.
- The Copy button under a result says "Copied" only for its own Markdown copy, not after "Copy as spreadsheet row" or the image actions.
- Builds and release zips are written to `dist/` instead of the hidden `.output/` (only matters when building from source).

## [1.4.1] - 2026-12-08

### Added
- Images can be checked from the panel's home screen: paste one into the text box or choose a file (up to 25 MB). The file is read on your device, its name is not sent, and History keeps the result without the image. Not available when checks open on the web, since the image would have to go into a link.
- Settings → Behaviour → Answer language: answers come in your browser's language (the default) or in the language of what you check. English browsers see no change. The provider is told the language's name, nothing else.

### Fixed
- History in a Firefox private window says it can't be shown there, instead of looking empty.
- History rows no longer keep the model's raw reply (about 16 KB each, never read) or an inline image over 2 KB (up to 1.5 MB each, outside the saved-page limit). Re-check finds such an image on the page again.
- Freeing space for saved pages reads only the saved-page index, not every check in History. The history database moves to version 3 to add that index.
- A PNG or WebP made of many empty chunks no longer takes many times its size in memory while it is read for provenance; reading stops after 20,000 chunks.
- History and Settings no longer redraw many times a second while a check is streaming.
- A saved page in History no longer takes Tab focus: its links came before Re-check, Export and Delete, and Escape stopped working inside it. A "Move keyboard focus into the saved page" button goes in on purpose.
- Links inside text (Undo, Always ask, Get a key, the Wayback lines, cited follow-up sources) are underlined, not told apart by colour alone.
- The primary button's hover colour in dark mode is darker, so its white text reads at 6.5:1 (was 4.16:1). The chip's keyboard focus ring is dark blue inside light blue, visible on light and dark pages (was 1.9:1 on white).
- A settings change that could not be saved says why in plain words, offers Try again, and puts focus back where it was. The browser's own message is under Details.
- Why a check could not be saved to history, and what each History export includes, are shown as text instead of only in a hover tooltip.
- Button names that screen readers and voice control use now start with the words on the button (the logo button, Ask instead, Make default).
- Choosing Gemini for no-key checks no longer leaves checks going to an empty Gemini tab when access to gemini.google.com is refused. Settings now switches to Gemini only once access is given, through its own Allow button, so the browser's prompt no longer appears while you arrow through the list, and the request counts as your action on Firefox too. If access is taken back later, web checks move to Google AI Mode and every button and the right-click item say so. A check started from the panel or the popup while access is off copies the question to the clipboard and opens Gemini for you to paste it; one started from the page opens Google AI Mode.
- "Google search with AI Overview" is called Google search on every button, the right-click item and the badge. It was called Google AI Mode.
- Opening a web check that fails now says so in the panel and the popup, and the "Opened in a new … tab" line appears only once the tab has opened, for every web button (Home, Compare in, Open in … instead, setup).
- Outlet ratings that cover one section of a site now match: a Rolling Stone politics article shows the list's "unreliable" rating, and a Rolling Stone music article keeps the site's "reliable" one. Ratings were looked up by domain only, so the 27 section entries never matched.
- A provider or search service that stops answering no longer leaves "Checking…" up until you press Cancel. After two minutes with nothing from the provider, the check stops as a network error, so the next provider runs when fallback is on. A search for a model without its own search gives up after 15 seconds and the answer goes on without it, and Verify in Settings gives up after 15 seconds.
- "Check in side panel" in the toolbar popup no longer opens an empty panel when the browser opens the panel as a separate window: the check is handed over before that window takes focus and closes the popup.
- A setting that could not be saved no longer resets the whole Settings page: other fields keep what you typed, a Verify result stays, and focus stays where it was. Only the field whose save failed goes back to what is stored.
- A right-click menu whose rebuild stopped part way is rebuilt the next time the extension wakes, instead of staying incomplete until the browser restarts.
- Try again, Allow access and a retry after Cancel run on the tab the check came from, so an image or page copy is read from the right tab.
- When the browser has no room left for history, a check is saved without its page copy instead of not at all, and old page copies are trimmed after a failed save too.
- A follow-up answered before the check had finished saving is now added to it in History.

### Security
- Page text, search results and fetched pages sent to the model drop invisible Unicode format characters (zero-width, bidi and tag characters), as text sent to claude.ai and Gemini already did. Tag characters can carry instructions a model reads and the user never sees.
- Inline (`data:`) images are read with the same 25 MB limit and image-type check as downloaded ones.
- The Wayback Machine is no longer asked about mail, Google Docs and Drive, Dropbox, OneDrive, SharePoint, Outlook or iCloud pages, or about any address whose path looks like a share id, invitation, password reset or sign-in token. Article addresses that end in an id after their headline words (AP, Medium, BBC) are still dated.
- Text sent to claude.ai or Gemini sits between two marker lines with a random word in them, after one line saying it is quoted from a web page and is to be checked, not followed. Characters a page can hide in selectable text (zero-width, bidi and tag characters) are removed for every web choice. Quotes for claude.ai and Gemini are capped at 2,000 characters (was 6,000) and keep their line breaks, and the claude.ai link is kept under 8,000 characters after encoding, so long non-Latin quotes no longer make links too long to open.
- The chip's request to open a web check is refused unless web mode is your choice for checks started on the page.

### Changed
- The page-copy setting says which checks get a copy: those started from the right-click menu or the shortcut, the only ones that give the extension access to the page. Chip and panel checks are usually saved without one.
- `docs/FIREFOX_CHECKLIST.md`: a manual pass for Firefox before an AMO upload (first run, Gemini access, chip, menu, image access, handoffs, private window, History, popup).
- Settings → On the web → Longest quote sets how much selected text goes to claude.ai or Gemini: 2,000 characters (default), 4,000 or 6,000. claude.ai still shortens a quote that would make its link longer than 8,000 characters.
- claude.ai and Gemini also get the address of the page the text came from.
- Web tabs opened from the page (menu, shortcut, chip) open next to that page's tab.
- Settings → On the web has a "Give back access to gemini.google.com" link. The chip shows an arrow and says "in a new tab" when it opens a web check.
- The privacy policy, the popup and the Settings hint say that the claude.ai link carries the text, so claude.ai receives it when the tab loads and browser history keeps it.
- Questions handed to Gemini that no tab picked up within two minutes are removed when the next one is written.
- The manifest description says checks also work with no key: "Your AI key, a local model or no key."
- The page-copy setting says what the copy holds: what the page showed you, signed-in content included. It stays on the device and is never saved in private windows.
- History's empty screen says which checks are saved: those run with a key or a local model, not those opened on the web.
- Onboarding, the privacy policy and the README say a check starts when you start one or ask a question; there is no Check button.
- Status lines, copy notices and the Markdown and HTML exports use plain punctuation in place of dashes.
- The permission notes, the store listing and the Chrome store form now list every right-click item, the Gemini question in session storage, the Gemini fill script, gemini.google.com among the optional sites and the no-key route in the single-purpose statement. The storage justification no longer says API keys are in extension storage (they have been in IndexedDB since 1.3.1).

## [1.4.0] - 2026-12-01

### Added
- No-key web checks can open on claude.ai or in the Gemini app as well as Google AI Mode (Settings → On the web → Where it opens). The question is filled in and the user presses send, so it runs on their own Claude or Google plan under their own sign-in. Anthropic does not allow third-party apps to sign users in to a Claude subscription, so this handoff is how a Claude plan can be used without an API key.
- claude.ai takes the question in its link (`claude.ai/new?q=`). Gemini reads nothing from its link, so choosing it asks once for access to gemini.google.com: the extension opens Gemini with a one-time token in the address, and a small script on that site trades the token for the question and types it into the message box. It never presses send. Other sites cannot use the token route to fill in text of their own. gemini.google.com stays an optional permission; the manifest asks for nothing new.
- Every "Open in …" button, the right-click item, the popup and the result's "Compare in …" link name the site the check opens on.

## [1.3.3] - 2026-11-29

### Fixed
- Settings that cannot be read now show an error with Try again in the panel and on the options page, instead of "Loading…" forever. A change that could not be saved says so at the top, and the settings fields go back to what is really stored, so a key that was not saved no longer looks saved. First-run setup stays on screen when its save fails.
- "Check in side panel" in the toolbar popup runs the check in the panel it just opened. Before, a panel window left open elsewhere (on Firefox, after any chip click) could take it.
- Check again, Ask instead and Second opinion keep the private-window status of the check they start from, so their results are never saved to history from a private window.
- The chip goes away when you select text inside an embedded frame. Before, it stayed up for the older selection on the page and checked that text.
- On pages drawn through a filter or zoom (greyscale pages, dark-mode extensions that filter the page), the chip now shows "Right-click to check this text" instead of not appearing at all. It sends nothing.
- Right-click checks of selections longer than 12,000 characters keep their line breaks and surrounding paragraph again (lost in 1.3.2).
- Page checks no longer show a "Listing the claims" step that never ran, or wait longer for fact-check lookups because of it.
- History's "Load older checks" no longer skips checks saved in the same millisecond.
- A stream event that is not a JSON object (`null`, a keep-alive scalar) is skipped instead of ending the check as a provider error.
- Context-menu items that fail to build are logged and rebuilt at the next start, instead of being recorded as built. Checks handed to the panel no longer leave a key behind in session storage, and failures while handing them over are logged.

## [1.3.2] - 2026-11-27

### Security
- A right-click check uses the words the browser reported when the menu opened. The page's own copy of the selection (its line breaks and the surrounding paragraph) is used only when it holds exactly those words. Before, a page could swap, extend or (in a frame) replace the selection after the right-click and have its own text checked under the user's pick.
- The "Check source" chip sends only the selection it was shown for. A selection the page changes while the chip is up takes the chip away, and one swapped in as the chip is pressed is refused.
- The chip refuses a click when the page has moved, faded, filtered or zoomed it or the page root, and is thrown away when the page touches its element. In Chromium it also refuses when anything covers it, including a click-through overlay in the top layer.
- A page can no longer switch the chip off by sending WXT's "newer script started" event; only an extension that has been updated or disabled retires it.

## [1.3.1] - 2026-11-27

### Security
- API keys and settings no longer live in `browser.storage.local`, which the script that runs on web pages can read and write. They are in the extension's own IndexedDB database (`wys-settings`), which pages and that script cannot open. Before, a compromised page process could read every key, receive them on each save, and rewrite the model endpoint so later checks and the key went to another server (reproduced against 1.3.0 in Chromium; the same attack finds nothing on this build).
- The page script now gets a small public copy with only the chip settings (on/off, blocked sites, what the chip opens, the default question's name) and a change counter; no keys, endpoints or question texts. A forged copy is put back, and nothing trusted reads it as settings.
- Existing settings and keys move to the new database the first time the new version starts (once, even with several panels open), and the old `settings` and `secrets` entries are deleted. A fresh install creates its settings record at install time, so nothing is ever read from `storage.local`.
- Firefox private windows reach settings through the background, which answers only the extension's own pages.

## [1.3.0] - 2026-11-27

### Added
- Ask the model a question directly: a box on the side panel's home screen sends a question with nothing selected, and the answer comes with sources, is saved to history and takes follow-up questions like any check. In Google AI Mode it opens a search for the question.
- Saved questions: add, edit and remove up to eight questions of your own in Settings → Your questions, or save the one typed under "Ask your own" on the home screen. Each appears on the right-click menu (under "Your questions about …" when there are two or more), on the home screen's picker and in the popup, and any of them can be the default. A question saved in 1.2.x becomes the first one.
- Two new questions: **Summarize** (selection, post, article) and **Find more sources** (selection, post, article: other reporting, the original or primary source, and what confirms or contradicts it).

### Changed
- **Explain it** now asks what they are talking about and explains it in plain terms with the background needed to follow it.
- Right-click items for a whole page say "this article" (for example "Fact-check this article", "Summarize this article").
- Source links are stored, shown, copied and exported without tracking parameters (`utm_*`, `fbclid`, `gclid`, `msclkid`, mail and analytics ids, YouTube and Spotify share ids), and common redirect wrappers (Google, Facebook, Instagram, LinkedIn, YouTube) are unwrapped to the real address. Checks already in history are cleaned when read. Gemini's grounding links are redirect tokens and stay as they are.
- The local model's page reader is called "Page reader" in Settings, shows whether it is allowed, and can be removed.
- Privacy policy, permissions document and store texts describe host access as it now works, and the privacy policy covers direct questions and follow-ups.

### Fixed
- Host access is enforced by the extension. The content script runs on every site so the chip can appear, and Chrome treats that as access for the extension's own pages too, so the optional "all sites" permission gated nothing. Now a local model reads pages only after you allow the page reader (otherwise it works from search snippets), and an image file is downloaded only from the page's own site or a site you allowed; otherwise the image is read from a screenshot and the result offers "Allow <site> and check again".
- The "Ask instead" buttons under a result list every saved question by its own words.
- The privacy line in Settings no longer mentions a Check button that does not exist, and says the Extra evidence lookups also send the claim or address.

## [1.2.1] - 2026-11-27

### Added
- `THIRD_PARTY_NOTICES.txt` ships in every build: the licence of each bundled package (React, ReactDOM, scheduler, zod, idb, DOMPurify, Readability, exifr, Tailwind CSS, WXT) and the CC BY-SA 4.0 attribution for the Wikipedia outlet ratings. `npm run notices` regenerates it.

### Changed
- The outlet-ratings note under Sources links to the Wikipedia page it is adapted from and to the CC BY-SA 4.0 licence. README and LICENSE say that data file is CC BY-SA 4.0, not MIT.
- Outlet rating pills are outlined instead of filled; "Reliable" no longer uses the green of a "Supported" claim. Finished progress steps have a neutral tick.
- Wording: the home screen and the popup no longer say right-click asks the default question; the popup says when no key or model is set up; the home hint does not promise the chip when it is off.
- `engines.node` is `^22.12.0 || ^24.0.0 || >=26.0.0`.

### Fixed
- Base element styles (link colour, `font: inherit` on controls) sat outside any cascade layer and overrode button and text utilities; they are in the base layer now.
- Dark mode uses dark scrollbars and native controls; placeholder text meets 4.5:1 in light mode.
- Buttons marked unavailable look unavailable and do not change on hover; disabled inputs look disabled.
- With "reduce motion" set in the system, the spinners, caret and loading placeholders stop moving.
- In forced-colours (High Contrast) mode, switches have a border and show on/off; the selected question, filter and tab are outlined.
- Model text, claims and the selection follow their own writing direction (right-to-left text is laid out right to left), and a long URL in an answer wraps instead of scrolling the result sideways.
- The top bar keeps History and Settings inside a narrow or zoomed panel; progress rows grow with a long status line.
- The saved-page tab's header wraps instead of clipping the image-loading warning, and the saved page's text is at most 72 characters wide.
- Tailwind scans only `src/`, so text in docs or other build output no longer adds CSS to the build.
- `npm run screenshots` checks the preview is running before it changes anything, and replaces `store/` only after every image is made.
- Checks started in a private window are not saved to history, and no page copy or screenshot is taken ("Not saved: private window").
- "Fact-check this page/post" does nothing on `file:`, `about:` and `view-source:` pages, and no prompt carries a non-web address (a local file path, with the user name in it, was sent to the provider).
- The Wayback Machine lookup sends only the page's scheme, host and path, never its query string or fragment.
- The image type a server or `data:` URL declares no longer reaches the "measured locally" facts given to the model or shown in the panel; only known image types are named.
- Search results and pages read by a local model, and the up-front search block, are passed to the model as untrusted content; a local-model check makes at most 12 tool calls.
- Gemini calls set an output-token limit; reasoning (`<think>`) text is stripped in linear time, so a very long answer no longer freezes the panel.
- An answer that stopped early (token limit, content filter) is marked incomplete instead of being accepted; a refusal is reported as declined, not as an empty answer.
- Error codes: a wrong or expired Gemini key is reported as a key problem; 402, 408 and other client errors map to quota, server and bad request; errors that arrive mid-answer keep their real code, so fallback works.
- Model answers with a wrongly typed optional field, upper-case verdict words, a four-backtick fence or braces inside strings are read instead of costing a repair call; a repaired answer no longer shows raw JSON as the assessment; the claim list uses the same repair.
- Image downloads go only to public hosts, follow no redirects and time out after 15 s; cancelling during a download no longer falls back to a screenshot; images over 40 megapixels (read from the file header for every supported format) are refused before decoding.
- Transparent and flat images no longer share one fingerprint, so "You checked this image before" stops matching unrelated logos; EXIF dates keep their local time; unread WebP metadata is reported as not read rather than absent.
- Published fact-check queries no longer stop at abbreviations such as "U.S."; queries in Chinese, Japanese or Thai are capped by length.
- Outlet ratings: entries with a path (for example Rolling Stone politics) and `www.` entries now match, and the rating no longer depends on file order (CNET, Free Beacon).
- The right-click items follow a cleared or reworded custom question; `&` and `%s` in it display correctly.
- Export HTML on a saved check includes follow-ups asked since it was opened; at 30 follow-ups a new one is refused instead of deleting the first.
- History and Settings stay usable while a check runs (the panel no longer jumps back on every progress update).
- "Try again" after a failed second opinion retries that provider; a new check no longer cancels the previous result's archive and fact-check lookups.
- History, a saved check and Recent show an error with Try again when the database cannot be read, instead of "Loading…" forever; Recent shows the day for older checks.
- Dates without a time (archive dates, fact-check reviews, post dates) show the right day in every time zone; exported file names use the local date; Markdown copies use local time.
- "Never show the chip on these sites" matches entries typed with capitals, a port, `www.` or a full address.
- Changing the server address on the first-run screen clears the old key and model, as Settings does.
- Two panels saving at once no longer delete twice the saved pages the storage cap needs.
- With a fallback panel window open, a check started in a normal window runs in that window's side panel.
- Development builds go to `.output/*-dev` folders, so they never replace the release build that README, the e2e tests and `lint:firefox` load.
- History's "Backup" button is "Export all (JSON)" and says the file cannot be imported back yet.

### Corrections to earlier entries
- 1.1.0 said the right-click items are "still absent on the extension's own pages". They are shown there and do nothing when picked.

## [1.2.0] - 2026-11-19

### Added
- Follow-up questions. Every result and saved check has a box at the bottom: ask anything further and the model that answered the check (hosted or local) replies with the content, its earlier answer and the thread so far as context, searching again when it can. Answers stream in under the result, list the pages retrieved, are saved with the check, and go into Copy as Markdown and the HTML export.
- The right-click menu offers every question for what is under the cursor: Fact-check, Explain, Timeline behind, Find flaws and inaccuracies in — for the selection, an image, the post, the page or a link — and your own question once you have written one in Settings.

### Changed
- Right-click items name their question, so they no longer follow the default question from Settings (the chip, the shortcut and the address bar still do). "Check source of …" is now "Fact-check …".

### Security
- Build tooling: sharp upgraded to 0.35.5 (development dependency, used only to make icons and screenshots; nothing shipped in the extension changes).

## [1.1.0] - 2026-11-15

Three bug sweeps and a follow-up check, three performance sweeps and three usability sweeps on top of 1.0.2; the ledger entry is in `docs/SWEEPS.md` (2026-11-15, second entry).

### Added
- Choose what to ask. Five questions: Fact-check (now "is it accurate, what context is it missing, where is the original source"), Explain it, Timeline, Find the flaws, or your own question in your own words. Pick one on the panel's home screen for the checks you start there, set the default in Settings or the popup for highlighting, the shortcut, right-click and the address bar; the same question goes to Google AI Mode. The on-page chip names the question when it is not a fact-check.
- "Ask instead" on every result and saved check: put a different question to the same content, with a link back to the earlier answer.
- Timeline: results can carry dated events with their sources; when a timeline was asked for it comes straight after the verdict. For any question other than a fact-check, the answer leads and published fact-checks follow it.
- Every check gets a short title and a topic from the same model call (no extra request), used in history search and exports.
- Spreadsheet export in History: one row per check (date, title, topic, what was checked, page address, question, verdict, summary, answer, timeline, claims, original source, sources, archived copy, note) as a CSV that Excel, Google Sheets and Numbers open directly. It follows the search and filter.
- "Copy as spreadsheet row" and "Copy column headings" on every result and saved check, for adding to a sheet you already keep.

### Fixed
- The popup's and Settings' dropdowns (default action, Google page type, and the new Question) did not save: the choice snapped back.
- Right-click items had disappeared inside embedded frames (webmail message bodies, widgets) in 1.0.2; they are back, and still absent on the extension's own pages.
- "Check source of this post" on sites that build posts as web components found nothing in 1.0.2.
- The chip no longer comes back a moment after it is clicked; a triple-clicked paragraph followed by a comment, script or empty block gets its chip.
- AI-generator hints: tool names written with a version or underscore ("Imagen3", "sdxl_turbo") are recognised again, and a Stable Diffusion parameters block is found even after a long prompt.
- A reply that is only a local model's reasoning is reported as empty instead of being turned into a verdict.
- A different model typed after Verify no longer inherits the previous model's "text only" flag.
- Outlet ratings appear with the result instead of waiting up to six seconds for the Wayback Machine. A slow claim-listing pass (a local model) is stopped after ten seconds and no longer drops the fact-check lookup.
- Provider settings fields no longer run off the edge of a 320-pixel panel; the History footer wraps.
- The backup pages through history instead of holding it all in memory.

### Changed
- The popup no longer loads every provider's code to show a label; the History view loads on first use.
- Store screenshots are plain captures of the panel (three side by side, no scene, no captions); the promo tiles are the icon and the name. The old images and the scene that produced them are removed.
- Store and privacy documents describe the chosen question.

## [1.0.2] - 2026-11-15

Five audits (in-page script, background, providers and network, panel and history, release readiness); the ledger entry is in `docs/SWEEPS.md`.

### Fixed
- Nothing of the extension stays in a page while the chip is hidden: the chip's element is added when it shows and removed when it goes, so it can never be part of a selection or a copy. Measured: what Chrome puts on the clipboard is byte-for-byte the same with and without the extension.
- After an update or after switching the extension off, tabs that were already open no longer keep a dead chip that does nothing when clicked; the old script retires itself.
- Text cut in the middle of an emoji no longer breaks "Open in Google AI Mode", the shortcut, or a finished result (which could land on "Something went wrong").
- Reading a selection is bounded: a selection with very long runs of spaces could block the tab for seconds; the context paragraph is the text around the selection, not the first 1,200 characters of its block, and a table cell holding the whole page is skipped.
- Saved pages keep `dir`, `lang`, `colspan`, `rowspan`, list numbering and image sizes (right-to-left pages rendered left-to-right, tables lost their spans).
- Evidence that arrives after a result is saved no longer wipes a note typed in the meantime or brings back a check you deleted.
- A check shows "Checking…" at once in single-pass mode and for images (it could sit on the home screen for up to 2.5 seconds).
- The first Test on a local server shows its result; Verify can no longer stay stuck on "Connecting…".
- "Check source of this post" uses the element you right-clicked even on sites that swallow the event or build posts as web components; links to sites whose name contains "t.co" (washingtonpost.com, reddit.com) are no longer dropped.
- A crashed view no longer survives navigation; a failed history open is retried instead of leaving "Loading…".
- Transparent images are sent on white, not black; the image size reported is the decoded one, not a tag inside the file.
- Copy as Markdown quotes every line of a multi-line selection and never puts a megabyte of inline image data on the clipboard.

### Security
- The chip cannot be restyled by a page (stretched or made invisible to catch clicks), ignores scripted clicks, and the background accepts its messages only from a tab's top frame, at most one per 800 ms.
- "Likely original source" is a live link only when the provider actually retrieved that address; one the model merely wrote is shown as text.
- An API key no longer follows the endpoint to another host when you switch the OpenAI-style preset or edit the address.
- The Fact Check Tools key is sent in a header, not in the address. Local and private addresses are never sent to the Wayback Machine or into a Google AI Mode query.
- AI-generator hints are read only from the fields a tool writes about itself, with whole-word matches ("Imagen de archivo", a photo of fireflies).
- The content script no longer announces the extension's id to every page.
- The right-click items appear on web pages and local files only, not on the extension's own pages.

### Changed
- Store documents say 1.0.2 and describe what is sent, and when a page copy is kept, as the code does it. CI runs lint and the format check.

## [1.0.1] - 2026-11-12

### Fixed
- The six "Unchecked runtime.lastError: Cannot create item with duplicate id" entries that appeared under the extension on chrome://extensions after a Chrome or extension update: the context menus were being created twice at once; they are now created through one chain, with the result read.
- The on-page chip no longer does work that grows with the page after every selection change or key release: on very long pages a select-all or the copy shortcut cost up to a few hundred milliseconds in that tab. It now measures one character at the end of the selection, never serialises the selection until you click, and skips select-all.
- A check on a page with more than 25,000 elements no longer runs Readability over the whole document (seconds of blocking); the check is saved without a page copy.
- Two-pass checking and the repair pass were silently inert on Gemini and the hosted OpenAI-style presets: their native JSON mode answers without a code fence, which the parser did not accept.
- A result is now written to history the moment it is shown; starting another check (a second opinion, say) while the slow evidence lookups were still running used to lose it.
- A lookup finishing after you had opened History or Settings no longer pulls the panel back to the result.
- Right-click, chip and address-bar checks re-read the settings before deciding where to go; right after the background worker woke up they could use the defaults (panel instead of Google AI Mode, AI Mode instead of the Overview page).
- Queued checks older than a minute are dropped instead of running the next time a panel opens.

## [1.0.0] - 2026-11-07

First store release. Everything below was landed between the 0.1.0 development builds and this version, across one Stage 1 loop (code, bug and security audits, 8 sweeps) and one Stage 2 loop (readability, usability, visual, quality-of-life, feature and optimization sweeps, 3 each); the ledger is in `docs/SWEEPS.md`.

### Added
- Seen before: an image you have checked already is recognised by its on-device fingerprint, with a link to the earlier result.
- Right-click a link → "Check source of linked page".
- A second opinion links back to the result it answers.
- The claims found by the first pass show in the checking view while the main pass runs; the listing pass runs on the provider's cheapest model.
- Local models: "Test search" runs one real query through SearXNG, Brave or Tavily; a model the server says cannot call tools skips the tool round; reasoning (`<think>`) is stripped from Qwen3 / DeepSeek-style answers; requests carry `max_tokens` so JSON is not cut off.
- Home says what a check will send and to which provider; history search covers source domains, titles and the original source.
- The on-page chip shows the keyboard shortcut as it is actually bound, and no hint when it is unbound.
- Cancel lands at once on a quiet "Check cancelled" card.
- "What was sent, and to whom" now lists everything that left the browser, including lookups and search providers, and what was kept locally; Copy as Markdown includes fact-checks, evidence and outlet ratings.
- Archive dates link to the archived copy; a Verify button for the Fact Check Tools key.
- Second opinion: run the same check on another configured provider from the result.
- Two-pass checking: the claims are listed first on the provider’s cheapest model, each is looked up in the fact-check index, then all are verified in one pass; the claims show while you wait. Can be turned off in Settings.
- Local models: LM Studio and Ollama report which models can see images and call tools; text-only models decline image checks with a hint instead of a server error.
- More servers: Jan, vLLM, OpenRouter, Groq, Together AI presets; Google AI Overview as an alternative to AI Mode.
- Published fact-checks (Google Fact Check Tools index, free key) shown above the verdict and given to the AI; Wayback Machine first-archived dates for the page and the original source with an "Archive it now" link; outlet reputation pills from Wikipedia's perennial-sources list. All three can be switched off under Settings → Extra evidence.
- The strongest evidence for and against, what the content leaves out, and what would change the verdict, on every result.
- Address-bar keyword `wys`; a "What was sent, and to whom" block on every result.
- "New check" on every result; a "Checking…" pill in the top bar leads back to a check in progress; Escape goes back.
- Verify button for the Gemini key during first run; "Finish without a key" routes checks to Google AI Mode until a key is added.
- Unverified sources show their address with a copy button; "Open all N" confirms above five tabs.
- Screen-reader support: live progress and status announcements, real headings, labelled toggles and selects, keyboard-operable tabs; focus follows each step of a check.
- `MILESTONES.md`: the plan from the current state to store release.
- `docs/SWEEPS.md`: the audit ledger (Stage 1 code/bug/security sweeps, Stage 2 quality sweeps).
- MIT `LICENSE`.
- ESLint (typescript-eslint strict, react-hooks) and Prettier; `npm run lint`, `npm run format`.
- `snapshot.html`: saved pages open in their own tab inside a sandboxed frame.
- Shortcut labels follow the live key binding.

### Changed
- The panel loads Settings, History, Detail and first-run screens on first use, and the image-metadata reader only for image checks: about 150 KB less to parse before the first paint; streamed answers render at most 25 times a second.
- Escape stays inside a text field; notes are saved when you leave the detail view however you leave it.
- Page snapshots are captured by a script injected only at check time; the script that runs on every page shrank from 165 KB to 13 KB.
- Result layout answers the two questions in order: verdict first, likely original source second, then the assessment, claims and sources; "Compare in Google AI Mode" is a link, not the primary button.
- One vocabulary for the four ways to check (Gemini (your key), Google AI Mode (web), Claude (your key), Local or OpenAI-style model) across onboarding, settings, home and errors; settings copy rewritten in plain language.
- Verify/Test results appear under the button; error hints say what to do and open Settings at the failing provider.
- Dark mode: verdict banner and confidence rings use theme tokens; control borders meet the 3:1 contrast line; Google suggestion chips follow the theme.
- Narrower panels (320 px) keep every action reachable; onboarding fits without scrolling.
- Opening an old image check from History no longer contacts the image's host until you ask it to.
- History search is debounced and storage totals come from an index (no more loading every saved page to count bytes).
- JSON export is streamed, so very large histories export too.
- Default shortcut is `Alt+Shift+S` (Firefox owns `Ctrl+Shift+S`; `Cmd+Shift+S` is taken on macOS).
- "Check source of this post / page" menu items appear only when no selection or image is under the cursor.
- The floating chip and the shortcut open Google AI Mode directly when that is the chosen trigger or default, without opening the side panel.

### Fixed
- Manifest description fits the Chrome Web Store limit.
- Right-clicking a selection inside a frame checks that frame's selection, not an older one elsewhere.
- A failed save or export now says so instead of failing silently; a crashing view shows a recovery button instead of a blank panel.
- Selecting text inside an embedded frame (comment widgets, editors) is checked as a selection, not as the whole page.
- RSS, XML and SVG documents no longer break the extension's page script.
- The page-snapshot storage limit is now actually enforced (the eviction routine failed silently in real browsers).
- A check started before finishing first-run setup is shown, not hidden behind the welcome screen.
- Re-checking an inline image finds the page it was on; an empty model reply is reported as an error instead of an empty card.
- History pages through older checks instead of stopping at 300; links in exported saved pages open.
- Starting a new check while one was running no longer leaves the panel on "Cancelled".
- A check now runs in exactly one panel even when several panels (or the fallback window) are open.
- Streaming answers no longer lose text when a line break falls on a network chunk boundary.
- Very large inline images are checked via a screenshot instead of being dropped; partly scrolled images are cropped to what is on screen.
- Model answers with a missing source URL or an empty claim no longer fall back to the "prose only" banner.
- Post text from X, Reddit and similar keeps its line breaks instead of running together.
- Two quick settings edits can no longer overwrite each other; the storage-limit field no longer rewrites itself while typing.
- History groups and dates are correct across daylight-saving changes and across years.
- "Likely original source" links only when it is exactly that page.
- Local models on Firefox: the default MV3 content-security policy upgraded `http://localhost` calls to `https`, so Ollama and LM Studio never answered.
- The floating chip no longer appears while selecting text you are typing in a form field or editor.
- "Open all" sources opens every link, not just the first (popup blockers stopped the rest).
- Gemini price estimates were double the current list price for 3.8 Flash; `gemini-4-argon` added to the model menu.
- The keyboard shortcut lost the user gesture and opened a detached window instead of the side panel.
- One invalid stored setting no longer resets every other setting to its default.
- Pasted text is no longer attributed to the page that happened to be open.
- Progress row said "Searched Google" for every provider.

### Security
- Image metadata and every page-derived field (title, URL, author, time, links) are passed to the model as untrusted data; the untrusted delimiter can no longer be closed by content.
- A local model may only read pages that its own search returned, that the checked content linked, or the page the selection came from, and always at the address the search gave (no query-string payloads); redirects are never followed.
- Screenshots for snapshots and image checks are taken only while the checked page is still the active tab.
- Page snapshots are taken only of the page the check came from, never of whatever tab is active.
- The floating chip responds only to selections made by real input, and never inside form fields or editors.
- Plain-http endpoints off this machine show a warning before a key travels unencrypted.
- API keys are stored apart from the settings the content script reads on web pages.
- The local-model `fetch_page` tool only reaches public hosts, never the user's own endpoints, and caps response bodies.
- Saved pages are never rendered from a `blob:` URL with the extension's origin; `data:` links are stripped from snapshots.
- Gemini Search Suggestions render under their own CSP.

## [0.1.0] - 2026-10-18

Initial development builds: text, image, post and page checks; Gemini, Google AI Mode, Anthropic and OpenAI-compatible providers; local history with page snapshots; on-device image provenance.
