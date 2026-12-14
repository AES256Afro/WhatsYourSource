import { skippedSummary } from '@/lib/account/account';
import type { CheckInput } from '@/lib/messaging/protocol';
import type { CheckResult, FoundPost } from '@/lib/pipeline/schema';
import { Count, Label, TextAction } from './common';
import { External } from './Icons';

/** A post's time as the page gave it (often an ISO stamp) in the reader's own format; anything else as written. */
function postDate(raw: string | undefined): string {
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}T/.test(raw)) {
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
  }
  return raw;
}

/**
 * The answer to a question about an account: its posts, each with a way to open it and to
 * fact-check it. A post the extension read on the site is shown in the site's words; one the model
 * found by search says so, and can be opened only if the search retrieved its page.
 */
export function FoundPosts({ result, onCheckPost }: { result: CheckResult; onCheckPost?: (input: CheckInput) => void }) {
  const posts = result.posts ?? [];
  const page = result.input.kind === 'page' ? result.input : null;
  const account = page?.account;
  const check = (p: FoundPost): CheckInput | null =>
    page && account
      ? {
          kind: 'post',
          pageUrl: page.url,
          pageTitle: page.title,
          site: account.site,
          permalink: p.url,
          author: `@${account.handle}`,
          postedAt: p.date,
          text: p.text,
          images: [],
          links: [],
          ask: { id: 'factcheck' },
        }
      : null;
  const left = skippedSummary(account?.skipped);
  return (
    <div className="flex flex-col gap-1.5">
      <Label>
        Posts <Count n={posts.length} />
      </Label>
      {posts.length === 0 ? (
        <p className="wys-card m-0 px-3 py-2.5 text-[12px] leading-4 text-ink-2">No posts were found for this question.</p>
      ) : (
        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {posts.map((p, i) => {
            const input = p.read ? check(p) : null;
            const meta = [postDate(p.date), p.read ? '' : 'Found by search; wording not confirmed'].filter(Boolean).join(' · ');
            return (
              <li key={i} className="wys-card flex flex-col gap-1.5 px-3 py-2.5">
                {meta && <span className="text-[11px] leading-[15px] text-ink-2">{meta}</span>}
                <p dir="auto" className="m-0 line-clamp-6 text-[13px] leading-[18px] wrap-anywhere">
                  {p.text}
                </p>
                {p.note && <span className="text-[12px] leading-4 text-ink-2">{p.note}</span>}
                {(p.url || (input && onCheckPost)) && (
                  <div className="flex flex-wrap items-center gap-x-3.5">
                    {p.url && (
                      <a
                        href={p.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[12px] font-semibold no-underline"
                      >
                        Open post <External size={12} />
                      </a>
                    )}
                    {input && onCheckPost && <TextAction onClick={() => onCheckPost(input)}>Fact-check this post</TextAction>}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {account && (
        <p className="m-0 text-[11px] leading-[15px] text-ink-2">
          {account.posts.length
            ? `Read ${account.posts.length} post${account.posts.length === 1 ? '' : 's'} by @${account.handle} on ${account.site}.`
            : `No posts could be read on ${account.site}, so this answer rests on web search alone.`}
          {left ? ` Left out: ${left}.` : ''}
        </p>
      )}
    </div>
  );
}
