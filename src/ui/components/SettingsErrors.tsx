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

/** A change that did not reach storage: said once, at the top, until dismissed or the next save works. */
export function SettingsSaveError({ error, onDismiss }: { error: string; onDismiss: () => void }) {
  return (
    <div role="alert" className="flex items-start gap-2 border-b border-line bg-bad-soft px-3.5 py-2 text-[12px] leading-4">
      <p className="m-0 grow wrap-anywhere">
        <span className="font-semibold text-bad">Your last change was not saved.</span> <span className="text-ink-2">{error}</span>
      </p>
      <button className="wys-btn h-7 px-2 text-[12px]" onClick={onDismiss}>
        Dismiss
      </button>
    </div>
  );
}
