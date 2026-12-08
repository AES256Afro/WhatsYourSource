import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { plainSaveError, SettingsSaveError } from '@/ui/components/SettingsErrors';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let el: HTMLDivElement;
let root: Root;
beforeEach(() => {
  el = document.createElement('div');
  document.body.append(el);
  root = createRoot(el);
});
afterEach(() => {
  act(() => root.unmount());
  el.remove();
});

describe('S1-U12: a failed settings save', () => {
  it('says what went wrong in words, keeping the exception under Details', () => {
    expect(plainSaveError("Failed to execute 'put': QuotaExceededError")).toMatch(/no room left/);
    expect(plainSaveError('Invalid input: expected string')).toMatch(/not accepted/);
    expect(plainSaveError('weird')).toBe('The browser refused to store it.');
  });

  it('offers Try again and puts focus back on the field that was being edited', async () => {
    const field = document.createElement('input');
    document.body.append(field);
    field.focus();
    const onRetry = vi.fn(async () => undefined);
    await act(async () => root.render(<SettingsSaveError error="QuotaExceededError" onDismiss={() => undefined} onRetry={onRetry} />));
    expect(el.textContent).toContain('no room left');
    expect(el.querySelector('details')?.textContent).toContain('QuotaExceededError');
    const retry = [...el.querySelectorAll('button')].find((b) => b.textContent === 'Try again')!;
    retry.focus();
    await act(async () => {
      retry.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(onRetry).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(field);
    field.remove();
  });
});
