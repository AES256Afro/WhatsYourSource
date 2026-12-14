import { lazy, memo, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { webModeName } from '@/lib/webMode';
import { openWebFromPage } from './webOpen';
import { askLabel, availableAsks, DEFAULT_ASK, normalizeAsk, type Ask, type AskId } from '@/lib/pipeline/question';
import { onJob, takeJob, type Job } from '@/lib/jobs';
import type { CheckInput } from '@/lib/messaging/protocol';
import { providerDisplayName, providerRunLabel } from '@/lib/providers/registry';
import { defaultAsk, LLM_PROVIDER_IDS, providerOrder, providerReady, type ProviderId, type Settings } from '@/lib/storage/settings';
import { requestOrigin } from '@/lib/permissions';
import { CheckingView } from './components/CheckingView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ErrorView } from './components/ErrorView';
import { HomeView } from './components/HomeView';
import { External, Sliders } from './components/Icons';
import { RecentList } from './components/RecentList';
import { ResultView } from './components/ResultView';
import { TopBar } from './components/TopBar';

// Views a cold start does not need load on first use, keeping the panel's first paint small.
// memo: a streaming check re-renders App every 40 ms, and these two have nothing to do with it.
const SettingsView = memo(lazy(() => import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))));
const HistoryView = memo(lazy(() => import('./components/HistoryView').then((m) => ({ default: m.HistoryView }))));
const DetailView = lazy(() => import('./components/DetailView').then((m) => ({ default: m.DetailView })));
const Onboarding = lazy(() => import('./components/Onboarding').then((m) => ({ default: m.Onboarding })));
const loading = <div className="p-4 text-[13px] text-ink-2">Loading…</div>;
import { tabIsIncognito, useCheckRun } from './hooks/useCheckRun';
import { useSettings } from './hooks/useSettings';
import { SettingsLoadError, SettingsSaveError } from './components/SettingsErrors';

import type { View } from './views';

/** The other questions the same content could be asked: every one on offer but the current one. */
function otherAsks(current: Ask | undefined, settings: Settings): Ask[] {
  const cur = normalizeAsk(current);
  return availableAsks(settings.ask.saved).filter((a) => a.id !== cur.id || (a.id === 'custom' && a.custom !== cur.custom));
}

/** The panel: which view is up, and the check run that drives the checking/result/error views. */
export function App() {
  const { settings, update, loadError, retry, saveError, saveFailures, dismissSaveError, retrySave } = useSettings();
  const [view, setView] = useState<View>('home');
  const [focusProvider, setFocusProvider] = useState<ProviderId | undefined>(undefined);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [historyTick, setHistoryTick] = useState(0);
  const [pickSeq, setPickSeq] = useState(0);
  /** Set by a "▾" that arrives during a check: 'running' until that check's input is known. */
  const choosing = useRef<'running' | CheckInput | null>(null);
  const busyRef = useRef(false);
  // The question picked on the home screen, kept while the panel stays open (the home view itself comes and goes).
  // It is remembered with the default it was picked under: a default changed since (in Settings or
  // the popup) is the newer choice, and the pick no longer applies.
  const [homePick, setHomePick] = useState<{ id: AskId; under: AskId } | null>(null);
  const homeAsk = homePick && homePick.under === settings?.ask.default ? homePick.id : null;
  const setHomeAsk = (id: AskId | null) => setHomePick(id && settings ? { id, under: settings.ask.default } : null);
  const seenJobs = useRef(new Set<string>());
  const settingsRef = useRef<Settings | null>(null);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  // What the last web check did ("Opened in a new claude.ai tab", or why it could not), shown above every view.
  const [webNote, setWebNote] = useState<{ ok: boolean; note: string } | null>(null);
  // `record`: a new check, written to History unless it came from a private window. Without it (Compare
  // in, from a result already saved) nothing is written.
  const openWebMode = useCallback(async (input: CheckInput, record?: Promise<boolean>) => {
    const s = settingsRef.current;
    setWebNote(await openWebFromPage(input, s?.webmodeVariant ?? 'ai-mode', s ? defaultAsk(s) : undefined, { quoteMax: s?.webmodeQuoteMax, record }));
    if (record) setHistoryTick((t) => t + 1);
  }, []);
  useEffect(() => {
    if (!webNote?.ok) return;
    const t = setTimeout(() => setWebNote(null), 8000);
    return () => clearTimeout(t);
  }, [webNote]);

  const { phase, start, cancel, clearSetup, busy } = useCheckRun({
    settings: () => settingsRef.current,
    // Each transition of the run moves the panel to the matching view (the user may navigate away in between).
    onPhase: (p) => {
      // After a "▾", the check that was already running finishes into Recent instead of pulling the
      // user off the question they are choosing. Any other check (a new input) ends that.
      const c = choosing.current;
      if (c && p.phase === 'checking') {
        if (c === 'running') choosing.current = p.run.input;
        else if (c !== p.run.input) choosing.current = null;
      } else if (c && (p.phase === 'result' || p.phase === 'error')) {
        choosing.current = null;
        return;
      }
      setView(p.phase === 'setup' ? 'settings' : p.phase === 'idle' ? 'home' : p.phase);
    },
    openWebMode: (input, record) => void openWebMode(input, record),
    onOnboarded: () => void update((cur) => ({ ...cur, onboarded: true })),
    onSaved: () => setHistoryTick((t) => t + 1),
  });

  // Jobs from the background (context menu, shortcut, chip, popup, address bar).
  const ready = settings !== null;
  useEffect(() => {
    if (!ready) return;
    const handle = (job: Job) => {
      if (seenJobs.current.has(job.id)) return;
      seenJobs.current.add(job.id);
      // The chip's "▾": a fresh Home reads the selection again and lands on the question dropdown.
      if (job.pick) {
        choosing.current = busyRef.current ? 'running' : null;
        setPickSeq((n) => n + 1);
        setView('home');
        return;
      }
      void start(job.input, { tabId: job.tabId, incognito: job.incognito });
    };
    const off = onJob(handle);
    takeJob().then(
      (job) => job && handle(job),
      (e: unknown) => console.warn('[wys] could not take the job', e),
    );
    return off;
  }, [ready, start]);

  const openDetail = useCallback((id: string) => {
    setDetailId(id);
    setView('detail');
  }, []);
  const openSettings = (provider?: ProviderId) => {
    setFocusProvider(provider);
    setView('settings');
  };
  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);
  const running = busy && view !== 'checking';
  /** Where "back" goes from a secondary view: the running check, else home. */
  const primary: View = running ? 'checking' : 'home';

  // A check that needs setup lands on its banner, so keyboard and screen-reader users hear why Settings opened.
  const setupBanner = useRef<HTMLDivElement>(null);
  const setupSeq = phase.phase === 'setup' ? phase.seq : 0;
  useEffect(() => {
    if (setupSeq) setupBanner.current?.focus();
  }, [setupSeq]);

  // Escape = back, everywhere a back makes sense.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Inside a field, Escape belongs to the field (clear the search, leave the note); never navigate away from unsaved text.
      const t = e.target as HTMLElement | null;
      if (t && (t.matches('input, textarea, select') || t.isContentEditable)) return;
      if (view === 'detail') setView('history');
      else if (view === 'settings' || view === 'history') setView(primary);
      else if (view === 'result') setView('home');
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [view, primary]);

  if (!settings) return loadError ? <SettingsLoadError error={loadError} onRetry={retry} /> : loading;

  // The first-run screen only replaces the home view: a check in progress, a result, settings or
  // history must stay visible even before "Finish setup" was pressed.
  if (!settings.onboarded && view === 'home') {
    return (
      <div className="flex h-full flex-col bg-paper">
        {saveError && <SettingsSaveError error={saveError} onDismiss={dismissSaveError} onRetry={retrySave} />}
        <Suspense fallback={loading}>
          <Onboarding settings={settings} update={update} onDone={() => setView('home')} onOpenSettings={(p) => openSettings(p)} />
        </Suspense>
      </div>
    );
  }

  const needsSetup = phase.phase === 'setup' ? phase.input : null;
  const setupRun = phase.phase === 'setup' ? { tabId: phase.tabId, incognito: phase.incognito } : undefined;
  const readyProvider = providerOrder(settings).find((id) => providerReady(settings, id));
  const body = (() => {
    switch (view) {
      case 'checking':
        return phase.phase === 'checking' ? <CheckingView run={phase.run} onCancel={cancel} /> : null;
      case 'result':
        if (phase.phase !== 'result') return null;
        return (
          <ResultView
            result={phase.result}
            onRecheck={() => void start(phase.result.input, phase.rerun)}
            otherAsks={otherAsks(phase.result.input.ask, settings)}
            onAsk={(ask) =>
              void start(
                { ...phase.result.input, ask },
                {
                  ...phase.rerun,
                  // The earlier answer stays one click away, as with a second opinion.
                  previous: {
                    id: phase.result.id,
                    label: `Earlier answer (${askLabel(phase.result.input.ask)})`,
                    verdict: phase.result.verdict.label,
                  },
                },
              )
            }
            onCheckPost={(input) => void start(input, phase.rerun)}
            secondOpinions={LLM_PROVIDER_IDS.filter((id) => id !== phase.result.provider.id && providerReady(settings, id)).map((id) => ({
              id,
              label: providerDisplayName(id, settings),
            }))}
            onSecondOpinion={(id) =>
              void start(phase.result.input, {
                ...phase.rerun,
                only: id,
                previous: {
                  id: phase.result.id,
                  label: `${phase.result.provider.label} (${phase.result.provider.model}) said`,
                  verdict: phase.result.verdict.label,
                },
              })
            }
            previous={phase.previous}
            onOpenDetail={openDetail}
            settings={settings}
            onSettings={() => openSettings()}
            onNewCheck={() => setView('home')}
            webmodeVariant={settings.webmodeVariant}
            onWebMode={openWebMode}
            searchTool={settings.providers.openaiCompat.searchTool !== 'none' ? settings.providers.openaiCompat.searchTool : undefined}
            saved={phase.save.status === 'saved'}
            saveError={phase.save.status === 'failed' ? phase.save.message : null}
            notSaved={phase.save.status === 'private' ? 'Not saved: private window' : undefined}
            snapshotNote={phase.save.status === 'saved' && phase.save.withSnapshot ? 'Saved with page snapshot' : 'Saved to history'}
          />
        );
      case 'error': {
        if (phase.phase !== 'error') return null;
        // The same run again: a failed second opinion is retried on that provider, with the earlier answer.
        const again = { only: phase.only, previous: phase.previous, incognito: phase.incognito, tabId: phase.tabId };
        return (
          <ErrorView
            input={phase.input}
            error={phase.error}
            onRetry={() => void start(phase.input, again)}
            onNewCheck={() => setView('home')}
            onSettings={openSettings}
            webmodeVariant={settings.webmodeVariant}
            onWebMode={(input) => openWebMode(input, notPrivate(again))}
            onAllowHost={
              phase.error.code === 'image-permission' && phase.input.kind === 'image'
                ? async () => {
                    const ok = await requestOrigin(phase.input.kind === 'image' ? phase.input.srcUrl : '');
                    if (ok) void start(phase.input, again);
                  }
                : undefined
            }
          />
        );
      }
      case 'settings':
        return (
          <>
            {needsSetup && (
              <div
                ref={setupBanner}
                tabIndex={-1}
                role="region"
                aria-label="Pick how to check sources"
                className="m-3.5 mb-0 flex flex-col gap-2 rounded-xl border border-accent-line bg-accent-wash p-3 text-[13px] leading-[18px] outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
              >
                <span className="flex items-center gap-1.5 font-semibold text-accent">
                  <Sliders size={15} /> Pick how to check sources
                </span>
                <span className="text-ink-2">
                  Add a Gemini API key below (free), or open this check in {webModeName(settings.webmodeVariant)} instead. No key needed.
                </span>
                <div className="flex gap-2">
                  {readyProvider ? (
                    <button className="wys-btn wys-btn-primary grow" onClick={() => void start(needsSetup, setupRun)}>
                      Check now with {providerRunLabel(readyProvider, settings)}
                    </button>
                  ) : (
                    <button className="wys-btn wys-btn-primary grow" onClick={() => void openWebMode(needsSetup, notPrivate(setupRun))}>
                      Open in {webModeName(settings.webmodeVariant)} <External size={13} />
                    </button>
                  )}
                  <button className="wys-btn" onClick={clearSetup}>
                    Dismiss
                  </button>
                </div>
              </div>
            )}
            <SettingsView settings={settings} update={update} focusProvider={focusProvider} saveFailures={saveFailures} />
          </>
        );
      case 'history':
        return (
          <HistoryView onOpen={openDetail} refreshKey={historyTick} snapshotCapMb={settings.history.maxMb} onImported={() => setHistoryTick((t) => t + 1)} />
        );
      case 'detail':
        return detailId ? (
          <DetailView
            id={detailId}
            // Rows from before questions existed were fact-checks.
            onRecheck={(input) => void start({ ...input, ask: input.ask ?? DEFAULT_ASK })}
            onRunWith={(input, only) => void start({ ...input, ask: input.ask ?? DEFAULT_ASK }, { only })}
            otherAsks={(input) => otherAsks(input.ask, settings)}
            webmodeVariant={settings.webmodeVariant}
            onWebMode={openWebMode}
            settings={settings}
            onSettings={() => openSettings()}
            onDeleted={() => {
              setHistoryTick((t) => t + 1);
              setView('history');
            }}
          />
        ) : null;
      default:
        return (
          <HomeView
            key={pickSeq}
            focusQuestion={pickSeq > 0}
            settings={settings}
            onCheck={(i) => void start(i)}
            onWebMode={(input) => void openWebMode(input, notPrivate())}
            onSettings={() => openSettings()}
            onAskChange={(patch) => void update((cur) => ({ ...cur, ask: { ...cur.ask, ...patch } }))}
            picked={homeAsk}
            onPick={setHomeAsk}
            recent={<RecentList onOpen={openDetail} onSeeAll={() => setView('history')} refreshKey={historyTick} />}
          />
        );
    }
  })();

  return (
    <div className="flex h-full flex-col bg-paper">
      <TopBar
        view={view}
        title={view === 'detail' ? 'Saved check' : undefined}
        onBack={view === 'detail' ? () => setView('history') : undefined}
        onHome={() => setView(primary)}
        onHistory={() => setView(view === 'history' ? primary : 'history')}
        onSettings={() => (view === 'settings' ? setView(primary) : openSettings())}
        checking={running}
      />
      {saveError && <SettingsSaveError error={saveError} onDismiss={dismissSaveError} onRetry={retrySave} />}
      {webNote && (
        <p role="status" className={`m-0 px-3.5 py-2 text-[12px] ${webNote.ok ? 'bg-accent-soft text-accent' : 'bg-bad-soft text-bad'}`}>
          {webNote.note}
        </p>
      )}
      <div className="min-h-0 grow overflow-y-auto">
        <ErrorBoundary key={view} onReset={() => setView('home')}>
          <Suspense fallback={loading}>{body}</Suspense>
        </ErrorBoundary>
      </div>
    </div>
  );
}

/** Resolves true unless the check's tab (else the tab the panel serves) is in a private window. */
function notPrivate(run?: { tabId?: number; incognito?: boolean }): Promise<boolean> {
  return run?.incognito != null ? Promise.resolve(!run.incognito) : tabIsIncognito(run?.tabId).then((p) => !p);
}
