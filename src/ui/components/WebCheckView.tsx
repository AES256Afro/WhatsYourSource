import { useState, type RefObject } from 'react';
import type { StoredWebCheck } from '@/lib/history/db';
import { isDirectQuestion, type CheckInput } from '@/lib/messaging/protocol';
import { askLabel, questionFor } from '@/lib/pipeline/question';
import { providerRunLabel } from '@/lib/providers/labels';
import { LLM_PROVIDER_IDS, providerOrder, providerReady, type ProviderId, type Settings } from '@/lib/storage/settings';
import { webModeName, webModeSite } from '@/lib/webMode';
import { openWebFromPage } from '../webOpen';
import { Label, Pill } from './common';
import { External, Refresh, Trash } from './Icons';
import { InputCard } from './InputCard';

/**
 * A check opened on the web, from History: what was checked, the question, where it went. The answer
 * stays on that site, so the actions are to open it again or to run it here with a key, and the note
 * is where the user can keep the answer or its link.
 */
export function WebCheckView({
  web,
  titleRef,
  note,
  onNoteChange,
  onNoteBlur,
  onDelete,
  onRunWith,
  settings,
  actionError,
}: {
  web: StoredWebCheck;
  titleRef: RefObject<HTMLHeadingElement | null>;
  note: string;
  onNoteChange: (note: string) => void;
  onNoteBlur: () => void;
  onDelete: () => void;
  onRunWith?: (input: CheckInput, provider: ProviderId) => void;
  settings?: Settings;
  actionError: string | null;
}) {
  const [opened, setOpened] = useState<{ ok: boolean; note: string } | null>(null);
  const question = isDirectQuestion(web.input);
  const place = webModeName(web.variant);
  // The default provider when it is set up, else any that is: web mode as the default must not hide a key the user has.
  const ready = settings ? [...providerOrder(settings), ...LLM_PROVIDER_IDS].find((id) => id !== 'webmode' && providerReady(settings, id)) : undefined;
  // Nothing new goes into History: this check is already here.
  const openAgain = async () => setOpened(await openWebFromPage(web.input, web.variant, undefined, { quoteMax: settings?.webmodeQuoteMax }));

  return (
    <div className="flex h-full flex-col">
      <div className="flex min-h-0 grow flex-col gap-3 overflow-y-auto p-3.5">
        <div className="flex items-center gap-2">
          <Pill tone="muted">On the web</Pill>
          <span className="text-[12px] text-ink-2">Opened {new Date(web.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
        </div>
        {/* For screen readers and focus only: the checked content is shown in full just below. */}
        <h1 ref={titleRef} tabIndex={-1} className="wys-sr-only">
          {web.kind === 'text' && !question ? `“${web.title}”` : web.title}
        </h1>
        <p className="m-0 text-[13px] leading-[18px] text-ink-2">
          {web.copied ? 'Gemini opened with the question copied for you to paste.' : `Opened in ${place}.`} The answer is on {webModeSite(web.variant)} and was
          not saved here. To keep it with this check, paste it or its link into your note.
        </p>
        <InputCard input={web.input} />
        {!question && (
          <div className="flex flex-col gap-1">
            <Label>Question asked</Label>
            <p className="m-0 text-[13px] leading-[18px]">
              <span className="font-semibold">{askLabel(web.input.ask)}:</span> {questionFor(web.input.ask, web.input.kind)}
            </p>
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap gap-2">
            <button className="wys-btn wys-btn-primary grow" onClick={() => void openAgain()}>
              Open again in {place} <External size={13} />
            </button>
            {ready && settings && onRunWith && (
              <button className="wys-btn grow" onClick={() => onRunWith(web.input, ready)}>
                <Refresh size={14} /> Check with {providerRunLabel(ready, settings)}
              </button>
            )}
          </div>
          <p role="status" className={`m-0 text-[12px] leading-4 ${opened && !opened.ok ? 'text-bad' : 'text-ink-2'}`}>
            {opened?.note ?? ''}
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label>Your note</Label>
          <label htmlFor="wys-note" className="wys-sr-only">
            Your note
          </label>
          <textarea
            id="wys-note"
            className="wys-input h-24 resize-y py-2"
            placeholder="Paste the answer or a link to it…"
            value={note}
            onChange={(e) => onNoteChange(e.target.value)}
            onBlur={onNoteBlur}
          />
        </div>
      </div>
      {actionError && (
        <p role="alert" className="m-0 border-t border-line px-3.5 py-1.5 text-[11px] text-bad">
          {actionError}
        </p>
      )}
      <div className="flex shrink-0 justify-end gap-2 border-t border-line bg-paper px-3.5 py-2.5">
        <button className="wys-btn text-bad" onClick={onDelete}>
          <Trash size={15} /> Delete
        </button>
      </div>
    </div>
  );
}
