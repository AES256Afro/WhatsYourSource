import { useEffect, useRef } from 'react';
import type { CheckInput } from '@/lib/messaging/protocol';
import type { CheckErrorCode, RunError } from '@/lib/pipeline/runCheck';
import type { ProviderId } from '@/lib/storage/settings';
import { hostOf } from '@/lib/util/url';
import { webModeName, type WebModeVariant } from '@/lib/webMode';
import { localServer } from '@/lib/providers/localModels';
import { Alert, External, Refresh, Sliders } from './Icons';
import { InputCard } from './InputCard';

/** What to do next, per error code; `null` when the message says it all. Never repeats the message itself. */
const HINT: Record<CheckErrorCode, string | null> = {
  'no-key': 'Add an API key in Settings, or open the check on the web with the button below; that needs no key.',
  auth: 'Check the key in Settings.',
  quota: 'Wait a minute, pick the cheaper model, or try another provider.',
  network: 'Check your connection; a content blocker or proxy can also stop the request.',
  blocked: 'Try a shorter selection or a different provider.',
  'bad-request': 'Often an unknown model name: check the model in Settings.',
  server: 'Try again in a moment.',
  empty: 'For a local model, give it a bigger context window or a shorter selection; otherwise try again or another provider.',
  cancelled: null,
  'image-permission': 'Allow access to that host once and try again, or make sure the image is visible on screen so a screenshot can be used.',
  image: 'Try opening the image in its own tab and checking it from there.',
  'image-page-closed': 'Open the page the image was on, then right-click the image → Fact-check this image.',
  unknown: 'Try again. If it keeps failing, open Settings and press Verify on the provider, or open the check on the web below.',
  unsupported: 'Pick a model that can see images (for Ollama or LM Studio a “vision” or “-VL” model), or use Gemini or Claude for image checks.',
};

function hintFor(error: RunError): string | null {
  const base = HINT[error.code];
  const local = error.provider === 'openai-compat' && error.endpoint && localServer(error.endpoint).isLocal;
  if (local && (error.code === 'network' || error.code === 'server')) {
    return 'Is Ollama or LM Studio running, with a model loaded? Open Settings and press Verify on the local model card.';
  }
  if (!base) return null;
  if (error.code === 'auth' && error.provider === 'gemini') return `${base} Keys from Google AI Studio start with "AIza".`;
  if (error.code === 'auth' && error.provider === 'anthropic') return `${base} Anthropic keys start with "sk-ant-".`;
  return base;
}

export function ErrorView({
  input,
  error,
  onRetry,
  onSettings,
  onAllowHost,
  onNewCheck,
  webmodeVariant,
  onWebMode,
}: {
  input: CheckInput;
  error: RunError;
  webmodeVariant: WebModeVariant;
  /** Opens a web check and reports how it went (App's status line). */
  onWebMode: (input: CheckInput) => Promise<void>;
  onRetry: () => void;
  /** Opens Settings, scrolled to the provider that failed when known. */
  onSettings: (provider?: ProviderId) => void;
  onAllowHost?: () => void;
  onNewCheck?: () => void;
}) {
  const host = input.kind === 'image' ? hostOf(input.srcUrl) : '';
  const hint = hintFor(error);
  const banner = useRef<HTMLDivElement>(null);
  useEffect(() => {
    banner.current?.focus();
  }, []);
  if (error.code === 'cancelled') {
    // The user asked for this: a quiet card, not an alert.
    return (
      <div className="flex flex-col gap-3.5 p-3.5">
        <InputCard input={input} clamp />
        <div
          ref={banner}
          tabIndex={-1}
          role="status"
          className="wys-card flex flex-col gap-1 p-3 outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
        >
          <h2 className="m-0 text-[14px] leading-[18px] font-semibold">Check cancelled</h2>
          <span className="text-[12px] leading-4 text-ink-2">Nothing was saved. Run it again, or start a new check.</span>
        </div>
        <div className="flex gap-2">
          <button className="wys-btn wys-btn-primary grow" onClick={onRetry}>
            <Refresh size={15} /> Run it again
          </button>
          {onNewCheck && (
            <button className="wys-btn grow" onClick={onNewCheck}>
              New check
            </button>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3.5 p-3.5">
      <InputCard input={input} clamp />
      <div
        ref={banner}
        tabIndex={-1}
        role="alert"
        className="flex gap-2.5 rounded-xl border border-bad-line bg-bad-soft p-3 outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
      >
        <Alert size={20} className="mt-px shrink-0 text-bad" />
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="m-0 text-[16px] leading-[20px] font-semibold text-bad">Couldn’t complete the check</h2>
          <span className="text-[13px] leading-[18px] text-bad-ink">{error.message}</span>
          {error.details && <span className="text-[11px] leading-[15px] text-bad-ink wrap-break-word">{error.details}</span>}
        </div>
      </div>
      {hint && <p className="wys-measure m-0 text-[13px] leading-[18px] text-ink-2">{hint}</p>}
      {onAllowHost && host && (
        <button className="wys-btn wys-btn-primary" onClick={onAllowHost}>
          Allow access to {host} and retry
        </button>
      )}
      <div className="flex gap-2">
        <button className="wys-btn grow" onClick={onRetry}>
          <Refresh size={15} /> Try again
        </button>
        <button className="wys-btn grow" onClick={() => onSettings(error.provider)}>
          <Sliders size={15} /> Open Settings
        </button>
      </div>
      <button type="button" className="wys-btn" onClick={() => void onWebMode(input)}>
        Open in {webModeName(webmodeVariant)} instead <External size={14} />
      </button>
    </div>
  );
}
