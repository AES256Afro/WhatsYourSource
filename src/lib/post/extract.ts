import { LIMITS } from '../messaging/limits';
import type { CollectedPost, PostInput } from '../messaging/protocol';
import { stripTracking } from '../util/url';

/**
 * Generic post extraction: from the element the user right-clicked, walk up to the nearest
 * post-like container and pull out its text, author, time, images and links. No per-site
 * adapters — the selectors below are hints that cover Reddit, X, Facebook, Mastodon, Bluesky
 * and ordinary articles, with a size-based fallback for everything else.
 */
const CONTAINER_SELECTOR = [
  'article',
  '[role="article"]',
  'shreddit-post',
  'shreddit-comment',
  '[data-testid="tweet"]',
  '[data-testid="post"]',
  '[data-pagelet^="FeedUnit"]',
  '.Post',
  '.status',
  '.post',
  '.comment',
  'li[data-id]',
  'section',
  'main',
].join(', ');

const AUTHOR_SELECTOR = [
  '[data-testid="User-Name"]',
  '[data-testid="authorName"]',
  'a[href^="/user/"]',
  'a[href^="/u/"]',
  'a[href*="/@"]',
  '[rel="author"]',
  '.author',
  '.username',
  '.display-name',
  'h3 a',
  'strong a',
].join(', ');

/** Who wrote a post-like block, when it was posted and where it lives, as far as its markup says. */
function postMeta(container: Element): { author: string; postedAt: string; permalink: string | undefined } {
  const authorEl = container.querySelector(AUTHOR_SELECTOR);
  // Reddit names the author in an attribute, on the post or on the element inside an article that holds it.
  const named = container.getAttribute('author') ?? container.querySelector('[author]')?.getAttribute('author');
  const author = (named ?? authorEl?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);

  const timeEl = container.querySelector('time[datetime], time');
  const linkEl = container.querySelector(
    'a[href*="/status/"], a[href*="/comments/"], a[href*="/posts/"], a[href*="/p/"], a[href*="/post/"], a.permalink, a[rel="bookmark"]',
  );
  const permalink =
    absolute((container as HTMLElement).getAttribute('permalink')) ??
    absolute(timeEl?.closest('a')?.getAttribute('href')) ??
    absolute(linkEl?.getAttribute('href')) ??
    undefined;

  // Sites without a <time> (X and Bluesky, as of 2026-12) put the date on the link to the post: its label, or its few words.
  const short = (s: string | null | undefined) => {
    const t = (s ?? '').replace(/\s+/g, ' ').trim();
    return t && t.length <= 60 ? t : '';
  };
  const postedAt = (
    timeEl?.getAttribute('datetime') ??
    timeEl?.textContent?.replace(/\s+/g, ' ').trim() ??
    (short(linkEl?.getAttribute('aria-label')) ||
      short(linkEl?.getAttribute('data-tooltip')) ||
      short(linkEl?.getAttribute('title')) ||
      short(linkEl?.textContent))
  ).slice(0, LIMITS.short);
  return { author, postedAt, permalink };
}

export function extractPost(target: Element | null, doc: Document = document, href: string = location.href): PostInput | null {
  const container = findContainer(target, doc);
  if (!container) return null;
  const post = postFrom(container, doc);
  if (!post) return null;
  // On a single post's own page, the posts above the clicked one are the conversation it answers.
  const key = postKeyOf(href);
  if (!key) return post;
  const items = listItems(doc);
  const at = items.findIndex((c) => c === container || c.contains(container));
  const focal = items.findIndex((c) => postKeyOf(postMeta(c).permalink) === key);
  if (at < 0 || focal < 0) return post;
  // A reply below the page's own post answers that post, not the replies listed between them.
  return withThread(post, at <= focal ? items.slice(0, at) : items.slice(0, focal + 1));
}

/**
 * The post a single post's address points at (x.com/B/status/2, where B answered A), read from the
 * page as the post the question is about, with the posts above it as the conversation it answers.
 * Null on any other page, or when no post on the page carries that address.
 */
export function extractFocusedPost(doc: Document = document, href: string = location.href): PostInput | null {
  const key = postKeyOf(href);
  if (!key) return null;
  const items = listItems(doc);
  const at = items.findIndex((c) => postKeyOf(postMeta(c).permalink) === key);
  if (at < 0) return null;
  const post = postFrom(items[at]!, doc);
  return post ? withThread(post, items.slice(0, at)) : null;
}

/**
 * Which post a single-post address names, as "site:id", or null for an address that is not one
 * post's own page. Two addresses of one post (x.com and twitter.com, a trailing /photo/1) agree.
 */
export function postKeyOf(raw: string | null | undefined): string | null {
  let u: URL;
  try {
    u = new URL(raw ?? '');
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.replace(/^(www|mobile|m)\./, '').toLowerCase();
  const path = u.pathname;
  if (host === 'x.com' || host === 'twitter.com') {
    const m = /^\/[A-Za-z0-9_]{1,20}\/status(?:es)?\/(\d{1,25})(?:\/|$)/.exec(path);
    return m ? `x:${m[1]}` : null;
  }
  if (host === 'bsky.app') {
    const m = /^\/profile\/[^/]+\/post\/([\w-]{1,64})(?:\/|$)/.exec(path);
    return m ? `bsky:${m[1]}` : null;
  }
  if (host === 'threads.net' || host === 'threads.com') {
    const m = /^\/@[\w.]{1,64}\/post\/([\w-]{1,64})(?:\/|$)/.exec(path);
    return m ? `threads:${m[1]}` : null;
  }
  // Mastodon and the servers that copy its addresses: /@name/123 (or /@name@server/123).
  const m = /^\/@[\w.-]{1,64}(?:@[\w.-]{1,253})?\/(\d{1,25})\/?$/.exec(path);
  return m ? `${host}:${m[1]}` : null;
}

/** How many earlier posts go with a reply: the first of the conversation and the nearest ones before the reply. */
const THREAD_POSTS = 3;
const THREAD_TEXT = 1000;

/** The post with the conversation it answers: the first post of it and the nearest ones above, in page order. */
function withThread(post: PostInput, earlier: Element[]): PostInput {
  const picked = earlier.length > THREAD_POSTS ? [earlier[0]!, ...earlier.slice(-(THREAD_POSTS - 1))] : earlier;
  const thread: NonNullable<PostInput['thread']> = [];
  for (const c of picked) {
    const body = c.querySelector(BODY_SELECTOR) ?? c.querySelector('[lang]');
    const text = visibleText(body ?? c).slice(0, THREAD_TEXT);
    if (text.length < 2) continue;
    const { author, permalink } = postMeta(c);
    thread.push({ text, author: author || undefined, permalink });
  }
  return thread.length ? { ...post, thread } : post;
}

/** A post-like block read in full: its words, author, time, images and links. */
function postFrom(container: Element, doc: Document): PostInput | null {
  const text = visibleText(container);
  if (text.length < 10) return null;

  const site = location.hostname.replace(/^www\./, '');
  const { author, postedAt, permalink } = postMeta(container);

  const images: string[] = [];
  for (const img of Array.from(container.querySelectorAll('img'))) {
    const src = img.currentSrc || img.src;
    if (!src || !/^https?:/i.test(src) || src.length > LIMITS.url) continue;
    if (/avatar|profile|emoji|icon|logo|badge/i.test(src + ' ' + (img.alt ?? '') + ' ' + img.className)) continue;
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if ((w && w < 120) || (h && h < 120)) continue;
    if (!images.includes(src)) images.push(src);
    if (images.length >= 6) break;
  }

  const links: string[] = [];
  for (const a of Array.from(container.querySelectorAll('a[href]'))) {
    const href = absolute(a.getAttribute('href'));
    if (!href || !/^https?:/i.test(href)) continue;
    let host = '';
    try {
      host = new URL(href).hostname.replace(/^www\./, '');
    } catch {
      continue;
    }
    if (host === site || host.endsWith(`.${site}`)) continue; // internal navigation
    if (/^(t\.co|redd\.it|fb\.me|bit\.ly)$/i.test(host) && links.length > 0) continue;
    if (!links.includes(href)) links.push(href);
    if (links.length >= 12) break;
  }

  return {
    kind: 'post',
    pageUrl: location.href.slice(0, LIMITS.url),
    pageTitle: (typeof doc.title === 'string' ? doc.title : '').slice(0, LIMITS.title),
    site: site.slice(0, LIMITS.short),
    permalink,
    author: author || undefined,
    postedAt: postedAt || undefined,
    text: text.slice(0, LIMITS.postText),
    images,
    links,
  };
}

/** A post in a list of posts: the feed items of the sites the right-click selectors cover, and plain articles. */
const LIST_ITEM_SELECTOR = [
  '[data-testid="tweet"]',
  '[data-testid^="feedItem-by-"]',
  '[data-testid^="postThreadItem-by-"]',
  'shreddit-post',
  'article',
  '[role="article"]',
  '.status',
  '[data-testid="post"]',
].join(', ');

/** The part of a post that is its own words, on sites that mark it; elsewhere the whole block is read. */
const BODY_SELECTOR = ['[data-testid="tweetText"]', '[data-testid="postText"]', '.status__content', '[slot="text-body"]', '.e-content'].join(', ');

/** How many posts one reading returns; a page that lists more has them read as it is moved down. */
export const MAX_COLLECTED_POSTS = 80;

/**
 * Every post on the page as it stands, in page order, for a question about the account. Each is what
 * the page shows: its words, and the author line, time, address and count line its markup carries.
 * Whose posts they are, and which are replies or reposts, is for the caller to decide (lib/account).
 */
export function collectPosts(doc: Document = document): CollectedPost[] {
  const out: CollectedPost[] = [];
  for (const container of listItems(doc)) {
    // Where no site-specific mark exists, the post's words are the part that states its language (X, Mastodon).
    const body = container.querySelector(BODY_SELECTOR) ?? container.querySelector('[lang]');
    // The whole block is read as well: it carries lines the body does not ("Replying to", "reposted").
    const whole = visibleText(container);
    const text = (body ? visibleText(body) : whole).slice(0, LIMITS.postText);
    if (text.length < 2) continue;
    const { author, postedAt, permalink } = postMeta(container);
    const stats = container.querySelector('[role="group"][aria-label]')?.getAttribute('aria-label')?.replace(/\s+/g, ' ').trim().slice(0, LIMITS.short);
    // The lines above the post's words name who reposted it or whom it answers.
    const at = body ? whole.indexOf(text.slice(0, 40)) : -1;
    const context = at > 0 ? whole.slice(0, at).replace(/\s+/g, ' ').trim().slice(-240) : '';
    out.push({
      text,
      postedAt: postedAt || undefined,
      permalink,
      author: author || undefined,
      stats: stats || undefined,
      context: context || undefined,
    });
    if (out.length >= MAX_COLLECTED_POSTS) break;
  }
  return out;
}

/** The posts the page draws, outermost only (a quoted post belongs to the one quoting it), in page order. */
function listItems(doc: Document): Element[] {
  const out: Element[] = [];
  for (const container of Array.from(doc.querySelectorAll(LIST_ITEM_SELECTOR))) {
    if (out.some((t) => t.contains(container))) continue;
    // A feed keeps unseen posts as hidden stand-ins (Mastodon fills them with raw markup); only drawn posts are read.
    if (hidden(container)) continue;
    out.push(container);
  }
  return out;
}

/** Not drawn: `display: none`, `visibility: hidden`, or fully transparent. Unknown (no layout, as in tests) counts as drawn. */
function hidden(el: Element): boolean {
  const probe = el as Element & { checkVisibility?: (o: object) => boolean };
  if (typeof probe.checkVisibility !== 'function') return false;
  try {
    return !probe.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  } catch {
    return false;
  }
}

/** The parent element, stepping out of an open shadow root to its host (web-component posts). */
function parentAcrossShadow(el: Element): Element | null {
  if (el.parentElement) return el.parentElement;
  const root = el.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

function findContainer(target: Element | null, doc: Document): Element | null {
  let el: Element | null = target;
  // Walk up: the first ancestor matching a post-like selector that is not absurdly large.
  while (el && el !== doc.body) {
    if (el.matches(CONTAINER_SELECTOR)) {
      const len = (el.textContent ?? '').length;
      if (len >= 10 && len <= 20000) return el;
      if (len > 20000) break; // every ancestor is at least as long
    }
    el = parentAcrossShadow(el);
  }
  // Fallback: the nearest ancestor block with a reasonable amount of text.
  el = target;
  while (el && el !== doc.body) {
    const raw = el.textContent ?? '';
    if (raw.length > 60_000) break; // text only grows going up; do not serialise the whole page per ancestor
    const len = raw.replace(/\s+/g, ' ').trim().length;
    if (len >= 80 && len <= 6000) return el;
    if (len > 6000) break;
    el = parentAcrossShadow(el);
  }
  return null;
}

function visibleText(el: Element): string {
  const clone = el.cloneNode(true) as Element;
  for (const junk of Array.from(clone.querySelectorAll('script, style, noscript, svg, button, [aria-hidden="true"], [role="button"], nav, form')))
    junk.remove();
  // `innerText` on a detached clone is plain textContent (no layout → no line breaks), so SPA markup
  // with no whitespace between elements would glue author, time and paragraphs together.
  const BLOCK = /^(P|DIV|LI|BR|H[1-6]|BLOCKQUOTE|PRE|TR|SECTION|ARTICLE|HEADER|FOOTER|UL|OL|TABLE|FIGCAPTION|DD|DT|HR)$/;
  const out: string[] = [];
  const walk = (n: Node) => {
    if (n.nodeType === Node.TEXT_NODE) {
      out.push(n.nodeValue ?? '');
      return;
    }
    if (n.nodeType !== Node.ELEMENT_NODE) return;
    const tag = (n as Element).tagName;
    if (BLOCK.test(tag)) out.push('\n');
    for (const c of Array.from(n.childNodes)) walk(c);
    if (BLOCK.test(tag)) out.push('\n');
    else if (tag === 'TD' || tag === 'TH' || tag === 'SPAN' || tag === 'A') out.push(' ');
  };
  walk(clone);
  return out
    .join('')
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
}
/** Absolute http(s) URL, or nothing: `javascript:`, `data:` and friends never leave the page. */
function absolute(href: string | null | undefined): string | undefined {
  if (!href) return undefined;
  try {
    const u = new URL(href, location.href);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return undefined;
    // Links in a post go to the model and into history: send them without click trackers.
    const s = stripTracking(u.toString());
    return s.length <= LIMITS.url ? s : undefined;
  } catch {
    return undefined;
  }
}
