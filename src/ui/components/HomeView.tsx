import { useEffect, useMemo, useRef, useState } from 'react';
import { accountFromUrl } from '@/lib/account/account';
import type { CheckInput } from '@/lib/messaging/protocol';
import { PROVIDER_LABELS, providerRunLabel } from '@/lib/providers/registry';
import { defaultAsk, providerReady, type Settings } from '@/lib/storage/settings';
import { useShortcutLabel } from '../hooks/useShortcutLabel';
import { useTargetSelection } from '../hooks/useTargetSelection';
import { domainOf, truncate } from '@/lib/util/url';
import { webModeName } from '@/lib/webMode';
import { askIdLabel, cleanTopic, isAccountAskId, MAX_SAVED_QUESTIONS, normalizeAsk, type Ask, type AskId } from '@/lib/pipeline/question';
import { AccountCard, type AccountHold } from './AccountCard';
import { AskModelBox } from './AskModelBox';
import { AskPicker, type AskChoice } from './AskPicker';
import { Label, ProviderBadge, TextAction } from './common';
import { ChevronRight, External, Globe, Image, Logo } from './Icons';
import { pastedImage, readImageFile } from '../imageFile';

/** Which saved question, which typed words and which topic the home view had, kept while the panel page stays open. */
const homeMemory: { choice: AskChoice | null; own: string; topic: string } = { choice: null, own: '', topic: '' };
function remember(patch: Partial<typeof homeMemory>) {
  Object.assign(homeMemory, patch);
}

export function HomeView({
  settings,
  onCheck,
  onWebMode,
  onSettings,
  onAskChange,
  picked: pickedHere,
  onPick,
  recent,
  focusQuestion = false,
}: {
  settings: Settings;
  onCheck: (input: CheckInput) => void;
  onWebMode: (input: CheckInput) => void;
  onSettings: () => void;
  /** Save a question to the list, or make a question the default for every way of starting a check. */
  onAskChange: (patch: Partial<Settings['ask']>) => void;
  /** The question picked here for checks started from this panel; null follows the default. */
  picked: AskId | null;
  onPick: (id: AskId | null) => void;
  recent?: React.ReactNode;
  /** Opened from the chip's "▾": land on the question dropdown, not the first button. */
  focusQuestion?: boolean;
}) {
  const { tab, selection } = useTargetSelection(true);
  const [pasted, setPasted] = useState('');
  const [imageNote, setImageNote] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const shortcut = useShortcutLabel();
  // Arriving here (New check, Finish setup, Escape) must not drop keyboard focus on <body>.
  const landing = useRef<HTMLElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focusQuestion) pickerRef.current?.querySelector<HTMLElement>('select')?.focus();
    else landing.current?.focus();
  }, [selection !== null]); // eslint-disable-line react-hooks/exhaustive-deps -- once the selection state is known

  // The question for checks started here. It starts as the default and can differ from it: picking
  // "Timeline" for one post must not quietly change what the chip and the shortcut ask.
  // Until the user picks here, it follows the default, including a change made in the popup or Settings.
  // The panel keeps only a question id for the pick (`picked`); which saved question, and the words
  // under "Ask your own", are kept here (and in `homeMemory`, so they outlive this view).
  const saved = settings.ask.saved;
  const [localChoice, setLocalChoiceState] = useState<AskChoice | null>(homeMemory.choice);
  const setLocalChoice = (c: AskChoice | null) => {
    remember({ choice: c });
    setLocalChoiceState(c);
  };
  const [ownText, setOwnTextState] = useState(
    () => homeMemory.own || (settings.ask.default === 'custom' && !saved.includes(settings.ask.custom) ? settings.ask.custom : ''),
  );
  const setOwnText = (t: string) => {
    remember({ own: t });
    setOwnTextState(t);
  };
  // A question saved from here counts as saved before the new list comes back from storage.
  const [justSaved, setJustSaved] = useState('');
  // The account the tab's page belongs to, if any: its questions are offered only then. The tab the
  // account card opened to read posts counts as that account's too, whatever page it shows.
  const [held, setHeld] = useState<AccountHold | null>(null);
  const onPage = useMemo(() => accountFromUrl(tab?.url), [tab?.url]);
  const account = onPage ?? (held && (held.tabId === null || held.tabId === tab?.id) ? held.account : null);
  const [topic, setTopicState] = useState(homeMemory.topic);
  const setTopic = (t: string) => {
    remember({ topic: t });
    setTopicState(t);
  };

  const defaultChoice: AskChoice =
    settings.ask.default === 'custom'
      ? saved.includes(settings.ask.custom)
        ? { kind: 'saved', text: settings.ask.custom }
        : { kind: 'own' }
      : // The settings never keep an account question as the default (see normalizeAskSettings).
        { kind: 'preset', id: isAccountAskId(settings.ask.default) ? 'factcheck' : settings.ask.default };
  const choice: AskChoice =
    pickedHere === null
      ? defaultChoice
      : isAccountAskId(pickedHere)
        ? // On a page that is no account's, the pick has nothing to ask about.
          account
          ? { kind: 'account', id: pickedHere }
          : defaultChoice
        : pickedHere !== 'custom'
          ? { kind: 'preset', id: pickedHere }
          : localChoice?.kind === 'saved' && (saved.includes(localChoice.text) || localChoice.text === justSaved)
            ? localChoice
            : { kind: 'own' };
  const ask: Ask =
    choice.kind === 'preset'
      ? { id: choice.id }
      : choice.kind === 'account'
        ? { id: choice.id, ...(choice.id === 'account-topic' ? { topic: cleanTopic(topic) } : {}) }
        : choice.kind === 'saved'
          ? { id: 'custom', custom: choice.text }
          : normalizeAsk({ id: 'custom', custom: choice === defaultChoice && !ownText ? settings.ask.custom : ownText });
  // What the default really asks: a custom default with no words falls back to Fact-check.
  const effectiveDefault = defaultAsk(settings);
  const sameAsk = (a: Ask, b: Ask) => a.id === b.id && (a.id !== 'custom' || a.custom === b.custom);
  /** A question's name inside a sentence. */
  const nameOf = (a: Ask) => (a.id === 'custom' ? `“${truncate(a.custom ?? '', 40)}”` : askIdLabel(a.id));
  /** Shown for a few seconds after "Always ask X", with the way back. */
  const [madeDefault, setMadeDefault] = useState<{ now: Ask; was: Settings['ask'] } | null>(null);
  const focusChecked = () =>
    // The line that held the action is gone; keep keyboard focus on the choice it applied to.
    setTimeout(() => pickerRef.current?.querySelector<HTMLElement>('select')?.focus(), 0);
  const makeDefault = (next: Ask) => {
    const was = settings.ask;
    onAskChange(next.id === 'custom' ? { default: 'custom', custom: next.custom ?? '' } : { default: next.id });
    onPick(null);
    setLocalChoice(null);
    setMadeDefault(sameAsk(next, effectiveDefault) ? null : { now: next, was });
    focusChecked();
  };
  const undoDefault = (was: Settings['ask']) => {
    onAskChange(was);
    onPick(null);
    setLocalChoice(null);
    setMadeDefault(null);
    focusChecked();
  };
  useEffect(() => {
    if (!madeDefault) return;
    const t = setTimeout(() => setMadeDefault(null), 6000);
    return () => clearTimeout(t);
  }, [madeDefault]);
  const pickable = !(choice.kind === 'own' && ask.id !== 'custom'); // "Ask your own" with nothing typed yet
  const webmode = settings.defaultProvider === 'webmode';
  const webName = webModeName(settings.webmodeVariant);
  const ready = providerReady(settings);
  const providerLabel = ready ? providerRunLabel(settings.defaultProvider, settings) : `${PROVIDER_LABELS[settings.defaultProvider]} · no key set`;

  const pageInput: CheckInput | null = tab?.url && /^https?:/i.test(tab.url) ? { kind: 'page', url: tab.url, title: tab.title } : null;

  /** With web mode as the default, every check leaves for a new tab; say so instead of changing nothing. */
  const run = (bare: CheckInput) => {
    const input = { ...bare, ask };
    if (webmode) onWebMode(input);
    else onCheck(input);
  };

  /** A question asked directly: the question is both the text and the ask, whatever the picker shows. */
  const askModel = (text: string) => {
    const input: CheckInput = { kind: 'text', text, pageUrl: '', pageTitle: '', question: true, ask: { id: 'custom', custom: text } };
    if (webmode) onWebMode(input);
    else onCheck(input);
  };

  /** A pasted or chosen image. Web mode cannot take one: the bytes would have to go into a link. */
  const checkImageFile = (file: File) => {
    if (webmode) {
      setImageNote(`${webName} can’t take an image from here. Right-click it on a page instead, or set up a model in Settings.`);
      return;
    }
    setImageNote(null);
    readImageFile(file).then(
      (input) => run(input),
      (e: unknown) => setImageNote(e instanceof Error ? e.message : String(e)),
    );
  };

  const submitPasted = () => {
    const t = pasted.trim();
    if (!t) return;
    if (/^https?:\/\/\S+$/i.test(t)) run({ kind: 'page', url: t, title: '' });
    else run({ kind: 'text', text: t, pageUrl: '', pageTitle: '' });
  };

  return (
    <div className="flex flex-col gap-3.5 p-3.5">
      <div className="flex items-center gap-2">
        <span className="min-w-0">
          <ProviderBadge label={providerLabel} />
        </span>
        <span className="grow" />
        <TextAction onClick={onSettings}>{ready ? 'Change' : 'Set up'}</TextAction>
      </div>

      <div ref={pickerRef} className="flex flex-col gap-1.5">
        <Label>Question</Label>
        <AskPicker
          selected={choice}
          saved={saved}
          own={ownText}
          onSelect={(c) => {
            setMadeDefault(null);
            setLocalChoice(c.kind === 'preset' || c.kind === 'account' ? null : c);
            onPick(c.kind === 'preset' || c.kind === 'account' ? c.id : 'custom');
          }}
          account={account ? `@${account.handle} on ${account.siteName}` : undefined}
          topic={topic}
          onTopic={setTopic}
          onOwn={setOwnText}
          onSave={(text) => {
            if (saved.length >= MAX_SAVED_QUESTIONS || saved.includes(text)) return;
            onAskChange({ saved: [...saved, text] });
            setJustSaved(text);
            setOwnText('');
            setLocalChoice({ kind: 'saved', text });
            onPick('custom');
          }}
          kind={selection ? 'text' : 'page'}
        />
        {/* A question about an account needs an account's page, so it is never offered as the default. */}
        {pickable && choice.kind !== 'account' && !sameAsk(ask, effectiveDefault) && (
          <span className="text-[11px] leading-[15px] text-ink-2 wrap-anywhere">
            Only for checks you start in this panel. Highlighting, the shortcut and the address bar still ask {nameOf(effectiveDefault)}.{' '}
            <TextAction onClick={() => makeDefault(ask)}>Always ask {nameOf(ask)}</TextAction>
          </span>
        )}
        <span role="status" className="text-[11px] leading-[15px] text-ink-2 wrap-anywhere empty:hidden">
          {madeDefault && (
            <>
              {`${madeDefault.now.id === 'custom' ? nameOf(madeDefault.now) : askIdLabel(madeDefault.now.id)} is now the default for highlighting, the shortcut and the address bar.`}{' '}
              <TextAction onClick={() => undoDefault(madeDefault.was)}>Undo</TextAction>
            </>
          )}
        </span>
      </div>

      {choice.kind === 'account' && account ? (
        <AccountCard
          account={account}
          ask={ask}
          tab={tab}
          providerLabel={providerLabel}
          ready={ready}
          webName={webmode ? webName : undefined}
          onRun={(input) => (webmode ? onWebMode(input) : onCheck(input))}
          onSettings={onSettings}
          onHold={setHeld}
          buttonRef={landing as React.RefObject<HTMLButtonElement>}
        />
      ) : selection ? (
        <div className="flex flex-col gap-2 rounded-xl border border-accent-line bg-accent-wash p-3">
          <Label right={<span className="text-[12px] text-ink-2">{domainOf(selection.pageUrl)}</span>}>
            <span className="text-accent">Selected on this page</span>
          </Label>
          <p dir="auto" className="m-0 line-clamp-3 text-[13px] leading-[18px] wrap-anywhere">
            “{selection.text}”
          </p>
          {!webmode && ready && (
            <span className="text-[11px] leading-[15px] text-ink-2">
              Sends the selection{selection.surrounding ? `, ${selection.surrounding.length.toLocaleString()} characters around it` : ''} and the page address
              to {providerLabel}.
            </span>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              ref={landing as React.RefObject<HTMLButtonElement>}
              className="wys-btn wys-btn-primary grow"
              onClick={() => run({ kind: 'text', ...selection })}
            >
              {webmode ? (
                <>
                  Open in {webName} <External size={14} />
                </>
              ) : (
                <>
                  <Logo size={16} /> Check source
                </>
              )}
            </button>
            {!webmode && (
              <button
                className="wys-btn"
                title={`Open in ${webName} (new tab)`}
                aria-label={`Open in ${webName}`}
                onClick={() => onWebMode({ kind: 'text', ...selection, ask })}
              >
                <Globe size={15} /> {webName} <External size={13} />
              </button>
            )}
          </div>
        </div>
      ) : (
        <div
          ref={landing as React.RefObject<HTMLDivElement>}
          tabIndex={-1}
          className="rounded-xl border border-dashed border-line-strong p-3 text-[12px] leading-4 text-ink-2 outline-none"
        >
          {settings.privacy.chip ? (
            <>
              Highlight text on the page and a <strong className="text-ink">Check source</strong> chip appears
              {shortcut ? (
                <>
                  {' '}
                  or press <kbd className="rounded bg-surface-2 px-1 font-semibold text-ink">{shortcut}</kbd>
                </>
              ) : null}
              .
            </>
          ) : (
            <>
              Highlight text on the page, then{' '}
              {shortcut ? (
                <>
                  press <kbd className="rounded bg-surface-2 px-1 font-semibold text-ink">{shortcut}</kbd> or right-click it
                </>
              ) : (
                'right-click it'
              )}
              . The <strong className="text-ink">Check source</strong> chip is off in Settings.
            </>
          )}{' '}
          Right-click an image to check it, or type <kbd className="rounded bg-surface-2 px-1 font-semibold text-ink">wys</kbd> and your text or link in the
          address bar.
        </div>
      )}

      <div className={`flex-col gap-1.5 ${choice.kind === 'account' ? 'hidden' : 'flex'}`}>
        <Label>Or check</Label>
        <button
          className={`wys-card flex items-center gap-3 px-3 py-2.5 text-left ${pageInput ? 'hover:bg-surface' : 'opacity-60'}`}
          aria-disabled={!pageInput}
          onClick={() => pageInput && run(pageInput)}
        >
          <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg bg-surface-2 text-ink-2">
            <Globe size={18} />
          </span>
          <span className="flex min-w-0 grow flex-col">
            <span className="text-[13px] font-semibold">This page</span>
            <span className="truncate text-[12px] text-ink-2">
              {pageInput ? (webmode ? `Opens in ${webName} ↗ · ${truncate(pageInput.url, 48)}` : truncate(pageInput.url, 60)) : 'Not available on this tab'}
            </span>
          </span>
          <ChevronRight size={16} className="text-ink-3" />
        </button>
        <p className="m-0 flex items-center gap-2 px-1 text-[12px] leading-4 text-ink-2">
          <Image size={14} className="shrink-0 text-ink-3" />
          <span>
            An image: right-click it on the page → <strong className="font-medium text-ink">Fact-check this image</strong>, paste it below, or{' '}
            <button
              type="button"
              className="border-0 bg-transparent p-0 font-medium text-accent underline underline-offset-2"
              onClick={() => fileInput.current?.click()}
            >
              choose a file
            </button>
            .
          </span>
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            className="hidden"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) checkImageFile(file);
            }}
          />
        </p>
        {imageNote && (
          <p role="alert" className="m-0 px-1 text-[12px] leading-4 text-bad">
            {imageNote}
          </p>
        )}
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submitPasted();
          }}
        >
          <label htmlFor="wys-paste" className="wys-sr-only">
            Paste text, a link or an image
          </label>
          <input
            id="wys-paste"
            className="wys-input"
            placeholder="Paste text, a link or an image…"
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            onPaste={(e) => {
              const file = pastedImage(e.clipboardData);
              if (!file) return;
              e.preventDefault();
              checkImageFile(file);
            }}
          />
          <button type="submit" className="wys-btn" disabled={!pasted.trim()} aria-label={webmode ? `Open in ${webName}` : undefined}>
            {webmode ? 'Open ↗' : 'Check source'}
          </button>
        </form>
      </div>

      <AskModelBox disabledReason={ready || webmode ? undefined : 'Set up a model in Settings to ask a question.'} onAsk={askModel} />

      {recent}
    </div>
  );
}
