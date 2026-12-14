# Chrome Web Store developer dashboard: every field, ready to paste (1.6.2)

Dashboard: https://chrome.google.com/webstore/devconsole → your item → **Package** → *Upload new package* for an update (**New item** the first time). Files come from the [v1.6.2 release](https://github.com/AES256Afro/WhatsYourSource/releases/tag/v1.6.2) and the `store/` folder of this repo. Work through the tabs in the order below; the dashboard will not let you submit until every tab shows a tick.

---

## 1. Package

| Field | Entry |
|---|---|
| Upload | `whatsyoursource-1.6.2-chrome.zip` (from the GitHub release, or `npm run zip`) |

The dashboard reads the name, version (1.6.2), description and icon from the manifest inside the zip.

---

## 2. Store listing

### Product details

| Field | Entry |
|---|---|
| **Title** | *(from the manifest)* WhatsYourSource |
| **Summary** | *(from the manifest, 131 characters)* Fact-check, explain or build a timeline for highlighted text, images and posts, with sources. Your AI key, a local model or no key. |
| **Description** | *(paste the block below; 16,000-character limit, plain text with line breaks)* |
| **Category** | Productivity → **Tools** |
| **Language** | English |

**Description: paste exactly this:**

```
WhatsYourSource checks what you read online against sources. You pick the question, and the AI you chose searches the web and answers it with the links it read.

HOW IT WORKS
1. Highlight a sentence, a quote or a statistic. A small "Check source" chip appears (or press Alt+Shift+S, or right-click).
2. The side panel opens and the AI you chose searches the web, reads the sources and writes a short answer.
3. You get a verdict with its confidence, the likely original source (who said it first, where, when), each claim marked supported / disputed / misleading / unverified, and the actual links that were read. Only links the search returned are clickable; anything the model merely "remembers" is labelled as unverified.

CHOOSE WHAT TO ASK
• Fact-check: is it accurate, what context is it missing, where is the original source.
• Find the flaws: what is wrong or badly argued, and what holds up.
• Spin and tactics: inflammatory, dismissive or propaganda wording, each quoted and named, and who gains from it.
• What's left out: the facts, figures and voices it leaves out that would change the picture.
• Who's behind it: who wrote or posted it, who owns or funds them, and their record with fact-checkers.
• Find more sources: other reporting, the original or primary source, and what confirms or contradicts it.
• Timeline: the key events in date order, each with its source.
• Explain it: what they are talking about, in plain terms, with the background needed to follow it.
• Summarize: the main points, who is saying it and what they want the reader to take away.
• Your own questions: save up to eight in Settings; each one is also on the right-click menu.
• Ask the model directly: type a question in the side panel with nothing selected; the answer comes with sources.
Pick one from the list in the side panel for the checks you start there, or set a default for highlighting, the shortcut and the address bar. The ▾ on the highlight chip opens that list before anything is sent, and the right-click menu names the question on each item. On any result, "Ask instead" puts a different question to the same content.

CHECK MORE THAN TEXT
• Images: right-click → Fact-check this image. Metadata (EXIF, Content Credentials, AI-generator hints) is read on your device first, then the image is checked for its earliest appearance. Reverse image search on Google Lens, TinEye, Bing and Yandex. Images you have checked before are recognised.
• Posts: right-click anywhere in a social post → Fact-check this post. The post's text, links and images are checked together. On a reply's own page, checking the page checks that reply, with the post it answers as context.
• Links and pages: right-click a link → Fact-check linked page; check the page you are on; or paste any text or link into the panel.
• Accounts: on an account's page (X, Bluesky, Reddit, or any site with /@name addresses), ask what it has posted about a topic you type, or which of its recent posts are worth reading. The panel opens the account's page, or the site's search of it, in a tab, reads the posts shown there and closes the tab. These two questions list posts and rate nothing; any post in the list can then be fact-checked on its own.

EVIDENCE THAT DOES NOT DEPEND ON THE AI
• Published fact-checks from PolitiFact, Snopes, AFP, Full Fact and hundreds more (free Google Fact Check Tools key).
• Wayback Machine dates for the page and the original source.
• Outlet reputation from Wikipedia's perennial-sources list, shipped inside the extension.
• The strongest evidence for and against, what the content leaves out, and what would change the verdict.

YOU CHOOSE THE AI
• Google AI (Gemini) with your own free key: Google Search grounding; answers and sources appear in the panel. Default.
• On the web, no key: your selection opens in Google AI Mode, or with the question filled in on claude.ai or in the Gemini app, where you press send.
• Your own model: Claude, GPT or any OpenAI-compatible API key.
• A local model on your device: Ollama or LM Studio, paired with a search tool (SearXNG, Brave, Tavily) so it can find sources.
You can set a default and a fallback, ask a second provider for a second opinion, and switch any time.

YOUR HISTORY, ON YOUR DEVICE
Checks run with your key or a local model are saved on this device. A check opened on the web is kept as what you checked and the question, so you can open it again; its answer stays on that site. Checks from private windows are not saved. Checks started from the right-click menu or the keyboard shortcut also keep a copy of the page as it was when you checked it, with your highlight marked. Search your history, add notes, re-check when sources change.

KEEP A LOG
• Export your history as a spreadsheet (CSV): one row per check, with the title, topic, question, verdict, answer, timeline, sources and your note. It opens in Excel, Google Sheets and Numbers.
• "Copy as spreadsheet row" on any result adds one check to a sheet you already keep.
• Export a single check as a self-contained HTML file.
• Export your whole history as a JSON file and import it back, in this browser or another; checks already there are skipped.
• Save any result as an image (PNG) to share: what was checked, the question, the verdict, the claims with their ratings, the original source, the source sites and the date. It is drawn in your browser from the result; nothing is uploaded.
• Make an image sized for posting: a note for a reply, a correction, a timeline or a side-by-side, in light or dark, with wording you can edit. The note always says a reader shared it, so it cannot pass for a label from the site. "Reply text" copies a short line with the source links, since links in a picture cannot be clicked.
The file is made in your browser and goes where you put it.

PRIVACY
• Nothing is sent anywhere until you start a check. Then only the selection (or image, or page URL, or the posts read for a question about an account) and your question go to the provider you configured, with your own key. Every result shows exactly what was sent, and to whom.
• No accounts, no servers of our own, no analytics, no telemetry.
• API keys are stored locally, never synced, and never read by the script that runs on web pages.
• The chip can be turned off globally or per site.

Open source (MIT): https://github.com/AES256Afro/WhatsYourSource
```

### Graphic assets

| Field | Entry |
|---|---|
| **Store icon** (128×128) | *(taken from the manifest)* `public/icon/128.png` if the dashboard asks for it separately |
| **Screenshots** (1280×800, up to five) | Delete the ones in the listing and upload these five, in this order: `store/01-fact-check.png`, `store/02-image-to-share.png`, `store/03-account-posts.png`, `store/04-timeline-and-questions.png`, `store/05-image-check-and-settings.png`. |
| **Small promo tile** (440×280) | `store/promo-440x280.png` |
| **Marquee promo tile** (1400×560, optional) | `store/promo-1400x560.png` |
| **Global promo video** | leave empty |

### Additional fields

| Field | Entry |
|---|---|
| **Official URL** | leave empty (needs a verified domain; GitHub pages cannot be verified) |
| **Homepage URL** | https://github.com/AES256Afro/WhatsYourSource |
| **Support URL** | https://github.com/AES256Afro/WhatsYourSource/issues |
| **Mature content** | No |
| **Google Analytics ID** | leave empty |

---

## 3. Privacy practices

### Single purpose

```
WhatsYourSource has one purpose: to check content the user explicitly selects (highlighted text, an image, a social post, a link, the current page, or the posts of the account whose page is open) against sources: it sends the selection and the question the user chose (fact-check, find the flaws, spin and tactics, what's left out, who's behind it, explain, timeline, or their own) to the AI provider the user configured with the user's own key, and shows the answer, a verdict, the likely original source and the sources that were read; with no key, it opens the question instead in the web AI the user picked (Google AI Mode or AI Overview, claude.ai or Gemini) in a new tab. It does not read pages on its own, does not modify pages beyond its own selection chip, and collects no data for the developer.
```

### Permission justifications

Paste one per box; the dashboard lists exactly the permissions in the manifest.

| Permission | Justification |
|---|---|
| **activeTab** | Reads the current selection and takes a visible-area screenshot of the tab the user acted on, only after the user's own gesture (context menu, keyboard shortcut, toolbar button). The screenshot is used when an image cannot be downloaded (the user has not allowed its site, or the host blocks the download) and for the local page copy saved to the user's history. |
| **contextMenus** | Adds the right-click items "Fact-check", "Find flaws and inaccuracies in", "Spin and tactics in", "What's left out of", "Who's behind", "Find more sources for", "Timeline behind", "Explain", "Summarize" and the user's saved questions for the selection, the image, the post, the page or the linked page (plus your own question when you have written one), and "Open selection in …" naming the web page the user picked (Google AI Mode, claude.ai or Gemini). |
| **scripting** | Injects a one-off script into the tab a check was started from, at the moment of the check, to produce the sanitised copy of the page that is saved locally with the result, and to read the selection on pages that were open before the extension was installed. Never runs without a user-initiated check on that tab. If the user picks the Gemini app for no-key checks and grants gemini.google.com, it also registers a small script on gemini.google.com/app that types the user's question into Gemini's message box when the extension opened that tab for a check; it never sends the message. |
| **sidePanel** | The results, settings and history live in the side panel. |
| **storage** | storage.local: a small copy of the chip settings for the script on pages (the settings and the user's API keys themselves are in the extension's IndexedDB on this device, never synced). storage.session: the hand-off of a pending check between the background worker and the side panel, and the one-time question waiting for a Gemini tab (two minutes at most, spent on first use). |
| **unlimitedStorage** | The local history keeps a copy of each checked page in IndexedDB; a few hundred checks with page copies exceed the default quota. The user sets the cap and can clear it. |
| **Host permissions** (generativelanguage.googleapis.com, api.anthropic.com, api.openai.com, api.search.brave.com, api.tavily.com, factchecktools.googleapis.com, web.archive.org, localhost, 127.0.0.1) | Direct calls, with the user's own key, to the AI or search provider the user picked (Google Gemini, Anthropic, OpenAI, Brave Search, Tavily); the Google Fact Check Tools index for published fact-checks of the claim; the Wayback Machine for the first-archived date of the page and the original source; localhost / 127.0.0.1 for a local model server (Ollama, LM Studio). Each is contacted only during a check the user started, and only when that provider or lookup is configured. |
| **<all_urls>** (optional host permission) and the content script on all sites | The content script is declared for all sites so the "Check source" chip can appear on any page; this is why the browser shows site access at install. It shows the chip when text is selected, answers "what is selected?" when the panel asks, extracts the post under the cursor, and, when the user asks the side panel about an account, lists the posts shown in the tab the panel opened on that account's page (and scrolls that tab so more load); it does not read or send page content on its own, modifies nothing on the page, and can be turned off globally or per site. The extension itself downloads a page or image file only from the page the user started the check on, or from a site the user allowed; the code checks the grant before each download. The optional permission is requested inside a click, with an explanation, for four cases: per site, gemini.google.com, when the user picks the Gemini app for no-key checks, so the question can be typed into it; per site, downloading an image the user right-clicked that is on another site than the page; all sites, letting a local model read the pages its own search returned; per site, a custom API endpoint or self-hosted search server the user typed. Without the grant the extension uses a screenshot of the image or search snippets. |

### Remote code

| Field | Entry |
|---|---|
| **Are you using remote code?** | No, I am not using remote code |
| Justification (if a box appears) | All code ships inside the package; no scripts are loaded from the network, no eval. Google Search suggestion chips returned by the Gemini API are rendered as static HTML inside a sandboxed frame with scripts stripped and a CSP that blocks them. |

### Data usage

**What user data do you plan to collect?** Owner's decision (2026-11-07): leave every box unticked.

The developer receives no data: there are no servers, no analytics, and the history stays on the device. Nothing is collected *by the developer*, which is what a visitor reads these boxes as, and the owner does not want the listing to suggest otherwise.

Known risk, so it is not a surprise later: Chrome's user-data policy counts "transmitting" as handling and asks for disclosure "even when data is processed or stored locally". When a user chooses a hosted provider, the selected text goes to Google, Anthropic or OpenAI with the user's own key; a reviewer may read that as "Website content" and "Authentication information" and ask for the boxes to be ticked. If that happens, tick those two, resubmit, and the store page will show them beside "not sold, not used for unrelated purposes" with no change to the extension. The privacy policy already describes the transfers, so the listing stays truthful either way.

| Data type | Tick |
|---|---|
| Personally identifiable information | ☐ |
| Health information | ☐ |
| Financial and payment information | ☐ |
| Authentication information | ☐ |
| Personal communications | ☐ |
| Location | ☐ |
| Web history | ☐ |
| User activity | ☐ |
| Website content | ☐ |

**Certifications:** tick all three:

- ✅ I do not sell or transfer user data to third parties, outside of the approved use cases
- ✅ I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- ✅ I do not use or transfer user data to determine creditworthiness or for lending purposes

| Field | Entry |
|---|---|
| **Privacy policy URL** | https://github.com/AES256Afro/WhatsYourSource/blob/main/docs/PRIVACY.md |

---

## 4. Distribution

| Field | Entry |
|---|---|
| **Payments** | Free of charge |
| **Visibility** | Public (or **Unlisted** for a one-to-two-week beta, then switch to Public; the listing URL works either way) |
| **Distribution regions** | All regions |

---

## 5. Account (one-time, under the gear icon → Account)

| Field | Entry |
|---|---|
| Developer display name | AES256Afro (or your name; this shows on the listing) |
| Contact email | your email; verify it when the dashboard sends the link |
| Trader / non-trader | Non-trader (free, no monetisation) unless you sell software commercially |
| Registration fee | one-time $5, paid once per developer account |

---

## 6. If the dashboard shows a "Notes for reviewer" or test-instructions field

```
The developer collects nothing: no servers, no analytics; settings, keys and history stay on the device. When the user picks a hosted AI provider, the text they selected is sent to that provider with the user's own key, as the privacy policy describes. No account is needed. To test a full check: Settings → Gemini (your key) → paste any free Google AI Studio key (https://aistudio.google.com/apikey), press Verify, then highlight text on any article and press the "Check source" chip or Alt+Shift+S. Without a key, choose "On the web (no key)" on the first-run screen: a check then opens Google AI Mode in a new tab (claude.ai or the Gemini app can be picked in Settings). The optional <all_urls> permission is only requested, inside a click: per site for an image on another site than the page or for gemini.google.com, or all sites for a local model's page reader; without it the extension uses a screenshot, search snippets, or the clipboard for Gemini. Nothing is sent before the user starts a check; every result shows "What was sent, and to whom".
```

---

## After submitting

- Review usually takes one to three days; the `<all_urls>` optional permission and the content script on all sites are the likely questions, and the justifications above answer them.
- Once approved, add the listing URL to the README **Install** section and to `docs/STORE_LISTING.md`.
- Updates: bump `version` in `package.json`, `npm run zip`, upload the new zip under **Package**; the listing fields are kept.
