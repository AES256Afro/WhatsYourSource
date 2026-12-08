import 'fake-indexeddb/auto';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { browser } from 'wxt/browser';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let el: HTMLDivElement;
let root: Root;
const ext = browser as unknown as { extension?: { inIncognitoContext?: boolean } };
let saved: typeof ext.extension;
beforeEach(() => {
  saved = ext.extension;
  el = document.createElement('div');
  document.body.append(el);
  root = createRoot(el);
});
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  ext.extension = saved;
});

describe('S5-C26: History in a Firefox private window', () => {
  it('says why it is empty instead of showing an empty list', async () => {
    ext.extension = { ...(saved ?? {}), inIncognitoContext: true };
    const { HistoryView } = await import('@/ui/components/HistoryView');
    await act(async () => root.render(<HistoryView onOpen={() => undefined} />));
    expect(el.textContent).toContain('can’t be shown in a private window');
    expect(el.textContent).not.toContain('No saved checks yet');
  });
});
