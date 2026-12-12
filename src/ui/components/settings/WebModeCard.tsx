import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { hasOrigin, removeOrigin, requestOrigin } from '@/lib/permissions';
import { PROVIDER_LABELS } from '@/lib/providers/registry';
import type { Settings } from '@/lib/storage/settings';
import { CHAT_QUOTE_LIMITS, CHAT_QUOTE_MAX, isChatVariant, WEB_MODE_CHOICES, WEB_MODE_VARIANTS, webModeSite, type WebModeVariant } from '@/lib/webMode';
import { TextAction } from '../common';
import { Globe } from '../Icons';
import { ProviderCard, Row, StatusLine, type Status } from './primitives';
import type { UpdateSettings } from '../../hooks/useSettings';

const GEMINI_SITE = 'https://gemini.google.com/';

const HINT: Record<WebModeVariant, string> = {
  'ai-mode': 'Google AI Mode answers in a conversation.',
  overview: 'A normal Google search, with its AI Overview above the results.',
  claude:
    'A new claude.ai chat with the question filled in; you press send, under your own claude.ai account. The text goes in the claude.ai link, so it is also kept in your browser history.',
  gemini: 'Gemini with the question filled in; you press send, under your own Google account. The text is handed over inside the browser, not in the link.',
};

/** "On the web": no key, the check opens in a new tab on the site picked here (lib/webMode.ts). */
export function WebModeCard({ id, settings, update }: { id: string; settings: Settings; update: UpdateSettings }) {
  const variant = settings.webmodeVariant;
  // null while unknown, so nothing flashes before the first read.
  const [geminiAllowed, setGeminiAllowed] = useState<boolean | null>(null);
  // Gemini picked in the list but not yet allowed: the setting changes only once access is given, so a
  // refused prompt never leaves checks going to a Gemini tab that cannot be filled in.
  const [wantsGemini, setWantsGemini] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  useEffect(() => {
    let live = true;
    const read = () => void hasOrigin(GEMINI_SITE).then((ok) => live && setGeminiAllowed(ok));
    read();
    // Access can be given or taken back from the browser's extension page while Settings is open.
    browser.permissions.onRemoved.addListener(read);
    browser.permissions.onAdded.addListener(read);
    return () => {
      live = false;
      browser.permissions.onRemoved.removeListener(read);
      browser.permissions.onAdded.removeListener(read);
    };
  }, []);

  const choose = (next: WebModeVariant) => {
    setStatus({ kind: 'idle' });
    if (next === 'gemini' && !geminiAllowed) {
      // No prompt from the list itself: arrowing through it would raise one, and Firefox may not count a
      // change event as the user's action. The button below asks.
      setWantsGemini(true);
      return;
    }
    setWantsGemini(false);
    void update((s) => ({ ...s, webmodeVariant: next }));
  };

  /** Runs inside the button's click, which the browser counts as the user's action for its prompt. */
  const allowGemini = async () => {
    const ok = await requestOrigin(GEMINI_SITE);
    setGeminiAllowed(ok);
    if (ok) {
      setWantsGemini(false);
      void update((s) => ({ ...s, webmodeVariant: 'gemini' }));
    } else {
      setStatus({ kind: 'bad', text: `Access to gemini.google.com was not given, so checks still open in ${WEB_MODE_CHOICES[variant]}.` });
    }
  };

  const giveBack = async () => {
    const gone = await removeOrigin(GEMINI_SITE);
    setGeminiAllowed(!gone);
    if (gone && variant === 'gemini') void update((s) => ({ ...s, webmodeVariant: 'ai-mode' }));
    setStatus(gone ? { kind: 'ok', text: 'Access to gemini.google.com given back.' } : { kind: 'bad', text: 'The browser kept access to gemini.google.com.' });
  };

  const shown = wantsGemini ? 'gemini' : variant;

  return (
    <ProviderCard
      id={id}
      icon={<Globe size={16} />}
      title={PROVIDER_LABELS.webmode}
      subtitle={`No key · opens ${webModeSite(shown)} in a tab · History keeps the question, not the answer`}
      isDefault={settings.defaultProvider === 'webmode'}
      onMakeDefault={() => update((s) => ({ ...s, defaultProvider: 'webmode' }))}
    >
      <Row label="Where it opens" hint={HINT[shown]}>
        {(labelId) => (
          <select
            aria-labelledby={labelId}
            className="wys-input h-8 w-auto text-[12px]"
            value={shown}
            onChange={(e) => choose(e.target.value as WebModeVariant)}
          >
            {WEB_MODE_VARIANTS.map((v) => (
              <option key={v} value={v}>
                {WEB_MODE_CHOICES[v]}
              </option>
            ))}
          </select>
        )}
      </Row>
      {isChatVariant(shown) && (
        <Row
          label="Longest quote"
          hint={`How much of the selected text goes into the ${WEB_MODE_CHOICES[shown]} message, in characters. Longer quotes take longer to read before you press send.${shown === 'claude' ? ' claude.ai gets the text in its link, so a long quote in a non-Latin script may still be shortened.' : ''}`}
        >
          {(labelId) => (
            <select
              aria-labelledby={labelId}
              className="wys-input h-8 w-auto text-[12px]"
              value={settings.webmodeQuoteMax}
              onChange={(e) => {
                const n = Number(e.target.value);
                const next = CHAT_QUOTE_LIMITS.find((l) => l === n);
                if (next) void update((s) => ({ ...s, webmodeQuoteMax: next }));
              }}
            >
              {CHAT_QUOTE_LIMITS.map((n) => (
                <option key={n} value={n}>
                  {n.toLocaleString('en-US')}
                  {n === CHAT_QUOTE_MAX ? ' (default)' : ''}
                </option>
              ))}
            </select>
          )}
        </Row>
      )}
      {wantsGemini && (
        <div className="flex flex-col gap-1 py-2">
          <StatusLine status={status.kind === 'idle' ? { kind: 'bad', text: 'Gemini needs access to gemini.google.com to type the question in.' } : status} />
          <span className="flex gap-3">
            <TextAction onClick={() => void allowGemini()}>Allow gemini.google.com and use Gemini</TextAction>
            <TextAction onClick={() => choose(variant)}>Keep {WEB_MODE_CHOICES[variant]}</TextAction>
          </span>
        </div>
      )}
      {!wantsGemini && (
        <div className="flex flex-col gap-1 py-1">
          <StatusLine status={status} />
          {geminiAllowed && (
            <span>
              <TextAction onClick={() => void giveBack()}>Give back access to gemini.google.com</TextAction>
            </span>
          )}
        </div>
      )}
    </ProviderCard>
  );
}
