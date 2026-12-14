import { browser } from 'wxt/browser';
import { CollectedPostsSchema, type AccountPosts, type CollectedPost } from '../messaging/protocol';
import { hostOf } from '../util/url';
import { readingUrl, selectAccountPosts, type AccountRef } from './account';

/*
 * Reads an account's posts from the site, in the user's browser, for a question about the account.
 * The page that lists them (the account's page, or the site's search of it) is opened in a tab
 * beside the user's, read through the content script that already runs on every page, and closed.
 * No request is made from the extension itself and no permission is asked for: the site shows that
 * tab what it would show the user, signed in or not, and nothing leaves the browser here.
 */

/** Enough posts to answer from; reading stops here. */
const ENOUGH_POSTS = 60;
/** The longest a reading takes, however slowly the page loads. */
const READ_BUDGET_MS = 16_000;
/** Between readings: time for the page to load what the last step down brought into view. */
const STEP_MS = 700;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface ReadTab {
  id?: number;
  index?: number;
  windowId?: number;
}

export interface AccountReading {
  account: AccountPosts;
  /** How many posts the page showed, before choosing the account's own. */
  seen: number;
  /** The tab was left open for the user: the page showed no posts (a sign-in page, an empty search). */
  leftOpen: boolean;
}

/**
 * The posts on a tab, read again and again as it is moved down, until there are enough, the page
 * stops giving new ones, or time runs out. Null when the tab never answered (a page the extension
 * cannot run on).
 */
export interface ReadOptions {
  signal?: AbortSignal;
  onProgress?: (found: number) => void;
  /** Told the reading tab's id as soon as it exists, so the panel knows that tab is its own. */
  onTab?: (tabId: number) => void;
  /** The longest the reading may take, and the pause between readings; the defaults suit a real page. */
  budgetMs?: number;
  stepMs?: number;
}

export async function collectFromTab(tabId: number, opts: ReadOptions = {}): Promise<{ pageUrl: string; posts: CollectedPost[] } | null> {
  const stepMs = opts.stepMs ?? STEP_MS;
  const deadline = Date.now() + (opts.budgetMs ?? READ_BUDGET_MS);
  const found = new Map<string, CollectedPost>();
  let pageUrl = '';
  let answered = false;
  let quiet = 0;
  while (Date.now() < deadline && !opts.signal?.aborted) {
    let reply = null;
    try {
      const parsed = CollectedPostsSchema.safeParse(await browser.tabs.sendMessage(tabId, { type: 'wys:collect-posts', scroll: true }));
      reply = parsed.success ? parsed.data : null;
    } catch {
      /* the page has not loaded far enough to answer yet */
    }
    if (reply) {
      answered = true;
      pageUrl = reply.pageUrl;
      const before = found.size;
      for (const p of reply.posts) {
        const key = p.permalink || p.text.slice(0, 160);
        if (!found.has(key)) found.set(key, p);
      }
      opts.onProgress?.(found.size);
      quiet = found.size === before ? quiet + 1 : 0;
      if (found.size >= ENOUGH_POSTS) break;
      // Nothing new several times running: the page has shown what it has. A page with no posts
      // yet gets longer, since a feed can take seconds to draw its first one.
      if (quiet >= (found.size ? 3 : 8)) break;
    }
    await sleep(reply ? stepMs : Math.min(stepMs, 400));
  }
  return answered ? { pageUrl, posts: [...found.values()] } : null;
}

/**
 * Opens the page that lists the account's posts beside `beside`, reads it and closes it. When the
 * page shows no posts the tab stays open, so the user can see why (most often a sign-in page).
 */
export async function readAccountPosts(
  account: AccountRef,
  mode: 'topic' | 'recent',
  topic: string | undefined,
  beside: ReadTab | null,
  opts: ReadOptions = {},
): Promise<AccountReading> {
  const url = readingUrl(account, mode === 'topic' ? topic : undefined);
  const empty: AccountPosts = { site: account.site, handle: account.handle, readFrom: url, posts: [] };
  // Active, so the page draws its posts: a feed in a background tab loads little or nothing.
  const tab = await browser.tabs.create({
    url,
    active: true,
    ...(beside?.id != null ? { openerTabId: beside.id } : {}),
    ...(beside?.index != null ? { index: beside.index + 1 } : {}),
    ...(beside?.windowId != null ? { windowId: beside.windowId } : {}),
  });
  if (tab.id == null) return { account: empty, seen: 0, leftOpen: true };
  opts.onTab?.(tab.id);
  const read = await collectFromTab(tab.id, opts);
  // A redirect off the site (a sign-in on another domain) is not the account's page: nothing from it counts.
  const site = hostOf(url).replace(/^www\./, '');
  const landed = read ? hostOf(read.pageUrl) : '';
  const onSite = landed === site || landed.endsWith(`.${site}`);
  const collected = onSite && read ? read.posts : [];
  const { posts, skipped } = selectAccountPosts(collected, account, mode);
  const leftOpen = !posts.length && !opts.signal?.aborted;
  if (!leftOpen) {
    await browser.tabs.remove(tab.id).catch(() => undefined);
    if (beside?.id != null) await browser.tabs.update(beside.id, { active: true }).catch(() => undefined);
  }
  return { account: { ...empty, posts, skipped }, seen: collected.length, leftOpen };
}
