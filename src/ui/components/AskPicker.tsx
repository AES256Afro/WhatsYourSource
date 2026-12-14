import { useEffect, useId, useRef, useState } from 'react';
import { truncate } from '@/lib/util/url';
import {
  ACCOUNT_ASK_IDS,
  accountAskHint,
  ASK_PRESETS,
  cleanCustomQuestion,
  CUSTOM_ASK_BUTTON,
  isAccountAskId,
  MAX_CUSTOM_QUESTION,
  MAX_SAVED_QUESTIONS,
  MAX_TOPIC,
  ASK_GROUPS,
  askIdLabel,
  questionFor,
  type AccountAskId,
  type AskId,
  type AskKind,
  type PresetAskId,
} from '@/lib/pipeline/question';

/**
 * One option in the picker: a preset, one of the saved questions (by its words), "Ask your own", or
 * a question about the account whose page is open.
 */
export type AskChoice = { kind: 'preset'; id: PresetAskId } | { kind: 'saved'; text: string } | { kind: 'own' } | { kind: 'account'; id: AccountAskId };

/** The option's key in the radio group: the preset or account question id, `saved-<index>`, or `own`. */
function keyOf(choice: AskChoice, saved: readonly string[]): string {
  if (choice.kind === 'preset' || choice.kind === 'account') return choice.id;
  if (choice.kind === 'saved') {
    const i = saved.indexOf(choice.text);
    return i >= 0 ? `saved-${i}` : 'own';
  }
  return 'own';
}

function choiceOf(key: string, saved: readonly string[]): AskChoice {
  if (key.startsWith('saved-')) return { kind: 'saved', text: saved[Number(key.slice(6))] ?? '' };
  if (key === 'own') return { kind: 'own' };
  if (isAccountAskId(key as AskId)) return { kind: 'account', id: key as AccountAskId };
  return { kind: 'preset', id: key as PresetAskId };
}

/**
 * Picks the question a check asks from a dropdown: a preset, one of the user's saved questions, or new
 * words typed under "Ask your own". The owner decides what a choice means (the next check on the home screen).
 */
export function AskPicker({
  selected,
  saved,
  own,
  onSelect,
  onOwn,
  onSave,
  kind = 'text',
  account,
  topic = '',
  onTopic,
}: {
  selected: AskChoice;
  saved: readonly string[];
  /** The words under "Ask your own". */
  own: string;
  onSelect: (choice: AskChoice) => void;
  /** The words under "Ask your own" as typed, a moment after the last keystroke and on blur. */
  onOwn: (text: string) => void;
  /** When given, typed words can be kept as a saved question ("Save this question"). */
  onSave?: (text: string) => void;
  kind?: AskKind;
  /** The account whose page is open, as shown ("@name on x.com"); with it the questions about the account are offered. */
  account?: string;
  /** What "Posts about a topic" looks for. */
  topic?: string;
  onTopic?: (text: string) => void;
}) {
  const id = useId();
  // The draft is what is on screen; it is handed up shortly after typing stops, so a click on
  // "Check source" straight after typing asks what was typed.
  const [draft, setDraft] = useState(own);
  const sent = useRef(own);
  useEffect(() => {
    if (own !== sent.current) {
      sent.current = own;
      setDraft(own);
    }
  }, [own]);
  const commit = (text: string) => {
    if (text === sent.current) return;
    sent.current = text;
    onOwn(text);
  };
  useEffect(() => {
    const t = setTimeout(() => commit(draft), 300);
    return () => clearTimeout(t);
  }, [draft]); // eslint-disable-line react-hooks/exhaustive-deps -- only the draft restarts the timer

  const current = keyOf(selected, saved);

  const box = useRef<HTMLTextAreaElement>(null);
  // Picking "Ask your own" puts the cursor in its box, once the box exists.
  const focusWanted = useRef(false);
  useEffect(() => {
    if (current === 'own' && focusWanted.current) {
      focusWanted.current = false;
      box.current?.focus();
    }
  }, [current]);
  const topicBox = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (current === 'account-topic' && focusWanted.current) {
      focusWanted.current = false;
      topicBox.current?.focus();
    }
  }, [current]);
  const select = (key: string) => {
    focusWanted.current = key === 'own' || key === 'account-topic';
    if (key !== current) onSelect(choiceOf(key, saved));
  };

  const typed = cleanCustomQuestion(draft);
  const alreadySaved = !!typed && saved.includes(typed);
  const full = saved.length >= MAX_SAVED_QUESTIONS;

  return (
    <div className="flex flex-col gap-1.5">
      {/* A dropdown, not a row of buttons: nine presets and up to eight saved questions do not fit a narrow panel. */}
      <select id={`${id}-pick`} aria-label="Question to ask" className="wys-input h-8 text-[13px]" value={current} onChange={(e) => select(e.target.value)}>
        {ASK_GROUPS.map((g) => (
          <optgroup key={g.label} label={g.label}>
            {g.ids.map((k) => (
              <option key={k} value={k}>
                {askIdLabel(k)}
              </option>
            ))}
          </optgroup>
        ))}
        {account && (
          <optgroup label="About this account">
            {ACCOUNT_ASK_IDS.map((k) => (
              <option key={k} value={k}>
                {askIdLabel(k)}
                {k === 'account-topic' ? '…' : ''}
              </option>
            ))}
          </optgroup>
        )}
        <optgroup label="Your questions">
          {saved.map((q, i) => (
            <option key={`saved-${i}`} value={`saved-${i}`}>
              {truncate(q, 60)}
            </option>
          ))}
          <option value="own">{CUSTOM_ASK_BUTTON}…</option>
        </optgroup>
      </select>
      {current === 'own' ? (
        <>
          <label htmlFor={`${id}-custom`} className="wys-sr-only">
            Your question
          </label>
          <textarea
            ref={box}
            id={`${id}-custom`}
            className="wys-input h-16 resize-none py-2 text-[12px]"
            value={draft}
            maxLength={MAX_CUSTOM_QUESTION}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => commit(draft)}
            placeholder="e.g. Who is behind this, and who pays for it?"
          />
          <span className="flex gap-2 text-[11px] leading-[15px] text-ink-2">
            <span className="grow">
              {draft.trim()
                ? 'Asked in your words. The answer still comes with a verdict and the original source.'
                : `Type a question. Until you do, checks use ${askIdLabel('factcheck')}.`}
            </span>
            <span className="shrink-0 tabular-nums">
              {draft.length}/{MAX_CUSTOM_QUESTION}
            </span>
          </span>
          {onSave && typed && !alreadySaved && (
            <span className="flex flex-wrap items-center gap-2 text-[11px] leading-[15px] text-ink-2">
              <button
                type="button"
                className="wys-btn h-7 px-2 text-[12px]"
                disabled={full}
                onClick={() => {
                  commit(draft);
                  onSave(typed);
                }}
              >
                Save this question
              </button>
              <span>
                {full
                  ? `You have ${MAX_SAVED_QUESTIONS} saved questions, the most there can be. Remove one in Settings to save this one.`
                  : 'Saved questions appear on the right-click menu and here.'}
              </span>
            </span>
          )}
        </>
      ) : selected.kind === 'account' ? (
        <>
          {selected.id === 'account-topic' && (
            <>
              <label htmlFor={`${id}-topic`} className="wys-label">
                Topic
              </label>
              <input
                ref={topicBox}
                id={`${id}-topic`}
                className="wys-input h-8 text-[13px]"
                value={topic}
                maxLength={MAX_TOPIC}
                onChange={(e) => onTopic?.(e.target.value)}
                placeholder="e.g. rent control"
              />
            </>
          )}
          <span className="text-[12px] leading-4 text-ink-2 wrap-anywhere">
            {accountAskHint(selected.id)}. About {account}; not a fact-check.
          </span>
        </>
      ) : selected.kind === 'saved' ? (
        <span className="text-[12px] leading-4 text-ink-2 wrap-anywhere">Asks your saved question: “{selected.text}”</span>
      ) : selected.kind === 'preset' ? (
        <span className="text-[12px] leading-4 text-ink-2" title={`Asks: “${questionFor({ id: selected.id }, kind)}”`}>
          {ASK_PRESETS[selected.id].hint}.
        </span>
      ) : null}
    </div>
  );
}
