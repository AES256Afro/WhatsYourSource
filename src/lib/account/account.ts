import { LIMITS } from '../messaging/limits';
import type { AccountPost, AccountPosts, CollectedPost } from '../messaging/protocol';
import { normalizeUrl } from '../util/url';

/*
 * Questions about the account behind a page ("Posts about a topic", "Recent posts worth reading"):
 * which pages belong to an account, where its posts can be read, and which of the posts on such a
 * page are the account's own. Pure; lib/account/read.ts does the reading.
 */

export interface AccountRef {
  /** The site as an address: "x.com". */
  site: string;
  /** The site in a sentence: "X", "Bluesky", or the address when it has no other name here. */
  siteName: string;
  /** Without the "@". */
  handle: string;
  /** The account's own page, where its recent posts are listed. */
  profileUrl: string;
  /** The site's own search of this account's posts, where it has one. */
  searchUrl?: (topic: string) => string;
}

/** First path segments on x.com that are the site's own pages, not accounts. */
const X_PAGES = new Set([
  'home',
  'explore',
  'search',
  'notifications',
  'messages',
  'i',
  'settings',
  'compose',
  'login',
  'logout',
  'signup',
  'tos',
  'privacy',
  'hashtag',
  'jobs',
  'about',
  'download',
  'intent',
  'share',
  'account',
  'premium',
  'communities',
  'lists',
  'bookmarks',
]);

/** The account a page belongs to: its profile, or one of its posts. Null for every other page. */
export function accountFromUrl(raw: string | undefined): AccountRef | null {
  let u: URL;
  try {
    u = new URL(raw ?? '');
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.replace(/^(www|mobile|m|old)\./, '').toLowerCase();
  let parts: string[];
  try {
    parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }
  const first = parts[0] ?? '';
  const q = encodeURIComponent;

  if (host === 'x.com' || host === 'twitter.com') {
    // X caps a handle at 15 characters today; a few more are allowed so a change there hides no account.
    if (!/^[A-Za-z0-9_]{1,20}$/.test(first) || X_PAGES.has(first.toLowerCase())) return null;
    return {
      site: 'x.com',
      siteName: 'X',
      handle: first,
      profileUrl: `https://x.com/${first}`,
      // `f=live` is the Latest tab: newest first, which is the order the answer wants.
      searchUrl: (topic) => `https://x.com/search?q=${q(`from:${first} ${topic}`)}&f=live`,
    };
  }
  if (host === 'bsky.app') {
    const handle = parts[1] ?? '';
    if (first !== 'profile' || !/^[\w.:-]{3,253}$/.test(handle)) return null;
    return {
      site: 'bsky.app',
      siteName: 'Bluesky',
      handle,
      profileUrl: `https://bsky.app/profile/${handle}`,
      searchUrl: (topic) => `https://bsky.app/search?q=${q(`from:${handle} ${topic}`)}`,
    };
  }
  if (host === 'reddit.com') {
    const name = parts[1] ?? '';
    if ((first !== 'user' && first !== 'u') || !/^[\w-]{3,32}$/.test(name)) return null;
    return { site: 'reddit.com', siteName: 'Reddit', handle: name, profileUrl: `https://www.reddit.com/user/${name}/submitted/` };
  }
  // Mastodon, Threads, Medium and other sites that put an account at /@name.
  if (/^@[\w.-]{1,64}(@[\w.-]{1,253})?$/.test(first)) {
    return { site: host, siteName: host, handle: first.slice(1), profileUrl: `${u.origin}/${first}` };
  }
  return null;
}

/** The page whose posts answer the question: the site's search for a topic where it has one, else the account's page. */
export function readingUrl(account: AccountRef, topic: string | undefined): string {
  return topic && account.searchUrl ? account.searchUrl(topic) : account.profileUrl;
}

/** A post shorter than both of these says too little to be "worth reading". Two measures, so text without spaces is not all short. */
export const SHORT_POST_WORDS = 15;
export const SHORT_POST_CHARS = 80;

export interface SelectedPosts {
  posts: AccountPost[];
  skipped: NonNullable<AccountPosts['skipped']>;
}

const REPOST = /\b(reposted|retweeted|boosted)\b/i;
const REPLY = /\breplying to\b/i;

/**
 * The account's own posts among those a page showed, in page order, without repeats. Posts by
 * others (reposts, the other half of a thread) are always left out. For `recent`, replies and
 * posts too short to say much are left out too; a topic search keeps them, since a short answer
 * on the topic is still what the account said about it.
 */
export function selectAccountPosts(collected: readonly CollectedPost[], account: AccountRef, mode: 'topic' | 'recent'): SelectedPosts {
  const me = account.handle.toLowerCase();
  const skipped = { replies: 0, reposts: 0, short: 0 };
  const seen = new Set<string>();
  const posts: AccountPost[] = [];
  for (const c of collected) {
    const text = c.text.trim();
    if (!text) continue;
    const permalink = c.permalink && /^https?:\/\//i.test(c.permalink) && c.permalink.length <= LIMITS.url ? c.permalink : undefined;
    const key = permalink ? normalizeUrl(permalink) : text.slice(0, 160);
    if (seen.has(key)) continue;
    seen.add(key);

    // Whose post: the account in its address when the address names one, else the author line.
    const owner = permalink ? accountFromUrl(permalink)?.handle.toLowerCase() : undefined;
    const byline = (c.author ?? '').toLowerCase();
    const mine = owner ? owner === me : !byline || byline.includes(me);
    if (!mine || REPOST.test(c.context ?? '')) {
      skipped.reposts++;
      continue;
    }
    if (mode === 'recent') {
      if (REPLY.test(c.context ?? '')) {
        skipped.replies++;
        continue;
      }
      if (text.split(/\s+/).length < SHORT_POST_WORDS && text.length < SHORT_POST_CHARS) {
        skipped.short++;
        continue;
      }
    }
    if (posts.length < LIMITS.accountPosts)
      posts.push({
        text: text.slice(0, LIMITS.accountPost),
        postedAt: c.postedAt?.slice(0, LIMITS.short) || undefined,
        permalink,
        stats: c.stats?.slice(0, LIMITS.short) || undefined,
      });
  }
  return { posts, skipped };
}

/** "31 replies, 12 reposts and 8 short posts", or '' when nothing was left out. */
export function skippedSummary(skipped: AccountPosts['skipped']): string {
  if (!skipped) return '';
  const parts = [
    skipped.replies ? `${skipped.replies} repl${skipped.replies === 1 ? 'y' : 'ies'}` : '',
    skipped.reposts ? `${skipped.reposts} post${skipped.reposts === 1 ? '' : 's'} by others` : '',
    skipped.short ? `${skipped.short} post${skipped.short === 1 ? '' : 's'} under ${SHORT_POST_WORDS} words` : '',
  ].filter(Boolean);
  if (parts.length < 2) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}
