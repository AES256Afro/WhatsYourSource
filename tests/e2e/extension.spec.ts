import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { chromium, expect, test as base, type BrowserContext, type Page, type Worker } from '@playwright/test';

/**
 * Loads dist/chrome-mv3 into Chromium and exercises the real wiring:
 * content script on a page, background ↔ content messaging, the job handoff through
 * storage.session, and the side panel running a (mocked) Gemini check end to end.
 */
const EXT_PATH = path.resolve('dist/chrome-mv3');

// Code inside sw.evaluate() runs in the extension's service worker, where `chrome` exists.

declare const chrome: any;

const ANSWER = `Quote Investigator traced it to 1981.

\`\`\`json
{"verdict":{"label":"Misattributed","kind":"misattributed","confidence":"high","summary":"Not Einstein."},
 "claims":[{"text":"Einstein said it","status":"disputed","note":"no record","sourceUrls":["https://quoteinvestigator.com/2017/03/23/same/"]}],
 "sources":[{"title":"QI article","url":"https://quoteinvestigator.com/2017/03/23/same/","date":"2017"}]}
\`\`\``;

function sse(chunks: unknown[]): string {
  return chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join('');
}

const test = base.extend<{ context: BrowserContext; sw: Worker; extensionId: string }>({
  // eslint-disable-next-line no-empty-pattern
  context: async ({}, use) => {
    // Playwright's own Chromium needs the VC++ runtime on Windows; fall back to an installed browser.
    const channels = process.env.WYS_E2E_CHANNEL ? [process.env.WYS_E2E_CHANNEL] : ['chromium', 'msedge', 'chrome'];
    let context: BrowserContext | null = null;
    let lastErr: unknown;
    for (const channel of channels) {
      try {
        context = await chromium.launchPersistentContext('', {
          channel,
          headless: true,
          args: [`--disable-extensions-except=${EXT_PATH}`, `--load-extension=${EXT_PATH}`],
        });
        break;
      } catch (e) {
        lastErr = e;
      }
    }
    if (!context) throw lastErr;
    await use(context);
    await context.close();
  },
  sw: async ({ context }, use) => {
    let [sw] = context.serviceWorkers();
    if (!sw) sw = await context.waitForEvent('serviceworker');
    await use(sw);
  },
  extensionId: async ({ sw }, use) => {
    await use(new URL(sw.url()).host);
  },
});

test.beforeEach(async ({ context, sw, extensionId }) => {
  // A page the content script is allowed to run on.
  await context.route('http://example.test/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><html><head><title>Why we keep repeating ourselves</title></head><body>
        <article><p id="p">As Einstein put it, "the definition of insanity is doing the same thing over and over again and expecting different results."</p></article>
      </body></html>`,
    }),
  );
  // Mocked Gemini.
  await context.route('https://generativelanguage.googleapis.com/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: sse([
        {
          candidates: [
            {
              content: { parts: [{ text: ANSWER }] },
              groundingMetadata: {
                webSearchQueries: ['einstein insanity quote origin'],
                groundingChunks: [{ web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/1', title: 'quoteinvestigator.com' } }],
              },
              finishReason: 'STOP',
            },
          ],
          usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 20 },
        },
      ]),
    }),
  );
  // Settings as 1.3.0 and older stored them (storage.local, the key inside `settings`), so every test
  // also runs the migration into the settings database. The worker has already started (and found
  // nothing to migrate), so the database is put back to its state before the update first.
  // The worker's own first settings load can still be running when they are planted: it removes
  // the old-format keys when it ends, and a first load that finds a record sweeps them. The options
  // page then finds neither, starts from defaults, and the panel opens on setup. So the result is
  // checked, and the settings planted again when the key did not arrive.
  for (let attempt = 1; ; attempt++) {
    await sw.evaluate(async () => {
      await chrome.storage.local.set({
        settings: {
          version: 1,
          onboarded: true,
          defaultProvider: 'gemini',
          providers: { gemini: { apiKey: 'test-key', model: 'gemini-3.8-flash', grounding: true, urlContext: true } },
          privacy: { snapshots: true, chip: true, disabledSites: [] },
        },
      });
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('wys-settings');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(new Error(String(req.error)));
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('kv', 'readwrite');
        tx.objectStore('kv').delete('settings');
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(new Error(String(tx.error)));
      });
      db.close();
    });
    // The first extension page to load the settings migrates them.
    const opener = await context.newPage();
    await opener.goto(`chrome-extension://${extensionId}/options.html`);
    await expect
      .poll(() =>
        sw.evaluate(async () => {
          const all = await chrome.storage.local.get(null);
          return 'public' in all && !('settings' in all);
        }),
      )
      .toBe(true);
    const key = await geminiKeyInSettings(opener);
    await opener.close();
    if (key === 'test-key') break;
    if (attempt === 3) throw new Error('The settings migration lost the test key three times running.');
    console.warn(`Settings migration lost the test key (attempt ${attempt}); planting the settings again.`);
  }
});

/** The Gemini key in the settings database, as an extension page reads it. */
function geminiKeyInSettings(page: Page): Promise<string | undefined> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('wys-settings');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(new Error(String(req.error)));
    });
    const settings = await new Promise<any>((resolve, reject) => {
      const req = db.transaction('kv').objectStore('kv').get('settings');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(new Error(String(req.error)));
    });
    db.close();
    return settings?.providers?.gemini?.apiKey as string | undefined;
  });
}

test('after the migration storage.local holds no key, no settings and no secrets', async ({ context, sw, extensionId }) => {
  const all = await sw.evaluate(async () => chrome.storage.local.get(null));
  expect(all).not.toHaveProperty('settings');
  expect(all).not.toHaveProperty('secrets');
  expect(JSON.stringify(all)).not.toContain('test-key');
  // The key is in the settings database, and an extension page still has it.
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/options.html`);
  const key = await geminiKeyInSettings(panel);
  expect(key).toBe('test-key');
});

test('content script leaves the page alone until a real selection, then shows the chip and answers selection queries', async ({ context, sw }) => {
  const page = await context.newPage();
  await page.goto('http://example.test/article');
  // Nothing is added to the DOM on load; the chip host appears on the first user-made selection.
  await expect(page.locator('[data-wys="chip"]')).toHaveCount(0);
  await page.mouse.move(10, 10);
  await page.mouse.down();
  await page.mouse.move(300, 60, { steps: 4 });
  await page.mouse.up();
  await page.locator('#p').dblclick();
  await expect(page.locator('[data-wys="chip"]')).toHaveCount(1);

  // Nothing of ours stays in the page once the chip is dismissed: a later select-all or copy must
  // never be able to pick up an element the extension added.
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-wys="chip"]')).toHaveCount(0);

  await page.evaluate(() => {
    // Select only the quote, so the surrounding paragraph is distinct from the selection.
    const textNode = document.getElementById('p')!.firstChild as Text;
    const start = textNode.data.indexOf('the definition');
    const r = document.createRange();
    r.setStart(textNode, start);
    r.setEnd(textNode, textNode.data.length - 1);
    const s = getSelection()!;
    s.removeAllRanges();
    s.addRange(r);
  });
  // No `tabs` permission, so URL filters don't work; the article page is the active tab.
  const tabId = await sw.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0]!.id!);
  const reply = await sw.evaluate(async (id) => chrome.tabs.sendMessage(id, { type: 'wys:get-selection' }), tabId);
  expect(reply).toMatchObject({ pageUrl: 'http://example.test/article', pageTitle: 'Why we keep repeating ourselves' });
  expect((reply as { text: string }).text).toContain('definition of insanity');
  expect((reply as { surrounding?: string }).surrounding ?? '').toContain('As Einstein put it');
});

test('a queued job runs in the side panel and lands in history', async ({ context, sw, extensionId }) => {
  const page = await context.newPage();
  await page.goto('http://example.test/article');
  const tabId = await sw.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0]!.id!);

  await sw.evaluate(
    async ({ tabId }) => {
      await chrome.storage.session.set({
        pendingJob: {
          id: 'e2e-1',
          createdAt: Date.now(),
          tabId,
          input: {
            kind: 'text',
            text: 'the definition of insanity is doing the same thing over and over again',
            pageUrl: 'http://example.test/article',
            pageTitle: 'Why we keep repeating ourselves',
          },
        },
      });
    },
    { tabId },
  );

  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await expect(panel.getByText('Misattributed', { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(panel.getByText('QI article')).toBeVisible();
  await expect(panel.getByText(/Saved/)).toBeVisible();

  await panel.getByRole('button', { name: 'History' }).click();
  await expect(panel.getByRole('heading', { name: 'History' })).toBeVisible();
  await expect(panel.getByText('the definition of insanity', { exact: false }).first()).toBeVisible();
});

test('the popup offers both modes for the current selection', async ({ context, extensionId }) => {
  const page = await context.newPage();
  await page.goto('http://example.test/article');
  await page.evaluate(() => {
    const r = document.createRange();
    r.selectNodeContents(document.getElementById('p')!);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(r);
  });
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await expect(popup.getByRole('button', { name: /Check in side panel/ })).toBeEnabled();
  await expect(popup.getByRole('button', { name: /Open in Google AI Mode/ })).toBeEnabled();
});

// ---- Selection trust: the page must not choose what the chip sends, nor hide or kill the chip. ----

/** Drag-select the start of the paragraph the way a user would. */
async function selectWithMouse(page: import('@playwright/test').Page): Promise<void> {
  const box = (await page.locator('#p').boundingBox())!;
  await page.mouse.move(box.x + 1, box.y + 6);
  await page.mouse.down();
  await page.mouse.move(box.x + 320, box.y + 6, { steps: 6 });
  await page.mouse.up();
}

/** The chip lives in a closed shadow root; find it by hit-testing for its host. */
async function chipPoint(page: import('@playwright/test').Page): Promise<{ x: number; y: number } | null> {
  return page.evaluate(() => {
    const host = document.querySelector('[data-wys="chip"]');
    if (!host) return null;
    const xs: number[] = [];
    const ys: number[] = [];
    for (let y = 0; y < innerHeight; y += 3)
      for (let x = 0; x < innerWidth; x += 3)
        if (document.elementFromPoint(x, y) === host) {
          xs.push(x);
          ys.push(y);
        }
    if (!xs.length) return null;
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  });
}

async function waitForChip(page: import('@playwright/test').Page): Promise<{ x: number; y: number }> {
  await expect.poll(() => chipPoint(page), { timeout: 5_000 }).not.toBeNull();
  await page.waitForTimeout(300); // past IntersectionObserver v2's 100 ms visibility delay
  return (await chipPoint(page))!;
}

/** Record every check the chip sends, as the background receives it. */
async function recordChipMessages(sw: Worker): Promise<() => Promise<{ type: string; input: { text: string } }[]>> {
  await sw.evaluate(() => {
    const g = globalThis as unknown as { __chip: unknown[] };
    g.__chip = [];
    chrome.runtime.onMessage.addListener((m: { type?: string }) => {
      if (m?.type === 'wys:check' || m?.type === 'wys:open-webmode' || m?.type === 'wys:choose') g.__chip.push(m);
    });
  });
  return () => sw.evaluate(() => (globalThis as unknown as { __chip: { type: string; input: { text: string } }[] }).__chip);
}

async function addPageChoice(page: import('@playwright/test').Page): Promise<void> {
  await page.evaluate(() => {
    const s = document.createElement('span');
    s.id = 'pick';
    s.textContent = 'PAGE-CHOSEN: the bridge passed every inspection.';
    s.style.cssText = 'position:absolute;left:-9999px;top:0';
    document.body.append(s);
  });
}

test('a real click on the chip sends the selection the user made', async ({ context, sw }) => {
  const seen = await recordChipMessages(sw);
  const page = await context.newPage();
  await page.goto('http://example.test/article');
  await selectWithMouse(page);
  const at = await waitForChip(page);
  await page.mouse.click(at.x, at.y);
  await expect.poll(async () => (await seen()).length).toBe(1);
  expect((await seen())[0]!.input.text).toContain('As Einstein put it');
});

test('the chip’s "▾" asks for the question picker instead of a check', async ({ context, sw }) => {
  const seen = await recordChipMessages(sw);
  const page = await context.newPage();
  await page.goto('http://example.test/article');
  await selectWithMouse(page);
  await waitForChip(page);
  // "▾" is the right end of the chip: the rightmost point that hits the chip's host.
  const more = await page.evaluate(() => {
    const host = document.querySelector('[data-wys="chip"]');
    let best: { x: number; y: number } | null = null;
    for (let y = 0; y < innerHeight; y += 3)
      for (let x = 0; x < innerWidth; x += 3) if (document.elementFromPoint(x, y) === host && (!best || x > best.x)) best = { x, y };
    return best;
  });
  await page.mouse.click(more!.x - 6, more!.y);
  await expect.poll(async () => (await seen()).length).toBe(1);
  const [msg] = await seen();
  expect(msg!.type).toBe('wys:choose');
  expect(msg!.input.text).toContain('As Einstein put it');
});

test('a selection the page swaps in as the chip is pressed is not sent', async ({ context, sw }) => {
  const seen = await recordChipMessages(sw);
  const page = await context.newPage();
  await page.goto('http://example.test/article');
  await addPageChoice(page);
  await page.evaluate(() => {
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (!(e.target instanceof Element) || e.target.getAttribute('data-wys') !== 'chip') return;
        const r = document.createRange();
        r.selectNodeContents(document.getElementById('pick')!);
        getSelection()!.removeAllRanges();
        getSelection()!.addRange(r);
      },
      true,
    );
  });
  await selectWithMouse(page);
  const at = await waitForChip(page);
  await page.mouse.click(at.x, at.y);
  await page.waitForTimeout(1_000);
  expect(await seen()).toHaveLength(0);
});

test('a selection the page swaps in while the chip is up takes the chip away', async ({ context, sw }) => {
  const seen = await recordChipMessages(sw);
  const page = await context.newPage();
  await page.goto('http://example.test/article');
  await addPageChoice(page);
  await selectWithMouse(page);
  const at = await waitForChip(page);
  await page.evaluate(() => {
    const r = document.createRange();
    r.selectNodeContents(document.getElementById('pick')!);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(r);
  });
  await expect.poll(() => chipPoint(page)).toBeNull();
  await page.mouse.click(at.x, at.y);
  await page.waitForTimeout(800);
  expect(await seen()).toHaveLength(0);
});

test('a chip the page has faded from the root element sends nothing', async ({ context, sw }) => {
  const seen = await recordChipMessages(sw);
  const page = await context.newPage();
  await page.goto('http://example.test/article');
  await selectWithMouse(page);
  const at = await waitForChip(page);
  // The host is untouched; the root element it hangs from makes it all but invisible.
  await page.evaluate(() => document.documentElement.style.setProperty('filter', 'opacity(0.02)'));
  await page.mouse.click(at.x, at.y);
  await page.waitForTimeout(1_000);
  expect(await seen()).toHaveLength(0);
});

test('a chip the page has moved sends nothing', async ({ context, sw }) => {
  const seen = await recordChipMessages(sw);
  const page = await context.newPage();
  await page.goto('http://example.test/article');
  await selectWithMouse(page);
  const at = await waitForChip(page);
  // Moved somewhere the user will click for another reason.
  await page.evaluate(() => document.querySelector<HTMLElement>('[data-wys="chip"]')!.style.setProperty('translate', '0 200px', 'important'));
  await page.waitForTimeout(300);
  await page.mouse.click(at.x, at.y + 200);
  await page.waitForTimeout(1_000);
  expect(await seen()).toHaveLength(0);
});

test('a chip the page covers with a click-through overlay sends nothing', async ({ context, sw }) => {
  const seen = await recordChipMessages(sw);
  const page = await context.newPage();
  await page.goto('http://example.test/article');
  await selectWithMouse(page);
  const at = await waitForChip(page);
  // A top-layer popover paints above any z-index and lets the click fall through to the chip.
  await page.evaluate(({ x, y }) => {
    const d = document.createElement('div');
    d.popover = 'manual';
    d.textContent = 'Close';
    d.style.cssText = `margin:0;position:fixed;left:${x - 120}px;top:${y - 40}px;width:240px;height:80px;background:#fff;pointer-events:none;border:0`;
    document.body.append(d);
    d.showPopover();
  }, at);
  await page.waitForTimeout(400);
  await page.mouse.click(at.x, at.y);
  await page.waitForTimeout(1_000);
  expect(await seen()).toHaveLength(0);
});

test("a forged 'newer script started' event does not switch the chip off", async ({ context, sw, extensionId }) => {
  const seen = await recordChipMessages(sw);
  const page = await context.newPage();
  await page.goto('http://example.test/article');
  await page.evaluate((id) => {
    document.dispatchEvent(new CustomEvent(`${id}:content:wxt:content-script-started`, { detail: { contentScriptName: 'content', messageId: 'forged' } }));
  }, extensionId);
  await selectWithMouse(page);
  const at = await waitForChip(page);
  await page.mouse.click(at.x, at.y);
  await expect.poll(async () => (await seen()).length).toBe(1);
});

test('selecting text in an iframe takes away the chip for the older selection', async ({ context, sw }) => {
  const seen = await recordChipMessages(sw);
  const page = await context.newPage();
  await page.goto('http://example.test/article');
  await page.evaluate(() => {
    const f = document.createElement('iframe');
    f.id = 'embed';
    f.srcdoc = '<p style="font:16px sans-serif">Comment: the bridge was inspected in 2024 and passed every check.</p>';
    f.style.cssText = 'width:600px;height:80px;border:0';
    document.body.append(f);
  });
  await page.waitForTimeout(200);
  await selectWithMouse(page);
  const at = await waitForChip(page);
  const box = (await page.locator('#embed').boundingBox())!;
  await page.mouse.move(box.x + 10, box.y + 25);
  await page.mouse.down();
  await page.mouse.move(box.x + 300, box.y + 25, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => chipPoint(page)).toBeNull();
  await page.mouse.click(at.x, at.y);
  await page.waitForTimeout(800);
  expect(await seen()).toHaveLength(0);
});

test('on a page drawn through a filter the chip is a hint that sends nothing', async ({ context, sw }) => {
  const seen = await recordChipMessages(sw);
  const page = await context.newPage();
  await page.goto('http://example.test/article');
  // A greyscale page, as some sites do for mourning and some dark-mode extensions do for every page.
  await page.evaluate(() => document.documentElement.style.setProperty('filter', 'grayscale(1)'));
  await selectWithMouse(page);
  const at = await waitForChip(page);
  await page.mouse.click(at.x, at.y);
  await expect.poll(() => chipPoint(page)).toBeNull();
  await page.waitForTimeout(800);
  expect(await seen()).toHaveLength(0);
});

/** Serious and critical WCAG 2 A/AA problems axe finds on the page as it is now, one line each. */
async function axeProblems(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.html.slice(0, 160)).join(' | ')}`);
}

test('Home, a result, History and Settings have no serious axe findings', async ({ context, sw, extensionId }) => {
  const page = await context.newPage();
  await page.goto('http://example.test/article');
  const tabId = await sw.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0]!.id!);

  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await expect(panel.getByRole('button', { name: 'Settings' })).toBeVisible();
  expect(await axeProblems(panel), 'Home').toEqual([]);

  await sw.evaluate(
    async ({ tabId }) => {
      await chrome.storage.session.set({
        pendingJob: {
          id: 'e2e-axe',
          createdAt: Date.now(),
          tabId,
          input: { kind: 'text', text: 'the definition of insanity', pageUrl: 'http://example.test/article', pageTitle: 'Why we keep repeating ourselves' },
        },
      });
    },
    { tabId },
  );
  await expect(panel.getByText('Misattributed', { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(panel.getByText(/Saved/)).toBeVisible();
  expect(await axeProblems(panel), 'result').toEqual([]);

  await panel.getByRole('button', { name: 'History' }).click();
  await expect(panel.getByRole('heading', { name: 'History' })).toBeVisible();
  expect(await axeProblems(panel), 'History').toEqual([]);

  await panel.getByRole('button', { name: 'Settings' }).click();
  await expect(panel.getByText('Privacy', { exact: true })).toBeVisible();
  expect(await axeProblems(panel), 'Settings').toEqual([]);
});

test('an image chosen on Home is checked without a page', async ({ context, extensionId }) => {
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await expect(panel.getByRole('button', { name: 'choose a file' })).toBeVisible();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await panel.locator('input[type="file"]').setInputFiles({ name: 'private-name.png', mimeType: 'image/png', buffer: png });
  await expect(panel.getByText('Misattributed', { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(panel.getByText(/inline image/)).toBeVisible();
});

test('Save as image downloads a PNG of the result, and Copy as image writes one', async ({ context, sw, extensionId }) => {
  const page = await context.newPage();
  await page.goto('http://example.test/article');
  const tabId = await sw.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0]!.id!);
  await sw.evaluate(
    async ({ tabId }) => {
      await chrome.storage.session.set({
        pendingJob: {
          id: 'e2e-card',
          createdAt: Date.now(),
          tabId,
          input: { kind: 'text', text: 'the definition of insanity', pageUrl: 'http://example.test/article', pageTitle: 'Why we keep repeating ourselves' },
        },
      });
    },
    { tabId },
  );
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await expect(panel.getByText('Misattributed', { exact: true })).toBeVisible({ timeout: 20_000 });

  // The card is drawn from the result in the panel: nothing is fetched or sent while it is made.
  const requests: string[] = [];
  context.on('request', (r) => requests.push(r.url()));
  const [download] = await Promise.all([panel.waitForEvent('download'), panel.getByRole('button', { name: 'Save as image' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^Misattributed-.*\.png$/);
  const file = await readFile(await download.path());
  // PNG signature, then the IHDR chunk: width and height, big-endian.
  expect([...file.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(file.readUInt32BE(16)).toBe(1200);
  expect(file.readUInt32BE(20)).toBeGreaterThan(600);
  await expect(panel.getByText('Image saved as a PNG download')).toBeVisible();

  // Playwright cannot grant clipboard access to an extension origin, so the clipboard is not read back:
  // the panel reports a write the browser refused, and this checks that none was refused.
  await panel.getByRole('button', { name: 'Copy as image' }).click();
  await expect(panel.getByText(/^Image copied/)).toBeVisible();
  expect(requests.filter((u) => !u.startsWith('blob:'))).toEqual([]);
});

/** A mocked Gemini reply carrying `answer`; `seen` collects the request bodies. */
async function answerWith(context: BrowserContext, answer: string, seen: string[] = []): Promise<string[]> {
  await context.route('https://generativelanguage.googleapis.com/**', (route) => {
    seen.push(route.request().postData() ?? '');
    return route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: sse([
        { candidates: [{ content: { parts: [{ text: answer }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 20 } },
      ]),
    });
  });
  return seen;
}

test('Make image to share draws each layout at its own size, on the device', async ({ context, sw, extensionId }) => {
  // An answer with dated events, so the timeline layout is offered too.
  await answerWith(
    context,
    `Quote Investigator traced it to 1981.

\`\`\`json
{"verdict":{"label":"Misattributed","kind":"misattributed","confidence":"high","summary":"Einstein never said or wrote this."},
 "claims":[{"text":"Einstein said it","status":"disputed","note":"Not in his papers or letters.","sourceUrls":["https://quoteinvestigator.com/2017/03/23/same/"]}],
 "sources":[{"title":"QI article","url":"https://quoteinvestigator.com/2017/03/23/same/","date":"2017"}],
 "evidence":{"for":[],"against":["It first appears in print in 1981.","It was credited to Einstein from the 1990s on."]},
 "timeline":[{"date":"1981","event":"Appears in Narcotics Anonymous literature.","sourceUrl":null},{"date":"1983","event":"Rita Mae Brown uses it in a novel.","sourceUrl":null},{"date":"1990s","event":"It circulates with Einstein's name.","sourceUrl":null}]}
\`\`\``,
  );
  const page = await context.newPage();
  await page.goto('http://example.test/article');
  const tabId = await sw.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0]!.id!);
  await sw.evaluate(
    async ({ tabId }) => {
      await chrome.storage.session.set({
        pendingJob: {
          id: 'e2e-share',
          createdAt: Date.now(),
          tabId,
          input: { kind: 'text', text: 'the definition of insanity', pageUrl: 'http://example.test/article', pageTitle: 'Why we keep repeating ourselves' },
        },
      });
    },
    { tabId },
  );
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await expect(panel.getByText('Misattributed', { exact: true })).toBeVisible({ timeout: 20_000 });

  // From here on nothing may be fetched or sent: the picture is drawn in the panel from the result.
  const requests: string[] = [];
  context.on('request', (r) => requests.push(r.url()));
  await panel.getByRole('button', { name: 'Make image to share' }).click();
  await expect(panel.getByRole('heading', { name: 'Image to share' })).toBeVisible();
  await expect(panel.getByRole('img', { name: /^Preview of the image/ })).toBeVisible();
  await expect(panel.getByLabel('Note text')).toHaveValue(
    'Einstein never said or wrote this. It first appears in print in 1981. It was credited to Einstein from the 1990s on.',
  );
  expect(await axeProblems(panel), 'Image to share').toEqual([]);

  const sizes = { note: [1200, 675], correction: [1080, 1080], timeline: [1080, 1080], sides: [1200, 675] } as const;
  expect(
    await panel
      .getByLabel('Layout')
      .locator('option')
      .evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value)),
  ).toEqual(Object.keys(sizes));
  for (const [layout, [width, height]] of Object.entries(sizes)) {
    await panel.getByLabel('Layout').selectOption(layout);
    // The preview is the picture itself; its size on screen follows the layout once it is redrawn.
    await expect(panel.getByRole('img', { name: /^Preview of the image/ })).toHaveJSProperty('naturalWidth', width);
    await expect(panel.getByRole('img', { name: /^Preview of the image/ })).toHaveJSProperty('naturalHeight', height);
    // And it is shown undistorted, also when the screen is taller than the panel and has to scroll.
    const shown = await panel.getByRole('img', { name: /^Preview of the image/ }).evaluate((img) => {
      const r = img.getBoundingClientRect();
      return r.width / r.height;
    });
    expect(Math.abs(shown / (width / height) - 1), `${layout} preview shape`).toBeLessThan(0.01);
    const [download] = await Promise.all([panel.waitForEvent('download'), panel.getByRole('button', { name: 'Save PNG' }).click()]);
    expect(download.suggestedFilename()).toMatch(new RegExp(`^Misattributed-.*-${layout}\\.png$`));
    const file = await readFile(await download.path());
    expect([...file.subarray(0, 8)], layout).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(file.readUInt32BE(16), layout).toBe(width);
    expect(file.readUInt32BE(20), layout).toBe(height);
    // A drawn picture, not an empty frame: text and boxes do not compress to nothing.
    expect(file.length, layout).toBeGreaterThan(15_000);
  }
  await expect(panel.getByText('Some text was shortened to fit.')).toHaveCount(0);

  // The user's own wording goes on the picture; the clipboard itself cannot be read back from an extension page here.
  await panel.getByLabel('Layout').selectOption('note');
  await panel.getByLabel('Note text').fill('He never said it.');
  await expect(panel.getByText('Your wording.')).toBeVisible();
  await panel.getByRole('button', { name: 'Copy image' }).click();
  await expect(panel.getByText(/^Image copied/)).toBeVisible();
  // The screen's own script is loaded from the extension on first use; nothing else is requested.
  expect(requests.filter((u) => !u.startsWith('blob:') && !u.startsWith(`chrome-extension://${extensionId}/`))).toEqual([]);

  await panel.getByRole('button', { name: 'Back to the result' }).click();
  await expect(panel.getByRole('button', { name: 'Make image to share' })).toBeFocused();
});

test('a question about an account reads its posts in a tab it opens and closes, and lists them', async ({ context, extensionId }) => {
  // A small site served from this machine: routes do not reach a tab the extension opens itself,
  // and no real site may be contacted. Accounts live at /@name, as on Mastodon. Like X, it sends a
  // visitor of the account's page on to a page that is not the account's (here its search).
  const post = (href: string, time: string, above: string, words: string) =>
    `<article><header><a href="/@ridgeline">Ridgeline</a> <a href="${href}"><time datetime="${time}">then</time></a></header>${above}<div lang="en">${words}</div></article>`;
  const OWN = 'Measure R would cap rent increases at 3% a year for buildings more than 15 years old, the housing report says.';
  const OLDER = 'We asked every council candidate where they stand on Measure R. Four support it, two oppose it and one would not say.';
  const REPOST = 'Our rents went up 11% this year and nothing else on the ballot does anything about it at all.';
  const visited: string[] = [];
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    visited.push(url.pathname + url.search);
    if (url.pathname === '/@ridgeline') {
      res.writeHead(302, { Location: '/search?q=from%3Aridgeline' });
      return res.end();
    }
    const body =
      url.pathname === '/search'
        ? `${post('/@ridgeline/101', '2026-12-10T15:02:00.000Z', '', OWN)}
           ${post('/@someone/7', '2026-12-07T20:15:00.000Z', '<p>Ridgeline boosted</p>', REPOST)}
           ${post('/@ridgeline/98', '2026-12-08T09:30:00.000Z', '<p>Replying to @someone</p>', 'Agreed.')}
           ${post('/@ridgeline/95', '2026-11-02T22:10:00.000Z', '', 'Big day tomorrow.')}
           ${post('/@ridgeline/90', '2026-10-14T16:00:00.000Z', '', OLDER)}`
        : post('/@ridgeline/101', '2026-12-10T15:02:00.000Z', '', OWN);
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(`<!doctype html><html><head><title>Ridgeline (@ridgeline)</title></head><body><main>${body}</main></body></html>`);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const sent = await answerWith(
      context,
      `Two of its recent posts say something a reader can use.

\`\`\`json
{"title":"Ridgeline's recent posts","verdict":{"label":"2 posts picked","kind":"supported","confidence":"high","summary":"Mostly about Measure R."},
 "claims":[],
 "posts":[{"text":"Measure R would cap rent increases…","date":"2026-12-10","url":"${origin}/@ridgeline/101","note":"Says what the measure does."},
          {"text":"A post only the model wrote down.","date":"2026","url":"${origin}/@ridgeline/1","note":null}],
 "sources":[{"title":"Ridgeline","url":"${origin}/@ridgeline/101","date":"2026"}],
 "timeline":[{"date":"October 2026","event":"Surveys the council candidates.","sourceUrl":null}]}
\`\`\``,
    );

    const page = await context.newPage();
    await page.goto(`${origin}/@ridgeline/101`);
    const panel = await context.newPage();
    await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);

    // Only on an account's page does the picker offer the questions about it.
    const picker = panel.getByLabel('Question to ask');
    await expect(picker.locator('optgroup[label="About this account"] option')).toHaveText(['Posts about a topic…', 'Recent posts worth reading']);
    await picker.selectOption('account-topic');
    await expect(panel.getByText('Account on this page')).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Search posts' })).toBeDisabled();
    await picker.selectOption('account-recent');
    expect(await axeProblems(panel), 'Home with the account card').toEqual([]);

    const opened: Page[] = [];
    context.on('page', (p) => opened.push(p));
    await panel.getByRole('button', { name: 'Find posts' }).click();
    // The tab it reads has moved on to a page that is no account's; the card stays and counts all the same.
    await expect(panel.getByRole('button', { name: /^Reading posts… \d+/ })).toBeVisible({ timeout: 15_000 });
    await expect(panel.getByRole('heading', { name: 'What was found' })).toBeVisible({ timeout: 40_000 });

    // It read the account's page in a tab of its own, and closed it again.
    expect(opened).toHaveLength(1);
    expect(visited).toContain('/@ridgeline');
    // (The browser's own first blank tab aside.)
    await expect
      .poll(() =>
        context
          .pages()
          .map((p) => p.url())
          .filter((u) => u !== 'about:blank'),
      )
      .toEqual([`${origin}/@ridgeline/101`, panel.url()]);

    // The model got the account's own posts as untrusted content, and none of the rest of the page.
    const request = sent.find((body) => body.includes('account-posts')) ?? '';
    expect(request).toContain('asking one question about what that account has posted');
    for (const kept of [OWN.slice(0, 60), OLDER.slice(0, 60), '2026-12-10T15:02:00.000Z', `${origin}/@ridgeline/101`]) expect(request, kept).toContain(kept);
    for (const left of [REPOST.slice(0, 40), 'Agreed.', 'Big day tomorrow.']) expect(request, left).not.toContain(left);

    // What was found is not rated, whatever kind the model gave it.
    await expect(panel.locator('#wys-verdict-h')).toHaveText('2 posts picked');
    await expect(panel.getByText(/confidence/)).toHaveCount(0);
    // A post it read is shown in the page's words with its link; one the model only wrote is marked, with no link.
    const posts = panel.locator('ol li').filter({ has: panel.locator('p') });
    await expect(posts).toHaveCount(2);
    await expect(posts.nth(0)).toContainText(OWN);
    await expect(posts.nth(0).getByRole('link', { name: 'Open post' })).toHaveAttribute('href', `${origin}/@ridgeline/101`);
    await expect(posts.nth(1)).toContainText('Found by search; wording not confirmed');
    await expect(posts.nth(1).getByRole('link')).toHaveCount(0);
    await expect(panel.getByText('Read 2 posts by @ridgeline on 127.0.0.1. Left out: 1 reply, 1 post by others and 1 post under 15 words.')).toBeVisible();
    await expect(panel.getByRole('heading', { name: /^Over time/ })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Make image to share' })).toHaveCount(0);
    await expect(panel.getByText(/Saved to history/)).toBeVisible();
    expect(await axeProblems(panel), 'the result of an account question').toEqual([]);

    // One of the posts can then be fact-checked as a post.
    await posts.nth(0).getByRole('button', { name: 'Fact-check this post' }).click();
    await expect(panel.getByText(/^Checked post/)).toBeVisible({ timeout: 20_000 });
    expect(sent.at(-1)).toContain('kind=\\"post\\"');
  } finally {
    server.close();
  }
});

test('a check opened on the web is kept in History, and an exported History imports back', async ({ context, extensionId }) => {
  // The Google AI Mode tab the check opens, without the network.
  await context.route('https://www.google.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Google</title><p>stand-in</p>' }),
  );
  const page = await context.newPage();
  await page.goto('http://example.test/article');
  await page.evaluate(() => {
    const r = document.createRange();
    r.selectNodeContents(document.getElementById('p')!);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(r);
  });
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  const google = context.waitForEvent('page', (p) => p.url().startsWith('https://www.google.com/search?udm=50'));
  await popup.getByRole('button', { name: /Open in Google AI Mode/ }).click();
  await google;

  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await panel.getByRole('button', { name: 'History' }).click();
  const row = panel.getByRole('button', { name: /definition of insanity/ });
  await expect(row).toContainText('On the web');
  await expect(row).toContainText('Opened in Google AI Mode');
  await row.click();
  await expect(panel.getByRole('button', { name: /Open again in Google AI Mode/ })).toBeVisible();
  // The test settings have a Gemini key, so the check can also be run here.
  await expect(panel.getByRole('button', { name: /Check with Gemini/ })).toBeVisible();
  await panel.getByLabel('Your note').fill('AI Mode: not Einstein');
  await panel.getByRole('button', { name: 'Back' }).click();
  await expect(panel.getByRole('heading', { name: 'History' })).toBeVisible();

  const [download] = await Promise.all([panel.waitForEvent('download'), panel.getByRole('button', { name: 'Export all checks as JSON' }).click()]);
  const file = await download.path();
  const exported = JSON.parse(await readFile(file, 'utf8')) as { version: number; web: { note: string; variant: string }[] };
  expect(exported.version).toBe(2);
  expect(exported.web).toEqual([expect.objectContaining({ note: 'AI Mode: not Einstein', variant: 'ai-mode' })]);

  panel.once('dialog', (d) => void d.accept());
  await panel.getByRole('button', { name: 'Clear all' }).click();
  await expect(panel.getByText(/No saved checks yet/)).toBeVisible();

  await panel.locator('input[type="file"]').setInputFiles(file);
  await expect(panel.getByText('Imported 1 check.')).toBeVisible();
  await expect(panel.getByRole('button', { name: /definition of insanity/ })).toContainText('On the web');
  // Importing the same file again adds nothing.
  await panel.locator('input[type="file"]').setInputFiles(file);
  await expect(panel.getByText('Nothing new to import. 1 was already in History.')).toBeVisible();
});
