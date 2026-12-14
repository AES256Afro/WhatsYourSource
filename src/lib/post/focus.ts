import { browser } from 'wxt/browser';
import { PostInputSchema, type CheckInput } from '../messaging/protocol';
import { isAccountAskId, normalizeAsk } from '../pipeline/question';
import { getTargetTab } from '../tabs';
import { postKeyOf } from './extract';

/** The page is read at once; a tab that has not answered by now is checked as a page. */
const FOCUS_BUDGET_MS = 1500;

/**
 * A check of "this page" on one post's own page (x.com/B/status/2) is a check of that post: the
 * page shows the conversation above it too, and a URL alone sends the model to the thread's first
 * post. The post is read from the tab, with the posts it answers as context. Anything else, a
 * question about the account, or a tab that does not show that post, stays as it was.
 */
export async function focusPostOfPage(input: CheckInput, tabId?: number): Promise<CheckInput> {
  if (input.kind !== 'page' || input.account) return input;
  const key = postKeyOf(input.url);
  if (!key) return input;
  if (input.ask && isAccountAskId(normalizeAsk(input.ask).id)) return input;
  try {
    const tab = tabId != null ? await browser.tabs.get(tabId) : await getTargetTab();
    if (tab?.id == null || postKeyOf(tab.url) !== key) return input;
    const reply: unknown = await Promise.race([
      browser.tabs.sendMessage(tab.id, { type: 'wys:extract-post', focused: true }),
      new Promise((resolve) => setTimeout(() => resolve(null), FOCUS_BUDGET_MS)),
    ]);
    const parsed = PostInputSchema.safeParse(reply);
    if (!parsed.success || postKeyOf(parsed.data.permalink) !== key) return input;
    // The question is the user's, never the page's.
    return { ...parsed.data, ask: input.ask };
  } catch {
    return input; // no content script on the page, or the tab is gone
  }
}
