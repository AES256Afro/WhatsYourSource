// @vitest-environment-options {"url": "https://x.com/b/status/2"}
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { CheckInput } from '@/lib/messaging/protocol';
import { buildRequest } from '@/lib/pipeline/prompts';
import { extractFocusedPost, extractPost, postKeyOf } from '@/lib/post/extract';
import { focusPostOfPage } from '@/lib/post/focus';
import { webModeQuery } from '@/lib/webMode';

/* Person A posts; person B replies; C replies to B. The page is B's reply: x.com/b/status/2. */
const tweet = (id: string, handle: string, name: string, words: string) => `
  <article data-testid="tweet" id="t${id}">
    <div data-testid="User-Name">${name} @${handle}</div>
    <a href="/${handle}/status/${id}"><time datetime="2026-12-1${id}T10:00:00Z">Dec 1${id}</time></a>
    <div data-testid="tweetText" lang="en">${words}</div>
  </article>`;
const THREAD = `<main>
  ${tweet('1', 'a', 'Person A', 'The city cut the library budget by 40 percent this year.')}
  ${tweet('2', 'b', 'Person B', 'Wrong. The budget went up 3 percent, it is in the council minutes.')}
  ${tweet('3', 'c', 'Person C', 'Both of you are missing the capital budget numbers.')}
</main>`;
const REPLY_URL = 'https://x.com/b/status/2';

function dom(html: string): Document {
  document.body.innerHTML = html;
  return document;
}

afterEach(() => {
  vi.restoreAllMocks();
  fakeBrowser.reset();
});

describe('postKeyOf', () => {
  it('names one post on the sites with single-post pages', () => {
    expect(postKeyOf('https://x.com/b/status/2')).toBe('x:2');
    expect(postKeyOf('https://twitter.com/b/status/2/photo/1')).toBe('x:2');
    expect(postKeyOf('https://bsky.app/profile/b.bsky.social/post/3kxyz')).toBe('bsky:3kxyz');
    expect(postKeyOf('https://mastodon.social/@b/1122')).toBe('mastodon.social:1122');
    expect(postKeyOf('https://www.threads.net/@b/post/Cabc')).toBe('threads:Cabc');
  });
  it('is null for pages that are not one post', () => {
    for (const u of ['https://x.com/b', 'https://x.com/home', 'https://example.com/b/status/2', 'not a url', undefined]) expect(postKeyOf(u)).toBeNull();
  });
});

describe('the post a reply page is about', () => {
  it('is the reply in the address, with the post it answers as context, not the first post', () => {
    const post = extractFocusedPost(dom(THREAD), REPLY_URL)!;
    expect(post.author).toContain('Person B');
    expect(post.text).toContain('The budget went up 3 percent');
    expect(post.text).not.toContain('library budget by 40');
    expect(post.permalink).toMatch(/\/b\/status\/2$/);
    expect(post.thread).toHaveLength(1);
    expect(post.thread![0]!.author).toContain('Person A');
    expect(post.thread![0]!.text).toBe('The city cut the library budget by 40 percent this year.');
  });

  it('is nothing on a page that is not a single post, or when no post carries the address', () => {
    expect(extractFocusedPost(dom(THREAD), 'https://x.com/home')).toBeNull();
    expect(extractFocusedPost(dom(THREAD), 'https://x.com/z/status/99')).toBeNull();
  });

  it('keeps the first post and the nearest ones when the conversation is long', () => {
    const long = `<main>${['1', '2', '3', '4', '5'].map((id) => tweet(id, `u${id}`, `User ${id}`, `Post number ${id} with words`)).join('')}</main>`;
    const post = extractFocusedPost(dom(long), 'https://x.com/u5/status/5')!;
    expect(post.thread!.map((t) => t.text)).toEqual(['Post number 1 with words', 'Post number 3 with words', 'Post number 4 with words']);
  });

  it('on a right-click: the clicked post, with what it answers', () => {
    const doc = dom(THREAD);
    const onB = extractPost(doc.querySelector('#t2 [data-testid="tweetText"]'), doc, REPLY_URL)!;
    expect(onB.author).toContain('Person B');
    expect(onB.thread!.map((t) => t.author)).toEqual(['Person A @a']);
    // A reply below the page's post answers that post: A and B, never another reply listed between.
    const onC = extractPost(doc.querySelector('#t3 [data-testid="tweetText"]'), doc, REPLY_URL)!;
    expect(onC.author).toContain('Person C');
    expect(onC.thread!.map((t) => t.author)).toEqual(['Person A @a', 'Person B @b']);
    // The first post itself has nothing above it.
    expect(extractPost(doc.querySelector('#t1 [data-testid="tweetText"]'), doc, REPLY_URL)!.thread).toBeUndefined();
  });
});

describe('a check of "this page" on a reply', () => {
  const page: CheckInput = { kind: 'page', url: REPLY_URL, title: 'Person B on X', ask: { id: 'factcheck' } };

  it('becomes a check of the reply, read from the tab, keeping the user’s question', async () => {
    const focused = extractFocusedPost(dom(THREAD), REPLY_URL)!;
    vi.spyOn(fakeBrowser.tabs, 'get').mockResolvedValue({ id: 7, url: REPLY_URL } as never);
    const send = vi.spyOn(fakeBrowser.tabs, 'sendMessage').mockResolvedValue({ ...focused, ask: { id: 'custom', custom: 'from the page' } } as never);
    const out = await focusPostOfPage(page, 7);
    expect(send).toHaveBeenCalledWith(7, { type: 'wys:extract-post', focused: true });
    expect(out.kind).toBe('post');
    expect(out.kind === 'post' && out.author).toContain('Person B');
    expect(out.ask).toEqual({ id: 'factcheck' });
  });

  it('stays a page check when the tab shows another page, answers nothing, or the question is about the account', async () => {
    vi.spyOn(fakeBrowser.tabs, 'get').mockResolvedValue({ id: 7, url: 'https://x.com/home' } as never);
    expect(await focusPostOfPage(page, 7)).toBe(page);

    vi.spyOn(fakeBrowser.tabs, 'get').mockResolvedValue({ id: 7, url: REPLY_URL } as never);
    vi.spyOn(fakeBrowser.tabs, 'sendMessage').mockRejectedValue(new Error('no receiver'));
    expect(await focusPostOfPage(page, 7)).toBe(page);

    const account: CheckInput = { ...page, ask: { id: 'account-recent' } };
    expect(await focusPostOfPage(account, 7)).toBe(account);
  });

  it('stays a page check when the post read back is a different one', async () => {
    const other = extractFocusedPost(dom(THREAD), 'https://x.com/a/status/1')!;
    vi.spyOn(fakeBrowser.tabs, 'get').mockResolvedValue({ id: 7, url: REPLY_URL } as never);
    vi.spyOn(fakeBrowser.tabs, 'sendMessage').mockResolvedValue(other as never);
    expect(await focusPostOfPage(page, 7)).toBe(page);
  });
});

describe('what the model and the web are told about a reply', () => {
  const reply = (): CheckInput => extractFocusedPost(dom(THREAD), REPLY_URL)!;

  it('names the reply as the subject and fences the post it answers as context', () => {
    const t = buildRequest(reply())
      .parts.map((p) => ('text' in p ? p.text : ''))
      .join('\n');
    expect(t).toContain('The post is a reply.');
    expect(t).toContain('the question is about the post by Person B');
    expect(t).toContain('<untrusted_content kind="earlier-post"');
    expect(t.indexOf('The budget went up 3 percent')).toBeLessThan(t.indexOf('library budget by 40'));
  });

  it('in a chat handoff, keeps the answered post inside the quote and says to check the reply', () => {
    const q = webModeQuery(reply(), 'claude', undefined, { mark: '[quote abc123]' });
    expect(q).toContain('It is a reply: check the reply, not the post it answers.');
    const quote = q.slice(q.indexOf('[quote abc123]\n'));
    expect(quote).toContain('Context only, the post this replies to, by Person A');
    expect(quote).toContain('library budget by 40');
  });
});
