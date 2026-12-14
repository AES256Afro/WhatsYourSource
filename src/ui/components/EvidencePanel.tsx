import type { CheckResult } from '@/lib/pipeline/schema';
import { domainOf, isHttpUrl } from '@/lib/util/url';
import { Label } from './common';
import { External, Shield } from './Icons';

/**
 * A calendar date with no time of day: "2024-05-01", or midnight UTC as ISO ("2024-05-01T00:00:00Z",
 * how review dates arrive). `new Date` reads these as UTC midnight, which is the evening before west
 * of Greenwich, so they are shown in UTC: the date as written.
 */
export function isDateOnly(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}(T00:00(:00(\.0+)?)?(Z|[+-]00:?00))?$/.test(s.trim());
}

/** ISO or RFC dates from the lookups, shown the way the rest of the panel shows dates. */
export function localeDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso.slice(0, 10)
    : d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric', ...(isDateOnly(iso) ? { timeZone: 'UTC' } : {}) });
}

/**
 * Published fact-checks found for this claim: deterministic, from the ClaimReview index, shown above
 * the model's verdict as a one-line strip (the verdict stays the first tinted block). Lives in a
 * polite live region because it can arrive after focus has moved on.
 */
export function FactCheckBanner({ checks }: { checks: NonNullable<CheckResult['factChecks']> }) {
  if (checks.length === 0) return null;
  const first = checks[0]!;
  const more = checks.slice(1, 4);
  return (
    <section aria-live="polite" aria-labelledby="wys-factcheck-h" className="flex flex-col gap-1 border-b border-line pb-2 text-[12px] leading-4">
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
        <h2 id="wys-factcheck-h" className="m-0 inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold tracking-[0.06em] text-ink-2 uppercase">
          <Shield size={12} /> Fact-checked
        </h2>
        <a href={first.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-w-0 items-center gap-1 text-ink no-underline">
          <span className="min-w-0">
            {first.publisher}: <span className="font-semibold">{first.rating}</span>
            {first.reviewDate ? <span className="text-ink-2"> ({localeDate(first.reviewDate)})</span> : null}
          </span>
          <External size={11} className="shrink-0 text-ink-3" />
        </a>
      </div>
      <details className="text-[11px] leading-[15px] text-ink-2">
        <summary className="cursor-pointer">{more.length > 0 ? `${more.length} more, and what was matched` : 'What was matched'}</summary>
        <div className="mt-1 flex flex-col gap-1">
          {first.claim && <span className="line-clamp-3">“{first.claim}”</span>}
          {more.length > 0 && (
            <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
              {more.map((c) => (
                <li key={c.url}>
                  <a href={c.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                    {c.publisher}: {c.rating}
                  </a>
                  {c.reviewDate ? <span> · {localeDate(c.reviewDate)}</span> : null}
                </li>
              ))}
            </ul>
          )}
          <span>From Google’s Fact Check Tools index of published fact-checks. Matches are by wording; read the check before relying on it.</span>
        </div>
      </details>
    </section>
  );
}

/**
 * The case on each side, what is left out, and what would change the verdict. Headings say what the
 * list argues for (the claim being true / false), and carry no colour: under a "Misattributed"
 * verdict a green tick on "supports the claim" would read as the opposite of the verdict.
 */
export function EvidencePanel({ result }: { result: CheckResult }) {
  const e = result.evidence;
  if (!e && !result.missingContext && !result.wouldChange) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <Label>Evidence</Label>
      <div className="wys-card flex flex-col gap-3 px-3 py-2.5">
        {e && e.for.length > 0 && <Side title="Why it could be true" items={e.for} />}
        {e && e.against.length > 0 && <Side title="Why it may not be" items={e.against} />}
        {result.missingContext && <Note title="What it leaves out">{result.missingContext}</Note>}
        {result.wouldChange && <Note title="What would change this">{result.wouldChange}</Note>}
      </div>
    </div>
  );
}

function Side({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="m-0 text-[12px] font-semibold">{title}</h3>
      <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-[12px] leading-4 text-ink-2">
        {items.slice(0, 5).map((t, i) => (
          <li key={i} className="wys-measure">
            {t}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Note({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="m-0 text-[12px] font-semibold">{title}</h3>
      <p className="wys-measure m-0 text-[12px] leading-4 text-ink-2">{children}</p>
    </div>
  );
}

/** Everything that left the browser for this check, and what stayed. */
export function WhatWasSent({ result, searchTool, snapshotSaved }: { result: CheckResult; searchTool?: string; snapshotSaved?: boolean }) {
  const i = result.input;
  const content =
    i.kind === 'text'
      ? i.text
      : i.kind === 'post'
        ? i.text
        : i.kind === 'page'
          ? i.url
          : `the image itself (${isHttpUrl(i.srcUrl) ? domainOf(i.srcUrl) : 'inline'})`;
  const also: string[] = [];
  if (i.kind === 'text' && i.surrounding) also.push(`${i.surrounding.length.toLocaleString()} characters of surrounding text`);
  if ('pageTitle' in i && i.pageTitle) also.push('the page title');
  if (i.kind === 'image' && i.nearbyText) also.push('text near the image');
  if (i.kind === 'page' && i.account?.posts.length)
    also.push(`${i.account.posts.length} post${i.account.posts.length === 1 ? '' : 's'} read from ${i.account.site} in your browser`);
  if (i.kind === 'post' && (i.links.length || i.images.length))
    also.push(
      `${i.links.length} link${i.links.length === 1 ? '' : 's'} and ${i.images.length} image address${i.images.length === 1 ? '' : 'es'} from the post`,
    );
  const lookups: string[] = [];
  if (result.pageCapture) lookups.push('page address → web.archive.org');
  if (result.originalCapture) lookups.push('original source address → web.archive.org');
  if (result.factChecks) lookups.push('claim wording → Google Fact Check Tools');
  const searchedBy = result.searchQueries.length
    ? result.provider.id === 'gemini'
      ? 'Google (Gemini grounding)'
      : result.provider.id === 'anthropic'
        ? 'Anthropic web search'
        : (searchTool ?? 'the configured search tool')
    : null;
  return (
    <details className="wys-card px-3 py-1.5 text-[12px]">
      <summary className="cursor-pointer py-1 text-ink-2">What was sent, and to whom</summary>
      <dl className="m-0 mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-ink-2">
        <dt className="font-semibold text-ink">To</dt>
        <dd className="m-0">
          {result.provider.label} ({result.provider.model})
        </dd>
        <dt className="font-semibold text-ink">Content</dt>
        <dd className="m-0 break-words whitespace-pre-line">{content}</dd>
        {'pageUrl' in i && i.pageUrl ? (
          <>
            <dt className="font-semibold text-ink">Page</dt>
            <dd className="m-0 truncate">{i.pageUrl}</dd>
          </>
        ) : null}
        {also.length > 0 && (
          <>
            <dt className="font-semibold text-ink">Also sent</dt>
            <dd className="m-0">{also.join(' · ')}</dd>
          </>
        )}
        {searchedBy && (
          <>
            <dt className="font-semibold text-ink">Searches</dt>
            <dd className="m-0">
              {result.searchQueries.join(' · ')} <span className="text-ink-3">· run by {searchedBy}</span>
            </dd>
          </>
        )}
        {lookups.length > 0 && (
          <>
            <dt className="font-semibold text-ink">Lookups</dt>
            <dd className="m-0">{lookups.join(' · ')}</dd>
          </>
        )}
        <dt className="font-semibold text-ink">Kept locally</dt>
        <dd className="m-0">{snapshotSaved ? 'this result and a copy of the page' : 'this result'}</dd>
      </dl>
    </details>
  );
}
