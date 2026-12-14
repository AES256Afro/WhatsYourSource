# WhatsYourSource: Privacy

**Short version:** nothing leaves your browser until you start a check or ask a question, and then only what you asked about goes to the AI provider *you* configured or, with no key, to the web AI you chose, opened in a new tab. The extension has no servers of its own and collects no telemetry.

## What is sent, and to whom

When you check something, the extension sends to your chosen provider:

- the highlighted text (plus the surrounding paragraph for context), **or** the image bytes (downscaled; an image you paste or choose in the panel is read on your device, its file name is not sent, and History keeps no copy of it unless it is under 2 KB), **or** the page URL and title, **or** a post's text with its links and image addresses;
- for a question about an account (Posts about a topic, Recent posts worth reading): the account's handle and site, the address of its page, the topic you typed, and the account's own posts that the side panel read from the site (up to 40, each cut at 1,200 characters, with the date, address and count line the page showed). Posts by others on that page are left out before anything is sent, and for recent posts so are replies and posts under 15 words;
- the address and title of the page it came from;
- if the first provider fails and you configured a second one, the same content goes to that one instead; "Second opinion" sends it to the provider you pick;
- an instruction prompt with the question you chose: one of the built-in ones (fact-check, find the flaws, spin and tactics, what's left out, who's behind it, find more sources, timeline, explain it, summarize, or one of the two questions about an account) or a question you saved or wrote yourself.
- when your browser's language is not English and Settings → Answer language is "Your browser's" (the default), the name of that language (for example "German"), so the answer comes back in it.

When you ask a question from the box on the home screen, only that question goes to the provider (there is no page or selection).

A follow-up question under a result sends your new question, the checked content and the earlier answers in that thread to the provider that answered the check, or, if that provider is no longer set up, to the first one that is.

Providers you can choose:

| Provider | Where data goes | Notes |
|---|---|---|
| Google AI (Gemini) | `generativelanguage.googleapis.com`, with your own API key | Google's free tier may use prompts to improve its products; a paid key does not. Grounded searches are run by Google. |
| On the web: Google AI Mode | A new tab on `google.com` with your text as the query | Nothing is captured by the extension; this is ordinary browsing. |
| On the web: claude.ai | A new tab on `claude.ai/new?q=…` with the question and up to 2,000 characters of your text in the link (4,000 or 6,000 if you choose so in Settings; long quotes are shortened to keep the link under 8,000 characters) | The link is sent to claude.ai when the tab loads, and your browser history (and any history sync) keeps it. The message itself is sent to Claude only when you press send there. |
| On the web: Gemini app | A new tab on `gemini.google.com`; the extension types the question and up to 2,000 characters of your text into the message box (4,000 or 6,000 if you choose so in Settings) (needs access to that site, asked once) | The text is handed over inside the browser with a one-time token, never in the link. Nothing is sent to Gemini until you press send there. If access to the site is off, a check from the panel or the popup copies the question to your clipboard instead, and one from the page opens Google AI Mode. |
| Anthropic (Claude) | `api.anthropic.com`, with your own key | Web searches are run by Anthropic. |
| OpenAI-compatible | The endpoint you typed (your own machine for Ollama/LM Studio, or e.g. `api.openai.com`) | A local model never sends anything off your device. If you add a search tool, your search queries go to that tool (SearXNG instance, Brave, Tavily). Pages the model asks to read are fetched by the extension only after you allow the page reader (access to all sites); without it the model works from the search results' snippets. |

Two optional lookups run beside the AI during a check and can be turned off in Settings → Extra evidence:

| Lookup | Where data goes | What is sent |
|---|---|---|
| Published fact-checks | `factchecktools.googleapis.com`, with your own Google Cloud key | A short query: the first sentence (up to ~24 words) of the checked text, the page title or the image's caption, and, with two-pass checking on, up to three of the claims found in it |
| Wayback Machine dates | `web.archive.org` | The address of the page the content came from, and of the original source the AI found: scheme, host and path only, never the query string or fragment (an address that needs its query to identify the page is not looked up). Mail, Google Docs and Drive, Dropbox, OneDrive, SharePoint, Outlook and iCloud addresses, and addresses whose path looks like a share id, invitation, reset or sign-in token, are never looked up. |

Outlet reputation ratings are shipped inside the extension (Wikipedia's perennial-sources list, CC BY-SA) and involve no network request.

Pictures of a result (Save as image, Make image to share) are drawn in your browser from the result itself. No model draws them, nothing is fetched or uploaded to make them, and the extension keeps no copy.

The extension never sends data to any other party on its own. Links you click in a result are ordinary browsing: the reverse-image buttons open Google Lens, TinEye, Bing or Yandex with the image's address, and "Archive it now" opens `web.archive.org` with the page's address.

## What is stored, and where

- **Settings and API keys:** the extension's own database (IndexedDB) on this device, which web pages and the script that runs in them cannot open. Never synced through your browser account. The script on pages gets a small copy of the chip settings only (whether the chip is on, the sites where it is off, whether a check opens the panel or the web, and the name of the default question), kept in `browser.storage.local`. Keys are only ever sent to the provider they belong to.
- **History:** IndexedDB on this device: each result card and, if enabled, a sanitized copy of the page's main content plus a screenshot of the visible area at the time of the check. The copy holds what the page showed you, signed-in content included, and is never sent anywhere. A check opened on the web is kept as what was checked, the question, where it opened and when; its answer stays on that site and the extension does not read it. Checks from private windows are not saved. Snapshots are capped (default 200 MB; oldest removed first). You can delete single checks or clear everything from the History screen. Nothing in history leaves your device unless you export it. An exported JSON file can be imported back from the History screen; the file is read on your device and nothing is uploaded.
- Saved pages are shown in a sandboxed frame with scripts blocked and images disabled by default; turning images on fetches them from their original hosts, which reveals your IP address to those hosts like normal browsing would.

## What the extension can see

- The content script runs on pages to show the *Check source* chip and read your selection when asked. It does not read or transmit pages on its own. It is declared for all sites so the chip can appear on any page, which is why the browser shows access to all sites at install.
- For a question about an account, the side panel opens the account's page (on X and Bluesky, the site's own search of that account) in a new tab beside yours, asks the content script for the posts shown there, moves that tab down a few times so more posts load, and closes it. To the site this is an ordinary visit from your browser, signed in or not, as if you had opened the page yourself; the extension makes no request of its own and needs no extra permission for it. The tab stays open when it showed no posts, so you can see why. Nothing is read until you press Search posts or Find posts.
- The extension itself downloads a page or an image file only from the page you started the check on, or from a site you allowed: per site (asked in a click, for an image on another site), or all sites ("Allow all sites" in the local-model settings, so a local model can read the pages its search finds). You can decline or remove it: an image is then read from a screenshot of the visible tab, and the local model works from search snippets only.
- `activeTab` lets the extension take a screenshot of the current tab for snapshots, and only after you used the extension's right-click menu, shortcut or toolbar button on that tab. A check started from the on-page chip is saved without a page copy unless you have granted access to that site.

## Firefox data-collection disclosure

The manifest declares `websiteContent` as required data collection, because checking a selection inherently sends that selection to the AI provider you chose. No other category applies: no technical/interaction data, no browsing activity, no personal information is collected.

## Contact

Questions and reports: https://github.com/AES256Afro/WhatsYourSource/issues
