import { useEffect, useId, useState, useRef } from 'react';
import { languageName } from '@/lib/pipeline/language';
import { searchFactChecks } from '@/lib/lookups/factcheck';
import type { ProviderId, Settings } from '@/lib/storage/settings';
import { normalizeSiteEntry } from '@/lib/storage/publicSettings';
import {
  addSavedQuestion,
  askIdLabel,
  cleanCustomQuestion,
  editSavedQuestion,
  MAX_CUSTOM_QUESTION,
  MAX_SAVED_QUESTIONS,
  PRESET_ASK_IDS,
  removeSavedQuestion,
  type PresetAskId,
} from '@/lib/pipeline/question';
import { truncate } from '@/lib/util/url';
import { webModeName } from '@/lib/webMode';
import { Label, TextAction } from './common';
import { Shield } from './Icons';
import { AnthropicCard } from './settings/AnthropicCard';
import { GeminiCard } from './settings/GeminiCard';
import { OpenAICompatCard } from './settings/OpenAICompatCard';
import { WebModeCard } from './settings/WebModeCard';
import { CommitInput, DebouncedTextarea, Row, SaveFailuresContext, SecretInput, StatusLine, Toggle, useDraft, type Status } from './settings/primitives';
import { useShortcutLabel } from '../hooks/useShortcutLabel';
import type { UpdateSettings } from '../hooks/useSettings';

/** DOM ids of the provider cards, for scrolling to the one an error or onboarding points at. */
export const PROVIDER_CARD_ID: Record<ProviderId, string> = {
  gemini: 'wys-card-gemini',
  webmode: 'wys-card-webmode',
  anthropic: 'wys-card-anthropic',
  'openai-compat': 'wys-card-local',
};

export function SettingsView({
  settings,
  update,
  wide,
  focusProvider,
  saveFailures = 0,
}: {
  settings: Settings;
  update: UpdateSettings;
  wide?: boolean;
  focusProvider?: ProviderId;
  /** From `useSettings`: a field whose save failed shows the stored value again; other fields are left alone. */
  saveFailures?: number;
}) {
  const shortcut = useShortcutLabel();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!focusProvider) {
      heading.current?.focus();
      return;
    }
    const el = document.getElementById(PROVIDER_CARD_ID[focusProvider]);
    el?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    el?.focus({ preventScroll: true });
  }, [focusProvider]);
  return (
    <SaveFailuresContext.Provider value={saveFailures}>
      <div className={`flex flex-col gap-4 p-3.5 ${wide ? 'mx-auto max-w-[720px]' : ''}`}>
        <div className="flex flex-col gap-1.5">
          <h1 ref={heading} tabIndex={-1} className="wys-label m-0 outline-none">
            How checks are done
          </h1>
          <p className="m-0 text-[12px] leading-4 text-ink-2">The provider marked Default does your checks. Add a key to the ones you want to use.</p>
        </div>
        <GeminiCard settings={settings} update={update} />
        <WebModeCard id={PROVIDER_CARD_ID.webmode} settings={settings} update={update} />
        <AnthropicCard settings={settings} update={update} />
        <OpenAICompatCard settings={settings} update={update} />

        <div className="flex flex-col gap-1.5">
          <Label>Extra evidence</Label>
          <p className="m-0 text-[12px] leading-4 text-ink-2">These run beside the AI call, with no model involved, so they work with every provider.</p>
          <div className="wys-card flex flex-col px-3">
            <Row label="Published fact-checks" hint="PolitiFact, Snopes, AFP, Full Fact and others, via Google’s Fact Check Tools index. Needs a free key.">
              {(id) => (
                <Toggle
                  checked={settings.lookups.factChecks}
                  onChange={(v) => update((s) => ({ ...s, lookups: { ...s.lookups, factChecks: v } }))}
                  labelledBy={id}
                />
              )}
            </Row>
            {settings.lookups.factChecks && <FactCheckKeyField settings={settings} update={update} />}
            <Row label="Wayback Machine dates" hint="When the page and the original source were first archived. No key needed.">
              {(id) => (
                <Toggle checked={settings.lookups.archive} onChange={(v) => update((s) => ({ ...s, lookups: { ...s.lookups, archive: v } }))} labelledBy={id} />
              )}
            </Row>
            <Row label="Outlet reputation" hint="Wikipedia editors’ ratings of outlets (shipped offline, CC BY-SA). No key needed.">
              {(id) => (
                <Toggle
                  checked={settings.lookups.credibility}
                  onChange={(v) => update((s) => ({ ...s, lookups: { ...s.lookups, credibility: v } }))}
                  labelledBy={id}
                />
              )}
            </Row>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label>Question</Label>
          <p className="m-0 text-[12px] leading-4 text-ink-2">
            What highlighting, the shortcut and the address bar ask. Right-click lists every question, so you pick one there. In the side panel you can pick a
            different one for the checks you start there, and a finished result lets you ask something else about the same content.
          </p>
          <div className="wys-card flex flex-col px-3">
            <Row label="Default question">{(id) => <DefaultAskSelect settings={settings} update={update} labelledBy={id} />}</Row>
          </div>
        </div>

        <SavedQuestions settings={settings} update={update} />

        <div className="flex flex-col gap-1.5">
          <Label>Behaviour</Label>
          <div className="wys-card flex flex-col px-3">
            <Row
              label="List the claims first, then check each one"
              hint="One extra call on the provider’s cheapest model; each claim gets its own fact-check lookup and the claims show while you wait."
            >
              {(id) => <Toggle checked={settings.twoPass} onChange={(v) => update((s) => ({ ...s, twoPass: v }))} labelledBy={id} />}
            </Row>
            <Row label="Answer language" hint="Panel checks and questions. Web sites answer in their own.">
              {(id) => (
                <select
                  aria-labelledby={id}
                  className="wys-input h-8 w-auto text-[12px]"
                  value={settings.answerLanguage}
                  onChange={(e) => {
                    const choice = e.target.value as Settings['answerLanguage'];
                    void update((s) => ({ ...s, answerLanguage: choice }));
                  }}
                >
                  <option value="browser">Your browser’s ({languageName(navigator.language) ?? 'English'})</option>
                  <option value="content">The language of what you check</option>
                </select>
              )}
            </Row>
            <Row label="If the default provider fails or is over quota, try the next one that has a key">
              {(id) => <Toggle checked={settings.fallback} onChange={(v) => update((s) => ({ ...s, fallback: v }))} labelledBy={id} />}
            </Row>
            <Row
              label={
                shortcut ? `${shortcut} and the floating chip` : 'The floating chip (no keyboard shortcut is set; assign one on the browser’s shortcuts page)'
              }
            >
              {(id) => (
                <select
                  aria-labelledby={id}
                  className="wys-input h-8 w-auto text-[12px]"
                  value={settings.shortcutAction}
                  onChange={(e) => {
                    const action = e.target.value as Settings['shortcutAction'];
                    void update((s) => ({ ...s, shortcutAction: action }));
                  }}
                >
                  <option value="panel">Check in the side panel</option>
                  <option value="webmode">Open {webModeName(settings.webmodeVariant)}</option>
                </select>
              )}
            </Row>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label>Privacy</Label>
          <div className="wys-card flex flex-col px-3">
            <Row
              label="Text or images are sent only when you start a check or ask a question, to the Default provider (and the fallback if you turned it on)"
              hint="Always on. The lookups under Extra evidence also send the claim or the page address to their service."
            >
              {(id) => <Toggle checked disabled labelledBy={id} />}
            </Row>
            <Row
              label="Save a copy of the page with checks from the right-click menu or the shortcut"
              hint="Only those give the extension access to the page; checks started from the chip or the panel are usually saved without one. The copy stays on this device and is never sent. It holds what the page showed you, signed-in content included. Never saved in private windows."
            >
              {(id) => (
                <Toggle
                  checked={settings.privacy.snapshots}
                  onChange={(v) => update((s) => ({ ...s, privacy: { ...s.privacy, snapshots: v } }))}
                  labelledBy={id}
                />
              )}
            </Row>
            <Row label="Show the floating “Check source” chip when text is selected">
              {(id) => (
                <Toggle checked={settings.privacy.chip} onChange={(v) => update((s) => ({ ...s, privacy: { ...s.privacy, chip: v } }))} labelledBy={id} />
              )}
            </Row>
            <Row label="Storage for saved pages" hint="Oldest saved pages are removed first; results are kept.">
              {(id) => (
                <span className="inline-flex items-center gap-1 text-[12px] text-ink-2">
                  <CommitInput
                    id="wys-maxmb"
                    labelledBy={id}
                    type="number"
                    className="h-8 w-20 text-[12px]"
                    value={String(settings.history.maxMb)}
                    onCommit={(raw) => {
                      const v = Math.min(5000, Math.max(10, Math.round(Number(raw)) || 10));
                      void update((s) => ({ ...s, history: { ...s.history, maxMb: v } }));
                    }}
                  />
                  MB
                </span>
              )}
            </Row>
            <div className="flex flex-col gap-1 py-2.5">
              <label htmlFor="wys-disabled" className="text-[13px]">
                Never show the chip on these sites <span className="text-ink-2">(one per line)</span>
              </label>
              <DebouncedTextarea
                id="wys-disabled"
                value={settings.privacy.disabledSites.join('\n')}
                placeholder="example.com"
                onCommit={(v) =>
                  update((s) => ({
                    ...s,
                    privacy: {
                      ...s.privacy,
                      // As the page reports its host: lower case, punycode, no port (compared that way in the content script).
                      disabledSites: v.split(/\n+/).map(normalizeSiteEntry).filter(Boolean),
                    },
                  }))
                }
              />
            </div>
          </div>
          <p className="m-0 flex items-start gap-1.5 text-[11px] leading-[15px] text-ink-2">
            <Shield size={13} className="mt-px shrink-0" /> Keys stay on this device, are never synced, and go only to the provider they belong to. A local
            model’s search tool receives the search queries.
          </p>
        </div>
      </div>
    </SaveFailuresContext.Provider>
  );
}

/** The key field with a Verify that runs one real `claims:search`, so "may work" becomes "works" or "doesn't". */
function FactCheckKeyField({ settings, update }: { settings: Settings; update: UpdateSettings }) {
  const key = settings.lookups.factCheckKey;
  const [verified, setVerified] = useState<Status & { forKey: string }>({ kind: 'idle', forKey: key });
  const status: Status = verified.forKey === key ? verified : { kind: 'idle' };
  const verify = async () => {
    setVerified({ kind: 'checking', forKey: key });
    try {
      const hits = await searchFactChecks('vaccines cause autism', key);
      setVerified({ kind: 'ok', text: `Key works · ${hits.length} fact-check${hits.length === 1 ? '' : 's'} found for a test query`, forKey: key });
    } catch (e) {
      setVerified({ kind: 'bad', text: e instanceof Error ? e.message : String(e), forKey: key });
    }
  };
  return (
    <div className="flex flex-col gap-1 py-2">
      <label htmlFor="wys-fckey" className="text-[13px]">
        Fact Check Tools API key
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-[160px] grow basis-0">
          <SecretInput
            id="wys-fckey"
            value={key}
            onCommit={(v) => void update((s) => ({ ...s, lookups: { ...s.lookups, factCheckKey: v } }))}
            placeholder="AIza…"
          />
        </div>
        <button
          className="wys-btn h-8 px-2.5 text-[12px]"
          aria-disabled={!key || status.kind === 'checking'}
          onClick={() => key && status.kind !== 'checking' && void verify()}
        >
          {status.kind === 'checking' ? '…' : 'Verify'}
        </button>
      </div>
      <StatusLine status={status} idleText={key ? undefined : 'Not running: add a key, or turn the lookup off.'} />
      <span className="text-[11px] leading-[15px] text-ink-2">
        Already have a Gemini key from AI Studio? Paste it and press Verify. Otherwise: open{' '}
        <a
          href="https://console.cloud.google.com/apis/library/factchecktools.googleapis.com"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold underline underline-offset-2"
        >
          Google Cloud
        </a>
        , pick or create a project, enable “Fact Check Tools API”, then Credentials → Create API key. Free.
      </span>
    </div>
  );
}

/**
 * The default question: a preset or one of the saved questions. Option values are the preset id or
 * `saved-<index>`; a custom default that is not in the list (only when the list was full) is `own`.
 */
function DefaultAskSelect({ settings, update, labelledBy }: { settings: Settings; update: UpdateSettings; labelledBy: string }) {
  const { saved, custom } = settings.ask;
  const isCustom = settings.ask.default === 'custom';
  const value = !isCustom ? settings.ask.default : saved.includes(custom) ? `saved-${saved.indexOf(custom)}` : 'own';
  return (
    <select
      aria-labelledby={labelledBy}
      className="wys-input h-8 w-auto max-w-[200px] text-[12px]"
      value={value}
      onChange={(e) => {
        // Read now: by the time the updater runs, React has put the old value back in the control.
        const v = e.target.value;
        if (v === 'own') return;
        void update((s) => {
          if (!v.startsWith('saved-')) return { ...s, ask: { ...s.ask, default: v as PresetAskId } };
          const q = s.ask.saved[Number(v.slice(6))];
          return q ? { ...s, ask: { ...s.ask, default: 'custom', custom: q } } : s;
        });
      }}
    >
      {PRESET_ASK_IDS.map((id) => (
        <option key={id} value={id}>
          {askIdLabel(id)}
        </option>
      ))}
      {saved.map((q, i) => (
        <option key={`saved-${i}`} value={`saved-${i}`}>
          {truncate(q, 60)}
        </option>
      ))}
      {value === 'own' && <option value="own">{truncate(custom, 60)}</option>}
    </select>
  );
}

/** "Your questions": add, reword and remove the saved questions (the right-click menu and the Home picker offer them). */
function SavedQuestions({ settings, update }: { settings: Settings; update: UpdateSettings }) {
  const headingId = useId();
  const { saved } = settings.ask;
  const full = saved.length >= MAX_SAVED_QUESTIONS;
  const [draft, setDraft] = useState('');
  const [removed, setRemoved] = useState<{ text: string; was: Settings['ask'] } | null>(null);
  useEffect(() => {
    if (!removed) return;
    const t = setTimeout(() => setRemoved(null), 8000);
    return () => clearTimeout(t);
  }, [removed]);
  const typed = cleanCustomQuestion(draft);
  const duplicate = !!typed && saved.includes(typed);
  const add = () => {
    if (!typed || duplicate || full) return;
    setDraft('');
    setRemoved(null);
    void update((s) => ({ ...s, ask: addSavedQuestion(s.ask, typed) }));
  };
  const isDefault = (q: string) => settings.ask.default === 'custom' && settings.ask.custom === q;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-1.5">
      <Label id={headingId}>Your questions</Label>
      <p className="m-0 text-[12px] leading-4 text-ink-2">Saved questions appear on the right-click menu and the Home picker.</p>
      <div className="wys-card flex flex-col gap-2 px-3 py-2.5">
        {saved.length === 0 ? (
          <p className="m-0 text-[12px] leading-4 text-ink-2">No saved questions yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {saved.map((q, i) => (
              <li key={i} className="flex min-w-0 items-center gap-2">
                <SavedQuestionField
                  index={i}
                  value={q}
                  onCommit={(text) => void update((s) => ({ ...s, ask: editSavedQuestion(s.ask, i, text) }))}
                  isTaken={(text) => saved.some((other, j) => j !== i && other === text)}
                />
                {isDefault(q) && <span className="shrink-0 rounded bg-accent-wash px-1.5 py-0.5 text-[11px] font-semibold text-accent">Default</span>}
                <button
                  type="button"
                  className="wys-btn h-8 shrink-0 px-2 text-[12px]"
                  aria-label={`Remove question ${i + 1}: ${q}`}
                  onClick={() => {
                    setRemoved({ text: q, was: settings.ask });
                    void update((s) => {
                      const at = s.ask.saved.indexOf(q);
                      return at < 0 ? s : { ...s, ask: removeSavedQuestion(s.ask, at) };
                    });
                  }}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        <span role="status" className="text-[11px] leading-[15px] text-ink-2 wrap-anywhere empty:hidden">
          {removed && (
            <>
              Removed “{truncate(removed.text, 60)}”.{' '}
              <TextAction
                onClick={() => {
                  const was = removed.was;
                  setRemoved(null);
                  void update((s) => ({ ...s, ask: was }));
                }}
              >
                Undo
              </TextAction>
            </>
          )}
        </span>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <label htmlFor="wys-new-question" className="wys-sr-only">
            New question
          </label>
          <input
            id="wys-new-question"
            className="wys-input h-8 min-w-0 grow text-[12px]"
            value={draft}
            maxLength={MAX_CUSTOM_QUESTION}
            disabled={full}
            placeholder={full ? 'The list is full' : 'e.g. Who is behind this, and who pays for it?'}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button type="submit" className="wys-btn h-8 shrink-0 px-2.5 text-[12px]" disabled={full || !typed || duplicate}>
            Add
          </button>
        </form>
        {(full || duplicate) && (
          <span className="text-[11px] leading-[15px] text-ink-2">
            {full ? `You can keep up to ${MAX_SAVED_QUESTIONS} questions. Remove one to add another.` : 'That question is already in the list.'}
          </span>
        )}
      </div>
    </section>
  );
}

/** One saved question, edited in place: saved on blur or Enter; empty words or a repeat put the old words back. */
function SavedQuestionField({
  index,
  value,
  onCommit,
  isTaken,
}: {
  index: number;
  value: string;
  onCommit: (v: string) => void;
  isTaken: (v: string) => boolean;
}) {
  // New words from storage (an edit elsewhere, or a removal above shifting the list) replace the draft.
  const [draft, setDraft, committed] = useDraft(value);
  const commit = () => {
    const q = cleanCustomQuestion(draft);
    if (!q || isTaken(q)) setDraft(value);
    else if (q !== value) {
      committed();
      onCommit(q);
    }
  };
  return (
    <input
      className="wys-input h-8 min-w-0 grow text-[12px]"
      aria-label={`Question ${index + 1}`}
      value={draft}
      maxLength={MAX_CUSTOM_QUESTION}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
    />
  );
}
