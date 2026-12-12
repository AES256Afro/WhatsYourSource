import { isWebCheck, type HistoryEntry } from '@/lib/history/db';
import { isDirectQuestion } from '@/lib/messaging/limits';
import { askLabel, normalizeAsk } from '@/lib/pipeline/question';
import { webModeName } from '@/lib/webMode';
import { Pill, toneForVerdict } from './common';
import { Camera, Globe, Image, Lines, Post, Search } from './Icons';

/** One History row in a list. Its own module so the home screen's recent list does not pull in the History view. */
export function HistoryRow({ check: c, onOpen, compact }: { check: HistoryEntry; onOpen: () => void; compact?: boolean }) {
  const input = isWebCheck(c) ? c.input : c.result.input;
  // A question the user asked directly is not quoted text from somewhere: no quote marks, its own pill.
  const question = isDirectQuestion(input);
  const Icon = question ? Search : c.kind === 'text' ? Lines : c.kind === 'image' ? Image : c.kind === 'post' ? Post : Globe;
  const time = new Date(c.createdAt);
  // Two checks of the same text differ by what was asked; a fact-check is the unmarked case.
  const asked = question ? 'Question' : normalizeAsk(input.ask).id === 'factcheck' ? '' : askLabel(input.ask);
  // A web check's answer is on the site it opened; the row says where instead of a verdict.
  const summary = isWebCheck(c) ? `Opened in ${webModeName(c.variant)}. The answer is on that site.` : c.result.verdict.summary;
  return (
    <button className={`wys-card flex items-start gap-2.5 px-3 py-2.5 text-left hover:bg-surface ${compact ? 'border-0 px-2' : ''}`} onClick={onOpen}>
      {!compact && (
        <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg bg-surface-2 text-ink-2">
          <Icon size={15} />
        </span>
      )}
      <span className="flex min-w-0 grow flex-col gap-[3px]">
        <span className="truncate text-[13px] leading-[18px] font-medium">{c.kind === 'text' && !question ? `“${c.title}”` : c.title}</span>
        {!compact && summary && <span className="line-clamp-1 text-[12px] leading-4 text-ink-2">{summary}</span>}
        <span className="flex items-center gap-1.5 text-[11px] text-ink-2">
          {isWebCheck(c) ? (
            <Pill tone="muted" className="px-[7px] py-px">
              On the web
            </Pill>
          ) : (
            <Pill tone={toneForVerdict(c.verdictKind)} className="px-[7px] py-px">
              {c.verdictLabel}
            </Pill>
          )}
          {asked && <span className="wys-pill shrink-0 border border-line-strong px-[7px] py-px text-ink-2">{asked}</span>}
          <span className="truncate">{[time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), c.site].filter(Boolean).join(' · ')}</span>
          {!isWebCheck(c) && c.hasSnapshot && (
            <>
              <Camera size={12} className="shrink-0" />
              <span className="wys-sr-only">Has a saved page</span>
            </>
          )}
        </span>
      </span>
    </button>
  );
}
