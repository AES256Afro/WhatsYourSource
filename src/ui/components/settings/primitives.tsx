import { createContext, useContext, useId, useState } from 'react';
import { Check } from '../Icons';

export function ProviderCard({
  id,
  icon,
  title,
  subtitle,
  subtitleTone,
  isDefault,
  onMakeDefault,
  disabled,
  children,
}: {
  /** DOM id so the error view and onboarding can scroll to and focus this card. */
  id?: string;
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  subtitleTone?: 'ok' | 'bad';
  isDefault: boolean;
  onMakeDefault?: () => void;
  disabled?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <section
      id={id}
      tabIndex={-1}
      aria-label={title}
      className={`flex flex-col gap-2.5 rounded-xl border p-3 outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-paper ${isDefault ? 'border-accent bg-accent-wash' : 'border-line'} ${disabled ? 'opacity-70' : ''}`}
    >
      <div className="flex items-center gap-2">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${isDefault ? 'bg-accent-fill text-white' : 'bg-surface-2 text-ink-2'}`}>
          {icon}
        </span>
        <span className="flex min-w-0 grow flex-col">
          <h2 className="m-0 text-[14px] leading-[18px] font-semibold">{title}</h2>
          {subtitle && (
            <span
              className={`inline-flex items-center gap-1 text-[11px] ${subtitleTone === 'ok' ? 'font-semibold text-ok' : subtitleTone === 'bad' ? 'font-semibold text-bad' : 'text-ink-2'}`}
            >
              {subtitleTone === 'ok' && <Check size={11} />}
              <span className="line-clamp-2">{subtitle}</span>
            </span>
          )}
        </span>
        {isDefault ? (
          <span className="rounded-full bg-accent-fill px-2 py-0.5 text-[11px] font-semibold text-white">Default</span>
        ) : (
          onMakeDefault &&
          !disabled && (
            <button className="wys-btn h-[30px] px-2.5 text-[12px]" onClick={onMakeDefault}>
              Make default<span className="wys-sr-only">: {title}</span>
            </button>
          )
        )}
      </div>
      {children}
    </section>
  );
}

/** A settings row: the label names the control (toggle or select) through `aria-labelledby`. */
export function Row({ label, hint, children }: { label: string; hint?: string; children: (labelId: string) => React.ReactNode }) {
  const labelId = useId();
  return (
    <div className="wys-row flex min-h-[40px] items-center gap-3 border-b border-surface-2 py-1.5 text-[13px] last:border-b-0">
      <span className="flex grow basis-0 flex-col">
        <span id={labelId}>{label}</span>
        {hint && <span className="text-[11px] text-ink-2">{hint}</span>}
      </span>
      <span className="wys-row-control flex shrink-0 justify-end">{children(labelId)}</span>
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  disabled,
  labelledBy,
  label,
}: {
  checked: boolean;
  onChange?: (v: boolean) => void;
  disabled?: boolean;
  labelledBy?: string;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={`relative h-5 w-9 shrink-0 rounded-full border-0 p-0 transition-colors ${checked ? 'bg-accent-fill' : 'bg-line-strong'} ${disabled ? 'opacity-50' : 'cursor-pointer'}`}
    >
      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${checked ? 'left-[18px]' : 'left-0.5'}`} />
    </button>
  );
}

/** Verify/Test outcome, announced and shown right where the button is. */
export function StatusLine({ status, idleText }: { status: Status; idleText?: string }) {
  const text = status.kind === 'checking' ? 'Checking…' : status.kind === 'idle' ? idleText : status.text;
  if (!text) return null;
  return (
    <p
      role="status"
      aria-live="polite"
      className={`m-0 text-[12px] leading-4 ${status.kind === 'ok' ? 'font-semibold text-ok' : status.kind === 'bad' ? 'font-semibold text-bad' : 'text-ink-2'}`}
    >
      {text}
    </p>
  );
}

/** How many settings saves have failed on this page; a field whose own save failed goes back to the stored value. */
export const SaveFailuresContext = createContext(0);

/**
 * Local draft that follows the committed value when it changes from outside (the React "derived
 * state" pattern). Call `committed()` when handing the draft to a save: if a save fails after that
 * and the stored value did not change, the draft goes back to it, while fields that were not saved
 * keep what is typed in them.
 */
export function useDraft(value: string): [string, (v: string) => void, () => void] {
  const failures = useContext(SaveFailuresContext);
  const [v, setV] = useState(value);
  const [prev, setPrev] = useState(value);
  const [sentAt, setSentAt] = useState<number | null>(null);
  if (prev !== value) {
    setPrev(value);
    setV(value);
    setSentAt(null);
  } else if (sentAt !== null && failures !== sentAt) {
    setSentAt(null);
    setV(value);
  }
  return [v, setV, () => setSentAt(failures)];
}

export function DebouncedTextarea({
  id,
  value,
  onCommit,
  placeholder,
  maxLength,
}: {
  id: string;
  value: string;
  onCommit: (v: string) => void;
  placeholder?: string;
  maxLength?: number;
}) {
  const [v, setV, committed] = useDraft(value);
  return (
    <textarea
      id={id}
      className="wys-input h-16 resize-none py-2 text-[12px]"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => {
        if (v === value) return;
        committed();
        onCommit(v);
      }}
      placeholder={placeholder}
      maxLength={maxLength}
    />
  );
}

/** Text input that writes to settings on blur/Enter, not on every keystroke. */
export function CommitInput({
  id,
  value,
  onCommit,
  type = 'text',
  placeholder,
  className = '',
  list,
  labelledBy,
}: {
  id: string;
  value: string;
  onCommit: (v: string) => void;
  type?: string;
  placeholder?: string;
  className?: string;
  list?: string;
  labelledBy?: string;
}) {
  const [v, setV, committed] = useDraft(value);
  const commit = () => {
    if (v === value) return;
    committed();
    onCommit(v.trim());
  };
  return (
    <input
      id={id}
      type={type}
      list={list}
      aria-labelledby={labelledBy}
      className={`wys-input ${className}`}
      value={v}
      placeholder={placeholder}
      autoComplete="off"
      spellCheck={false}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
    />
  );
}

export function SecretInput({ id, value, onCommit, placeholder }: { id: string; value: string; onCommit: (v: string) => void; placeholder?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="flex gap-2">
      <CommitInput id={id} type={show ? 'text' : 'password'} value={value} onCommit={onCommit} placeholder={placeholder} className="min-w-0 grow" />
      <button className="wys-btn px-2.5" type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide key' : 'Show key'}>
        {show ? 'Hide' : 'Show'}
      </button>
    </div>
  );
}

export type Status = { kind: 'idle' | 'checking' | 'ok' | 'bad'; text?: string };
