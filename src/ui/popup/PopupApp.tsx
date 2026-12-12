import { useState } from 'react';
import { browser } from 'wxt/browser';
import { enqueueJob } from '@/lib/jobs';
import { openPanel } from '@/lib/panel';
import type { CheckInput } from '@/lib/messaging/protocol';
import { providerRunLabel } from '@/lib/providers/labels';
import { isChatVariant, webModeName, webModeSite, type WebModeVariant } from '@/lib/webMode';
import { openWebFromPage } from '../webOpen';
import { askLabel, availableAsks, DEFAULT_ASK, questionFor, type AskId } from '@/lib/pipeline/question';
import { defaultAsk, providerReady } from '@/lib/storage/settings';
import { useTargetSelection } from '../hooks/useTargetSelection';
import { domainOf, truncate } from '@/lib/util/url';
import { useSettings } from '../hooks/useSettings';
import { useShortcutLabel } from '../hooks/useShortcutLabel';
import { External, Logo, Sliders, Sparkle } from '../components/Icons';
import { Label } from '../components/common';

export function PopupApp() {
  const { settings, update, saveError, loadError } = useSettings();
  const [queueError, setQueueError] = useState<string | null>(null);
  const { tab, selection } = useTargetSelection();
  const shortcut = useShortcutLabel();

  const input: CheckInput | null = selection
    ? { kind: 'text', ...selection }
    : tab?.url && /^https?:/i.test(tab.url)
      ? { kind: 'page', url: tab.url, title: tab.title }
      : null;
  const webmode = settings?.defaultProvider === 'webmode';
  const variant = settings?.webmodeVariant ?? 'ai-mode';
  const webName = webModeName(variant);
  const ask = settings ? defaultAsk(settings) : DEFAULT_ASK;
  const saved = settings?.ask.saved ?? [];
  // The select's value: a preset id, or `saved-<index>` for a saved question ('own' for a custom default not in the list).
  const askValue = ask.id !== 'custom' ? ask.id : saved.includes(ask.custom ?? '') ? `saved-${saved.indexOf(ask.custom ?? '')}` : 'own';

  /** Open the panel synchronously (user gesture), then hand over the job. */
  const checkInPanel = () => {
    if (!input) return;
    // The job names the panel that opened, so a panel window left open elsewhere does not take it.
    // Written once: after the side panel opens, or just before a fallback window takes focus (which
    // closes this popup, so nothing after that point would run).
    let queued: Promise<unknown> | null = null;
    const queue = (surface: 'side' | 'window' | undefined) => (queued ??= enqueueJob(input, tab?.id, tab?.windowId, { surface, incognito: tab?.incognito }));
    const opened = openPanel(
      tab ?? undefined,
      // No panel API here: the background opens one later, so the job is written first and left for whichever panel opens.
      () => void queue(undefined).then(() => browser.runtime.sendMessage({ type: 'wys:open-panel' })),
      () => queue('window').then(() => undefined),
    );
    setQueueError(null);
    opened
      .then((surface) => queue(surface))
      .then(
        () => window.close(),
        (e: unknown) => setQueueError(`The check could not be sent to the panel: ${e instanceof Error ? e.message : String(e)}`),
      );
  };

  const openWeb = () => {
    if (!input) return;
    setQueueError(null);
    // Recorded in History like a check from the panel, never from a private window's tab.
    void openWebFromPage(input, variant, ask, { sourceTab: tab ?? undefined, quoteMax: settings?.webmodeQuoteMax, record: !!tab && !tab.incognito }).then(
      (r) => (r.ok ? window.close() : setQueueError(r.note)),
    );
  };
  // Without settings the defaults would send a claude.ai or Gemini user to Google; say so and wait.
  const blocked = !input || !!loadError;

  return (
    <div className="flex w-[340px] flex-col bg-paper">
      <div className="flex h-12 items-center gap-2 border-b border-line pr-2 pl-3.5">
        <Logo size={22} className="text-accent" />
        <span className="text-[14px] font-semibold tracking-tight">WhatsYourSource</span>
        <span className="grow" />
        <button className="wys-icon-btn" aria-label="Settings" onClick={() => browser.runtime.openOptionsPage()}>
          <Sliders size={18} />
        </button>
      </div>
      <div className="flex flex-col gap-3 p-3.5">
        <Label right={<span className="text-[12px] text-ink-2">{tab ? domainOf(tab.url) : ''}</span>}>
          {selection ? 'Selected on this page' : 'This page'}
        </Label>
        <div dir="auto" className="line-clamp-4 rounded-lg border border-line bg-surface px-3 py-2.5 text-[13px] leading-[18px] wrap-anywhere">
          {selection ? `“${selection.text}”` : input ? tab?.title || tab?.url : 'Nothing to check on this tab. Highlight some text first.'}
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <label htmlFor="wys-default-ask" className="text-[13px]">
              Default question
            </label>
            <span className="grow" />
            <select
              id="wys-default-ask"
              className="wys-input h-8 w-auto max-w-[200px] text-[12px]"
              value={askValue}
              onChange={(e) => {
                // Read now: by the time the updater runs, React has put the old value back in the control.
                const v = e.target.value;
                if (v === 'own') return;
                void update((s) => {
                  if (!v.startsWith('saved-')) return { ...s, ask: { ...s.ask, default: v as AskId } };
                  const q = s.ask.saved[Number(v.slice(6))];
                  return q ? { ...s, ask: { ...s.ask, default: 'custom', custom: q } } : s;
                });
              }}
            >
              {availableAsks(saved).map((a, i) => (
                <option key={a.id === 'custom' ? `saved-${i}` : a.id} value={a.id === 'custom' ? `saved-${saved.indexOf(a.custom ?? '')}` : a.id}>
                  {a.id === 'custom' ? truncate(a.custom ?? '', 60) : askLabel(a)}
                </option>
              ))}
              {askValue === 'own' && <option value="own">{truncate(ask.custom ?? '', 60)}</option>}
            </select>
          </div>
          <span className="px-1 text-[11px] leading-[15px] text-ink-2">
            Asks: “{questionFor(ask, input?.kind ?? 'text')}” Used by these buttons, the chip, the shortcut and the address bar; right-click items name their
            own question. To add your own questions, open Settings.
          </span>
        </div>

        {webmode ? (
          <div className="flex flex-col gap-1.5">
            <button className="wys-btn wys-btn-primary h-11 text-[14px]" disabled={blocked} onClick={openWeb}>
              Open in {webName} <External size={15} />
            </button>
            <span className="px-1 text-[11px] leading-[15px] text-ink-2">
              Your default is {webName}. {webHint(variant, !!tab?.incognito)} Add a key in Settings to get answers inside the panel.
            </span>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-1.5">
              <button className="wys-btn wys-btn-primary h-11 text-[14px]" disabled={blocked} onClick={checkInPanel}>
                <Sparkle size={15} /> Check in side panel
              </button>
              <span className="px-1 text-[11px] leading-[15px] text-ink-2">
                {settings && !providerReady(settings)
                  ? `No key or model set yet. The panel will ask you to set one up, or use ${webName} below (no key).`
                  : `${settings ? `Uses ${providerRunLabel(settings.defaultProvider, settings)}` : 'Uses your configured provider'} · answer and sources appear in the panel · saved to history`}
              </span>
            </div>
            <div className="flex flex-col gap-1.5">
              <button className="wys-btn h-11 text-[14px]" disabled={blocked} onClick={openWeb}>
                Open in {webName} <External size={15} />
              </button>
              <span className="px-1 text-[11px] leading-[15px] text-ink-2">{webHint(variant, !!tab?.incognito)}</span>
            </div>
          </>
        )}

        {(queueError || saveError || loadError) && (
          <p role="alert" className="m-0 px-1 text-[12px] leading-4 text-bad wrap-anywhere">
            {queueError ?? (loadError ? `Settings could not be read: ${loadError}. Open the panel to try again.` : `Your change was not saved: ${saveError}`)}
          </p>
        )}
        <div className="h-px bg-line" />
        <div className="flex items-center gap-2">
          <label htmlFor="wys-default-action" className="text-[13px]">
            Default for {shortcut ?? 'the shortcut'} and the chip
          </label>
          <span className="grow" />
          <select
            id="wys-default-action"
            className="wys-input h-8 w-auto text-[12px]"
            value={settings?.shortcutAction ?? 'panel'}
            onChange={(e) => {
              const action = e.target.value as 'panel' | 'webmode';
              void update((s) => ({ ...s, shortcutAction: action }));
            }}
          >
            <option value="panel">Check in the side panel</option>
            <option value="webmode">Open {webName}</option>
          </select>
        </div>
      </div>
    </div>
  );
}

/** What a web check does with the text, for the line under its button. */
function webHint(variant: WebModeVariant, privateWindow: boolean): string {
  const parts = [
    `Opens ${webModeSite(variant)} in a new tab`,
    'no key needed',
    privateWindow ? 'not saved from a private window' : 'History keeps the question, not the answer',
  ];
  if (variant === 'claude') parts.push('the text goes in the link, so your browser history keeps it');
  if (isChatVariant(variant)) parts.push('you press send there');
  return `${parts.join(' · ')}.`;
}
