import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { CommitInput, SaveFailuresContext } from '@/ui/components/settings/primitives';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

/** Two fields over stored values that never change: every save "fails". */
function Harness({ onFail }: { onFail: (bump: () => void) => void }) {
  const [failures, setFailures] = useState(0);
  onFail(() => setFailures((n) => n + 1));
  return (
    <SaveFailuresContext.Provider value={failures}>
      <CommitInput id="a" value="stored-a" onCommit={() => undefined} />
      <CommitInput id="b" value="stored-b" onCommit={() => undefined} />
    </SaveFailuresContext.Provider>
  );
}

function type(el: HTMLInputElement, text: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  set.call(el, text);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('S1-U11: a failed save resets only the field that was saved', () => {
  it('keeps typing in other fields and keeps focus', () => {
    let fail: () => void = () => undefined;
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    act(() => root!.render(<Harness onFail={(b) => (fail = b)} />));
    const a = document.getElementById('a') as HTMLInputElement;
    const b = document.getElementById('b') as HTMLInputElement;

    act(() => type(b, 'typing in b'));
    act(() => type(a, 'new a'));
    act(() => {
      a.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    b.focus();
    act(() => fail());

    expect(a.value).toBe('stored-a');
    expect(b.value).toBe('typing in b');
    expect(document.activeElement).toBe(b);
    expect(document.getElementById('b')).toBe(b);
  });
});
