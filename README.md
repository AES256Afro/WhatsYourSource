# WhatsYourSource

Browser extension (Chrome + Firefox, Manifest V3) that checks highlighted text, images and posts against sources, with the AI of your choice. You pick the question: **fact-check** it, **explain** it, build a **timeline**, **find the flaws**, or ask **your own**.

- **Google AI (Gemini) with your own free key**: Google Search grounding, answers and sources inside the side panel. Default.
- **On the web, no key**: hands your selection to Google AI Mode, claude.ai or the Gemini app in a new tab. On claude.ai and Gemini the question is filled in and you press send, so it runs on your own Claude or Google plan.
- **Your own API key**: Anthropic (Claude), OpenAI (GPT) or any OpenAI-compatible service.
- **A local model on your device**: Ollama / LM Studio (e.g. Qwen), paired with a search tool so it can find sources.

Beside the AI, every check can also show **published fact-checks** (PolitiFact, Snopes, AFP, Full Fact and others via Google's Fact Check Tools index, free key), **Wayback Machine dates** for the page and the original source, and **outlet reputation** from Wikipedia's perennial-sources list (shipped offline). Type `wys <text or link>` in the address bar to check without leaving the keyboard.

Every in-panel check is kept in a local history (with a saved copy of the page when it was started from the right-click menu or the shortcut). A check opened on the web is kept as what you checked, the question and where it opened, with Open again; its answer stays on that site. Checks from private windows are not saved. The history exports as a spreadsheet (CSV) or as a JSON file that History can import back, here or in another browser, any result can be copied as one spreadsheet row, and any result can be saved or copied as a PNG image to share, drawn in the browser from the result itself. **Make image to share** on a result draws it at a size made for posting: a note to paste into a reply, a correction, a timeline or a side-by-side, in light or dark, with wording you can edit. The note is the extension's own design and always says a reader shared it. Nothing leaves the browser until you start a check or ask a question.

**What you can check:** highlighted text (floating chip, right-click, or `Alt+Shift+S`; the chip's ▾ opens the panel to pick the question or type your own first), an image (right-click → *Fact-check this image*, or paste or choose one on the panel's home screen; EXIF, Content Credentials and a perceptual hash are read on your device first), a social post (right-click anywhere in it → *Fact-check this post*), or the whole page. On a single post's own page (X, Bluesky, Threads, Mastodon), checking the page checks that post, with the posts it answers sent as context. The right-click menu offers every question for whatever is under the cursor (fact-check, find flaws and inaccuracies, spin and tactics, what's left out, who's behind it, find more sources, timeline, explain, summarize, or one of up to eight questions you save in Settings), and every result has a box at the bottom for follow-up questions to the same model. You can also ask the model a question directly from the side panel's home screen, with nothing selected. Source links are shown without tracking parameters.

**Questions about an account:** on an account's page or one of its posts (X, Bluesky, Reddit, Mastodon and other sites that put accounts at `/@name`), the panel offers two more questions. They search the account's own posts and rate nothing: **Posts about a topic** you type, with how its view has changed over time, and **Recent posts worth reading**, which leaves out replies, reposts and one-liners. The panel opens the account's page (on X and Bluesky, the site's own search of that account) in a tab beside yours, reads the posts shown there, closes the tab and sends those posts to your provider. A site shows that tab what it would show you, so sign in to the site first if it hides posts from visitors. Each post in the answer can be opened or fact-checked on its own.

## Screenshots

Plain captures of the side panel, three per image.

![The home screen with the question picker, a fact-check result, its claims and sources](store/01-fact-check.png)

![Image to share: the note for replies, the correction and the timeline layouts](store/02-image-to-share.png)

![A question about an account: the topic typed on its page, the posts found, how its view changed over time](store/03-account-posts.png)

![A timeline answer, a question asked directly with its answer, the history list](store/04-timeline-and-questions.png)

![An image check, what was read from the file on your device, the ways to check in Settings](store/05-image-check-and-settings.png)

## Install

Until the store listings are live, install from the [latest GitHub release](https://github.com/AES256Afro/WhatsYourSource/releases/latest):

- **Chrome, Edge, Brave:** download `whatsyoursource-<version>-chrome.zip`, unzip it, open `chrome://extensions` (or `edge://extensions`), turn on **Developer mode**, press **Load unpacked** and pick the unzipped folder. Updates: download the new zip and load it over the old folder, or press the reload icon on the card.
- **Firefox:** download `whatsyoursource-<version>-firefox.zip`, open `about:debugging#/runtime/this-firefox`, press **Load Temporary Add-on…** and pick the zip. A temporary add-on is removed when Firefox restarts; the Firefox Add-ons build, once reviewed, installs permanently.

Then open the side panel from the toolbar icon, pick how to check sources (a free Gemini key, a web page with no key (Google AI Mode, claude.ai or Gemini), Claude, or a local model), highlight some text and press **Check source**.

## Privacy

Nothing leaves your browser until you start a check (or press Verify on a key in Settings), and then only what you asked about goes to the one provider you configured, with your own key. No accounts, no servers of our own, no analytics. The full policy, including exactly what each provider and lookup receives, is at:

**https://github.com/AES256Afro/WhatsYourSource/blob/main/docs/PRIVACY.md**

(This is the privacy policy URL given to the Chrome Web Store, Firefox Add-ons and Edge Add-ons listings.) Permission-by-permission reasons are in [docs/PERMISSIONS.md](docs/PERMISSIONS.md).

## Development

```bash
npm install
npm run dev            # Chrome, with hot reload
npm run dev:firefox    # Firefox
npm run build:all      # dist/chrome-mv3 and dist/firefox-mv3
npm test               # unit tests (vitest)
npm run test:e2e       # loads dist/chrome-mv3 into Chromium/Edge with Playwright and runs a mocked check end to end
npm run preview        # side panel + popup in a plain browser tab against a fake browser API
                       # (?scenario=fresh|home|popup|local|image|account), handy for UI work without reloading the extension
npm run lint           # ESLint (type-aware) · npm run format: Prettier
npm run screenshots    # replaces store/*.png with plain captures of the panel (needs `npm run preview` running;
                       # store/ is left as it was if the run fails)
npm run notices        # regenerates public/THIRD_PARTY_NOTICES.txt after a dependency change
```

### Releasing

```bash
npm run build:all && npm run zip && npm run zip:firefox
```

writes `dist/whatsyoursource-<version>-chrome.zip` (Chrome Web Store and Edge Add-ons), `-firefox.zip` (AMO) and `-sources.zip` (AMO source submission; build with Node 22.12+, 24 or 26+ (`"engines"` in `package.json`), `npm ci`, `npm run build:firefox`). `npm run lint:firefox` runs the AMO linter; the warnings it reports are explained in `docs/STORE_LISTING.md`. Screenshots and promo tiles come from `npm run screenshots` with `npm run preview` running. The version comes from `package.json`.

See [MILESTONES.md](MILESTONES.md) for the plan to release, [docs/SWEEPS.md](docs/SWEEPS.md) for the audit ledger and [docs/STORE_LISTING.md](docs/STORE_LISTING.md) for the store copy.

On Firefox, the floating chip opens the panel in a small window (Firefox only lets the sidebar open from the context menu, the toolbar button or the shortcut); the other triggers open the real sidebar.

Load the unpacked build from `dist/chrome-mv3` (chrome://extensions → Developer mode → Load unpacked) or run `npm run dev:firefox`, which launches Firefox with the extension temporarily installed.

### Layout

```
src/entrypoints/   background (router), content (selection chip + page capture), sidepanel, popup, options
src/lib/providers/ one file per AI provider; the pipeline is provider-agnostic
src/lib/pipeline/  prompt, result schema, source merging, the streaming check runner
src/lib/history/   IndexedDB store for past checks and page snapshots; the pictures of a result
src/lib/account/   which pages are an account's, and reading its posts from the site
src/ui/            React side panel / popup / options
tests/unit/        vitest
```

### Local model + private search

A local model can't search by itself. The quickest private search backend is SearXNG in Docker: `docker/searxng/` has a ready `compose.yml` and a `settings.yml` with the JSON API enabled: set a `secret_key`, run `docker compose up -d` in that folder, then pick **SearXNG** with URL `http://localhost:8888` in the add-on's Local model card.

### Settings and keys

Keys live in the extension's own database (IndexedDB) on your device, which web pages cannot open. They are never synced and are only ever sent to the provider you picked. The Gemini free tier may use prompts to improve Google's products; a paid key does not.

## License

MIT (see [LICENSE](LICENSE)), except `src/data/reliable-sources.json`: the outlet ratings are adapted from Wikipedia's [Reliable sources/Perennial sources](https://en.wikipedia.org/wiki/Wikipedia:Reliable_sources/Perennial_sources) list and are licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), not MIT. The licences of the bundled third-party packages are in `public/THIRD_PARTY_NOTICES.txt`, which ships in every build.
