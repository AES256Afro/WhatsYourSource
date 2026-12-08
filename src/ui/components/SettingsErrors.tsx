import { useEffect, useRef } from 'react';

/** Shown in place of a page whose settings could not be read, with a way to try again. */
export function SettingsLoadError({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-2 p-4 text-[13px]">
      <p className="m-0 font-semibold text-bad">Your settings could not be read.</p>
      <p className="m-0 text-ink-2 wrap-anywhere">{error}</p>
      <button className="wys-btn" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

/** What a save error means, in words; the exception text stays available under "Details". */
export function plainSaveError(error: string): string {
  if (/quota|no space|disk/i.test(error)) return 'The browser has no room left for this extension’s data. Free some space, or delete saved pages in History.';
  if (/invalid|expected|too_big|too_small|zod/i.test(error)) return 'The value was not accepted. Check what you typed.';
  if (/closed|blocked|version|abort/i.test(error)) return 'The browser’s storage was busy or closed. Try again.';
  return 'The browser refused to store it.';
}

/**
 * A change that did not reach storage: said once, at the top, until dismissed or the next save works.
 * Closing it puts focus back where it was when the error appeared, not on the page body.
 */
export function SettingsSaveError({ error, onDismiss, onRetry }: { error: string; onDismiss: () => void; onRetry?: () => Promise<unknown> }) {
  const returnTo = useRef<Element | null>(null);
  useEffect(() => {
    returnTo.current = document.activeElement;
  }, []);
  const restoreFocus = () => {
    const el = returnTo.current;
    // After the banner unmounts; the element may have been replaced by then.
    setTimeout(() => {
      if (el instanceof HTMLElement && el.isConnected) el.focus();
      else document.querySelector<HTMLElement>('main h1, main h2, h1, h2')?.focus();
    }, 0);
  };
  return (
    <div role="alert" className="flex items-start gap-2 border-b border-line bg-bad-soft px-3.5 py-2 text-[12px] leading-4">
      <div className="flex grow flex-col gap-1 wrap-anywhere">
        <p className="m-0">
          <span className="font-semibold text-bad">Your last change was not saved.</span> <span className="text-ink-2">{plainSaveError(error)}</span>
        </p>
        <details className="text-[11px] text-ink-2">
          <summary className="cursor-pointer">Details</summary>
          {error}
        </details>
      </div>
      {onRetry && (
        <button
          className="wys-btn h-7 px-2 text-[12px]"
          onClick={() => {
            restoreFocus();
            void onRetry();
          }}
        >
          Try again
        </button>
      )}
      <button
        className="wys-btn h-7 px-2 text-[12px]"
        onClick={() => {
          restoreFocus();
          onDismiss();
        }}
      >
        Dismiss
      </button>
    </div>
  );
}
