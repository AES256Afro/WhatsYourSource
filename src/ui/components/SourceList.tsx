import { useState } from 'react';
import { browser } from 'wxt/browser';
import type { Credibility } from '@/lib/lookups';
import { ratingFor } from '@/lib/lookups/credibility';
import type { Source } from '@/lib/pipeline/schema';
import { Count, Label, TextAction } from './common';
import { Check, Copy, External, Shield } from './Icons';

const PERENNIAL_URL = 'https://en.wikipedia.org/wiki/Wikipedia:Reliable_sources/Perennial_sources';
const CC_BY_SA_URL = 'https://creativecommons.org/licenses/by-sa/4.0/';

export function SourceList({
  sources,
  right,
  credibility,
  notes,
}: {
  sources: Source[];
  right?: React.ReactNode;
  credibility?: Record<string, Credibility>;
  notes?: string[];
}) {
  if (sources.length === 0) return null;
  const verified = sources.filter((x) => x.verified);
  const openAll = () => {
    if (verified.length > 5 && !confirm(`Open ${verified.length} sources in new tabs?`)) return;
    for (const s of verified) void browser.tabs.create({ url: s.url, active: false });
  };
  return (
    <div className="flex flex-col gap-1.5">
      <Label
        id="wys-sources"
        right={
          <span className="flex items-center gap-3">
            {right}
            {verified.length > 1 && (
              <TextAction onClick={openAll}>
                <span className="whitespace-nowrap">
                  Open all {verified.length} <span aria-hidden="true">↗</span>
                </span>
              </TextAction>
            )}
          </span>
        }
      >
        Sources <Count n={sources.length} />
      </Label>
      {notes?.map((n) => (
        <p key={n} className="m-0 text-[11px] leading-[15px] text-ink-2">
          {n}
        </p>
      ))}
      {sources.map((s) => (
        <SourceRow key={s.id} source={s} rating={ratingFor(credibility, s)} />
      ))}
      {credibility && Object.keys(credibility).length > 0 && (
        <p className="m-0 text-[11px] leading-[15px] text-ink-2">
          Outlet ratings are Wikipedia editors’ consensus on the outlet as a whole, not a verdict on these pages. Adapted from{' '}
          <a href={PERENNIAL_URL} target="_blank" rel="noopener noreferrer">
            Wikipedia: Reliable sources/Perennial sources
          </a>
          , licensed{' '}
          <a href={CC_BY_SA_URL} target="_blank" rel="noopener noreferrer">
            CC BY-SA 4.0
          </a>
          .
        </p>
      )}
    </div>
  );
}

/** Pill text: short enough to sit beside the domain at 320 px; the full Wikipedia wording is in the tooltip. */
const RATING_SHORT: Record<Credibility['status'], string> = {
  reliable: 'Reliable',
  'no-consensus': 'No consensus',
  mixed: 'Depends',
  unreliable: 'Unreliable',
  deprecated: 'Deprecated',
  blacklisted: 'Blacklisted',
};

/**
 * Outlet ratings are outlined, never filled in the verdict tones: "Reliable" beside a source must not read as the
 * claim status "Supported" a few rows up. Only the warnings keep a colour.
 */
const RATING_TONE: Record<Credibility['status'], string> = {
  reliable: 'border border-line-strong text-ink-2',
  'no-consensus': 'border border-line-strong text-ink-2',
  mixed: 'border border-line-strong text-ink-2',
  unreliable: 'border border-warn-line text-warn',
  deprecated: 'border border-bad-line text-bad',
  blacklisted: 'border border-bad-line text-bad',
};

function RatingPill({ rating }: { rating: Credibility }) {
  return (
    <span
      className={`wys-pill shrink-0 gap-1 px-1.5 py-0 text-[11px] ${RATING_TONE[rating.status]}`}
      title={`Wikipedia: ${rating.name} is rated "${rating.statusLabel}" by editors' consensus. ${rating.summary}`}
    >
      {rating.status === 'reliable' && <Shield size={11} className="shrink-0" />}
      {RATING_SHORT[rating.status]}
    </span>
  );
}

function SourceRow({ source: s, rating }: { source: Source; rating?: Credibility }) {
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(s.url);
      setCopied('yes');
    } catch {
      setCopied('no');
    }
    setTimeout(() => setCopied(null), 2000);
  };
  const cls = `flex items-start gap-2.5 rounded-xl border px-3 py-2.5 no-underline ${s.verified ? 'border-line bg-paper hover:bg-surface' : 'border-dashed border-line-strong bg-paper'}`;
  const number = (
    <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-md bg-accent-soft text-[11px] font-bold text-accent">{s.id}</span>
  );
  if (s.verified) {
    return (
      <a id={`src-${s.id}`} href={s.url} target="_blank" rel="noopener noreferrer" className={cls}>
        {number}
        <span className="flex min-w-0 grow flex-col gap-px">
          <span className="line-clamp-2 text-[13px] leading-[18px] font-medium text-ink">{s.title || s.domain}</span>
          <span className="flex flex-wrap items-center gap-1.5 text-[12px] text-ink-2">
            <span>
              {s.domain}
              {s.date ? ` · ${s.date}` : ''}
            </span>
            {rating && <RatingPill rating={rating} />}
          </span>
        </span>
        <External size={14} className="mt-[3px] shrink-0 text-ink-3" />
      </a>
    );
  }
  // The model named this page but the search machinery never returned it: show the address as text, never a live link.
  return (
    <div
      id={`src-${s.id}`}
      tabIndex={-1}
      className={`${cls} outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-paper`}
    >
      {number}
      <span className="flex min-w-0 grow flex-col gap-px">
        <span className="line-clamp-2 text-[13px] leading-[18px] font-medium text-ink">{s.title || s.domain}</span>
        <span className="flex flex-wrap items-center gap-1.5 text-[12px] text-ink-2">
          <span className="truncate" title={s.url}>
            {s.url}
          </span>
          {rating && <RatingPill rating={rating} />}
        </span>
        <span className="text-[11px] leading-[15px] text-ink-2">
          Cited by the model but not returned by the search, so it is not linked. Copy it to check yourself.
        </span>
      </span>
      <button type="button" className="wys-icon-btn h-8 w-8 shrink-0" aria-label={`Copy address of source ${s.id}`} onClick={() => void copy()}>
        {copied === 'yes' ? <Check size={14} /> : <Copy size={14} />}
      </button>
      <span role="status" className="wys-sr-only">
        {copied === 'yes' ? 'Copied' : copied === 'no' ? 'Couldn’t copy' : ''}
      </span>
    </div>
  );
}
