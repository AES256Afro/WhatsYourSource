import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { hasOrigin, requestOrigin } from '@/lib/permissions';
import { PROVIDER_LABELS } from '@/lib/providers/registry';
import type { Settings } from '@/lib/storage/settings';
import { webModeSite, type WebModeVariant } from '@/lib/webMode';
import { TextAction } from '../common';
import { Globe } from '../Icons';
import { ProviderCard, Row, StatusLine, type Status } from './primitives';
import type { UpdateSettings } from '../../hooks/useSettings';

const GEMINI_SITE = 'https://gemini.google.com/';

const HINT: Record<WebModeVariant, string> = {
  'ai-mode': 'Google AI Mode answers in a conversation.',
  overview: 'A normal Google search, with its AI Overview above the results.',
  claude: 'A new claude.ai chat with the question filled in. You press send; it runs on your Claude plan.',
  gemini: 'Gemini with the question filled in (needs access to gemini.google.com). You press send; it runs on your Google plan.',
};

/** "On the web": no key, the check opens in a new tab on the site picked here (lib/webMode.ts). */
export function WebModeCard({ id, settings, update }: { id: string; settings: Settings; update: UpdateSettings }) {
  const variant = settings.webmodeVariant;
  // null while unknown, so nothing flashes "needs access" before the first read.
  const [geminiAllowed, setGeminiAllowed] = useState<boolean | null>(null);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  useEffect(() => {
    if (variant !== 'gemini') return;
    let live = true;
    const read = () => void hasOrigin(GEMINI_SITE).then((ok) => live && setGeminiAllowed(ok));
    read();
    // Access can be taken back from the browser's extension page while Settings is open.
    browser.permissions.onRemoved.addListener(read);
    browser.permissions.onAdded.addListener(read);
    return () => {
      live = false;
      browser.permissions.onRemoved.removeListener(read);
      browser.permissions.onAdded.removeListener(read);
    };
  }, [variant]);

  /** Must run inside the click or change that asked for it: the browser shows its own prompt. */
  const allowGemini = async (): Promise<boolean> => {
    const ok = await requestOrigin(GEMINI_SITE);
    setGeminiAllowed(ok);
    setStatus(
      ok ? { kind: 'idle' } : { kind: 'bad', text: 'Access to gemini.google.com was not given. Gemini will open, but the question will not be typed in.' },
    );
    return ok;
  };

  return (
    <ProviderCard
      id={id}
      icon={<Globe size={16} />}
      title={PROVIDER_LABELS.webmode}
      subtitle={`No key · opens ${webModeSite(variant)} in a tab · not saved to history`}
      isDefault={settings.defaultProvider === 'webmode'}
      onMakeDefault={() => update((s) => ({ ...s, defaultProvider: 'webmode' }))}
    >
      <Row label="Where it opens" hint={HINT[variant]}>
        {(labelId) => (
          <select
            aria-labelledby={labelId}
            className="wys-input h-8 w-auto text-[12px]"
            value={variant}
            onChange={(e) => {
              // Read now: by the time the updater runs, React has put the old value back in the control.
              const next = e.target.value as WebModeVariant;
              setStatus({ kind: 'idle' });
              // Asked for here, during the change, while the browser still counts it as the user's action.
              if (next === 'gemini') void allowGemini();
              void update((s) => ({ ...s, webmodeVariant: next }));
            }}
          >
            <option value="ai-mode">Google AI Mode</option>
            <option value="overview">Google search with AI Overview</option>
            <option value="claude">claude.ai</option>
            <option value="gemini">Gemini app</option>
          </select>
        )}
      </Row>
      {variant === 'gemini' && geminiAllowed === false && (
        <div className="flex flex-col gap-1 py-2">
          <StatusLine status={status.kind === 'idle' ? { kind: 'bad', text: 'Needs access to gemini.google.com to type the question in.' } : status} />
          <span>
            <TextAction onClick={() => void allowGemini()}>Allow gemini.google.com</TextAction>
          </span>
        </div>
      )}
    </ProviderCard>
  );
}
