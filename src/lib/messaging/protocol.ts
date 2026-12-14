import { z } from 'zod';

export { clampInput, clampSelection, INLINE_IMAGE_SENTINEL, isDirectQuestion, LIMITS, MAX_DIRECT_QUESTION, MAX_INLINE_IMAGE_URL } from './limits';
import { LIMITS, MAX_DIRECT_QUESTION, MAX_INLINE_IMAGE_URL } from './limits';
import { ASK_IDS, MAX_CUSTOM_QUESTION, MAX_TOPIC } from '../pipeline/question';

/**
 * Everything that crosses a process boundary (content script ↔ background ↔ side panel)
 * is validated with these schemas. Page-derived strings are never trusted beyond "it's a string".
 */

const url = z.string().max(LIMITS.url);
const httpUrl = url.refine((u) => /^https?:\/\//i.test(u), 'http(s) only');

/**
 * Which question the check asks (a preset, or the user's own words). Set by the extension's own
 * pages from the user's choice; never accepted from a web page (the background removes it from
 * anything a content script sends).
 */
export const AskSchema = z.object({
  id: z.enum(ASK_IDS),
  custom: z.string().max(MAX_CUSTOM_QUESTION).optional(),
  topic: z.string().max(MAX_TOPIC).optional(),
});
const ask = AskSchema.optional();

export const TextInputSchema = z
  .object({
    kind: z.literal('text'),
    text: z.string().min(1).max(LIMITS.text),
    pageUrl: url,
    pageTitle: z.string().max(LIMITS.title),
    /** A little context around the selection (same paragraph), to help disambiguate. */
    surrounding: z.string().max(LIMITS.surrounding).optional(),
    ask,
    /**
     * The user typed this text into the side panel as a question to the model, with nothing selected
     * (`pageUrl` and `pageTitle` are ''). Set only by the extension's own pages; see `isDirectQuestion`.
     */
    question: z.literal(true).optional(),
  })
  .refine((v) => !v.question || v.text.length <= MAX_DIRECT_QUESTION, { message: 'question too long', path: ['text'] });

export const ImageInputSchema = z.object({
  kind: z.literal('image'),
  /** http(s), data: or blob: — whatever the page used — or INLINE_IMAGE_SENTINEL; only http(s) is ever linked. */
  srcUrl: z.string().max(MAX_INLINE_IMAGE_URL),
  pageUrl: url,
  pageTitle: z.string().max(LIMITS.title),
  alt: z.string().max(LIMITS.alt).optional(),
  nearbyText: z.string().max(LIMITS.nearby).optional(),
  ask,
});

/** One post as the page showed it. Every string is the page's, so it reaches a model only as untrusted content. */
export const AccountPostSchema = z.object({
  text: z.string().min(1).max(LIMITS.accountPost),
  postedAt: z.string().max(LIMITS.short).optional(),
  permalink: httpUrl.optional(),
  /** The page's own count line ("12 replies, 40 reposts"), when it has one. */
  stats: z.string().max(LIMITS.short).optional(),
});
export type AccountPost = z.infer<typeof AccountPostSchema>;

/**
 * An account's posts, read by the side panel from the site in the user's browser, for a question
 * about the account (`ask.id` 'account-topic' or 'account-recent'). The page is the account's own.
 * Set only by the extension's own pages; the background drops it from anything a content script sends.
 */
export const AccountPostsSchema = z.object({
  site: z.string().max(LIMITS.short),
  handle: z.string().min(1).max(LIMITS.short),
  /** The page the posts were read from: the account's page, or the site's search of it. */
  readFrom: httpUrl.optional(),
  posts: z.array(AccountPostSchema).max(LIMITS.accountPosts),
  /** Posts on that page that were left out, so the result can say what it did not look at. */
  skipped: z.object({ replies: z.number(), reposts: z.number(), short: z.number() }).optional(),
});
export type AccountPosts = z.infer<typeof AccountPostsSchema>;

export const PageInputSchema = z.object({
  kind: z.literal('page'),
  url,
  title: z.string().max(LIMITS.title),
  excerpt: z.string().max(LIMITS.excerpt).optional(),
  account: AccountPostsSchema.optional(),
  ask,
});

/** A social post (or any article-like block) extracted from under the cursor. */
export const PostInputSchema = z.object({
  kind: z.literal('post'),
  pageUrl: url,
  pageTitle: z.string().max(LIMITS.title),
  site: z.string().max(LIMITS.short),
  permalink: httpUrl.optional(),
  author: z.string().max(LIMITS.short).optional(),
  postedAt: z.string().max(LIMITS.short).optional(),
  text: z.string().min(1).max(LIMITS.text),
  images: z.array(httpUrl).max(6),
  links: z.array(httpUrl).max(12),
  /** On a reply's own page: the posts above it, which it answers (first of the conversation, then the nearest). Context, not the subject. */
  thread: z
    .array(z.object({ text: z.string().min(1).max(1000), author: z.string().max(LIMITS.short).optional(), permalink: httpUrl.optional() }))
    .max(3)
    .optional(),
  ask,
});

export const CheckInputSchema = z.discriminatedUnion('kind', [TextInputSchema, ImageInputSchema, PageInputSchema, PostInputSchema]);
export type CheckInput = z.infer<typeof CheckInputSchema>;
export type TextInput = z.infer<typeof TextInputSchema>;
export type ImageInput = z.infer<typeof ImageInputSchema>;
export type PageInput = z.infer<typeof PageInputSchema>;
export type PostInput = z.infer<typeof PostInputSchema>;

/** A job handed from the background to the side panel through storage.session. */
export const JobSchema = z.object({
  id: z.string(),
  createdAt: z.number(),
  tabId: z.number().optional(),
  /** The window whose panel should run it; other open panels ignore it. */
  windowId: z.number().optional(),
  /** The checked tab is in a private (incognito) window: the check must not be saved. */
  incognito: z.boolean().optional(),
  /**
   * Which panel the producer opened for it: the window's side panel, or the fallback `sidepanel.html`
   * popup window. A fallback window only runs jobs routed to it. Unset by producers that cannot tell.
   */
  surface: z.enum(['side', 'window']).optional(),
  /** Not a check: the panel goes to Home so the user can pick the question for this selection first. */
  pick: z.boolean().optional(),
  input: CheckInputSchema,
});
export type Job = z.infer<typeof JobSchema>;

export const SelectionInfoSchema = z.object({
  text: z.string().max(LIMITS.text),
  pageUrl: url,
  pageTitle: z.string().max(LIMITS.title),
  surrounding: z.string().max(LIMITS.surrounding).optional(),
});
export type SelectionInfo = z.infer<typeof SelectionInfoSchema>;

export const SnapshotPayloadSchema = z.object({
  url: z.string(),
  title: z.string(),
  html: z.string(),
  textLength: z.number(),
  capturedAt: z.number(),
});
export type SnapshotPayload = z.infer<typeof SnapshotPayloadSchema>;

export const MessageSchema = z.discriminatedUnion('type', [
  /** content → background: the user clicked the floating chip. */
  z.object({ type: z.literal('wys:check'), input: CheckInputSchema }),
  /** content → background: the user's settings send page triggers to the web (Google AI Mode, claude.ai, Gemini); open it in a tab. */
  z.object({ type: z.literal('wys:open-webmode'), input: CheckInputSchema }),
  /** content → background: the user clicked "▾" on the chip; open the panel on its question picker, run nothing. */
  z.object({ type: z.literal('wys:choose'), input: CheckInputSchema }),
  /** background/popup → content: give me the current selection. */
  z.object({ type: z.literal('wys:get-selection') }),
  /** popup → background: open the side panel for this window/tab. */
  z.object({ type: z.literal('wys:open-panel') }),
  /** side panel → content: where is this image on screen? */
  z.object({ type: z.literal('wys:locate-image'), srcUrl: z.string() }),
  /** background/panel → content: extract the post under the last right-click, or with `focused`, the post the page's address names. */
  z.object({ type: z.literal('wys:extract-post'), focused: z.boolean().optional() }),
  /** side panel → content: the posts on this page as they stand; with `scroll`, move down afterwards so more load. */
  z.object({ type: z.literal('wys:collect-posts'), scroll: z.boolean().optional() }),
  /** gemini-fill (on gemini.google.com) → background: the question waiting under this one-time token (lib/webTab.ts). */
  z.object({ type: z.literal('wys:claim-web-prompt'), token: z.string().max(64) }),
]);
export type Message = z.infer<typeof MessageSchema>;

/** A post as the content script found it on a page, before the panel decides whose it is. */
export const CollectedPostSchema = z.object({
  text: z.string().max(LIMITS.postText),
  postedAt: z.string().max(LIMITS.short).optional(),
  permalink: z.string().max(LIMITS.url).optional(),
  author: z.string().max(LIMITS.short).optional(),
  stats: z.string().max(LIMITS.short).optional(),
  /** What the block shows above the post's words: who reposted it, whom it answers. */
  context: z.string().max(240).optional(),
});
export type CollectedPost = z.infer<typeof CollectedPostSchema>;
/** content → side panel: the reply to `wys:collect-posts`. */
export const CollectedPostsSchema = z.object({
  pageUrl: z.string().max(LIMITS.url),
  posts: z.array(CollectedPostSchema).max(80),
  /** The page can still be moved down (it was not at its end when read). */
  more: z.boolean(),
});
export type CollectedPosts = z.infer<typeof CollectedPostsSchema>;

/** content → side panel: where an image sits on screen, for the screenshot fallback. */
export const LocateImageReplySchema = z.object({
  rect: z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() }),
  dpr: z.number().positive(),
});
export type LocateImageReply = z.infer<typeof LocateImageReplySchema>;
