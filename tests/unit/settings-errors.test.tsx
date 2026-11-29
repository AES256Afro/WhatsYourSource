import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type Settings } from '@/lib/storage/settings';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const G = vi.hoisted(() => ({ loadFails: 0, saveFails: false }));

vi.mock('@/lib/storage/settings', async (orig) => {
  const real = await orig<typeof import('@/lib/storage/settings')>();
  return {
    ...real,
    loadSettings: async () => {
      if (G.loadFails > 0) {
        G.loadFails--;
        throw new Error('IndexedDB is not available');
      }
      return real.DEFAULT_SETTINGS;
    },
    updateSettings: async (mutate: (s: Settings) => Settings) => {
      if (G.saveFails) throw new Error('QuotaExceededError');
      return mutate(real.DEFAULT_SETTINGS);
    },
    onSettingsChanged: () => () => undefined,
  };
});

const { useSettings } = await import('@/ui/hooks/useSettings');

type Hook = ReturnType<typeof useSettings>;
function mount(): { current: () => Hook } {
  let latest: Hook | null = null;
  function Probe() {
    latest = useSettings();
    return null;
  }
  const root = createRoot(document.createElement('div'));
  act(() => root.render(<Probe />));
  return { current: () => latest! };
}
const flush = () => act(async () => new Promise((r) => setTimeout(r, 0)));

beforeEach(() => {
  G.loadFails = 0;
  G.saveFails = false;
});

describe('settings that cannot be read or saved say so', () => {
  it('a failed first read becomes an error with a working retry, not "Loading…" forever', async () => {
    G.loadFails = 1;
    const h = mount();
    await flush();
    expect(h.current().settings).toBeNull();
    expect(h.current().loadError).toContain('IndexedDB is not available');
    act(() => h.current().retry());
    await flush();
    expect(h.current().loadError).toBeNull();
    expect(h.current().settings).toEqual(DEFAULT_SETTINGS);
  });

  it('a failed save resolves to null, keeps the stored settings and bumps the remount key', async () => {
    const h = mount();
    await flush();
    G.saveFails = true;
    let r: Settings | null | undefined;
    await act(async () => {
      r = await h.current().update((s) => ({ ...s, providers: { ...s.providers, gemini: { ...s.providers.gemini, apiKey: 'typed' } } }));
    });
    expect(r).toBeNull();
    expect(h.current().saveError).toContain('QuotaExceededError');
    expect(h.current().saveFailures).toBe(1);
    expect(h.current().settings?.providers.gemini.apiKey).toBe('');
    // The next save that works clears the message.
    G.saveFails = false;
    await act(async () => {
      await h.current().update((s) => s);
    });
    expect(h.current().saveError).toBeNull();
  });
});
