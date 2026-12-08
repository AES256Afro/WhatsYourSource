import { useCallback, useEffect, useRef, useState } from 'react';
import { loadSettings, onSettingsChanged, updateSettings, type Settings } from '@/lib/storage/settings';

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * The settings for an extension page. Reads and writes go to the extension's database (or, in a
 * Firefox private window, through the background), and either can fail: the error is kept here so
 * the page can say so instead of showing "Loading…" forever or a change that was never stored.
 */
export function useSettings() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  // Bumped when a save fails, so a settings view keyed on it remounts and its fields show what is
  // really stored rather than the text that was not saved.
  const [saveFailures, setSaveFailures] = useState(0);
  const [attempt, setAttempt] = useState(0);
  // The change that failed, so Try again can send it once more.
  const failed = useRef<((s: Settings) => Settings) | null>(null);

  useEffect(() => {
    let alive = true;
    loadSettings().then(
      (s) => alive && setSettings(s),
      (e: unknown) => alive && setLoadError(message(e)),
    );
    const off = onSettingsChanged((s) => alive && setSettings(s));
    return () => {
      alive = false;
      off();
    };
  }, [attempt]);

  /** Resolves to the saved settings, or null when the save failed (the error is then in `saveError`). */
  const update = useCallback(async (mutate: (s: Settings) => Settings): Promise<Settings | null> => {
    try {
      const next = await updateSettings(mutate);
      setSettings(next);
      setSaveError(null);
      failed.current = null;
      return next;
    } catch (e) {
      failed.current = mutate;
      setSaveError(message(e));
      setSaveFailures((n) => n + 1);
      return null;
    }
  }, []);

  const retry = useCallback(() => {
    setLoadError(null);
    setAttempt((n) => n + 1);
  }, []);
  const dismissSaveError = useCallback(() => {
    failed.current = null;
    setSaveError(null);
  }, []);
  /** Sends the change that failed again. */
  const retrySave = useCallback(() => (failed.current ? update(failed.current) : Promise.resolve(null)), [update]);

  return { settings, update, loadError, retry, saveError, saveFailures, dismissSaveError, retrySave };
}

/** The `update` function from `useSettings`, for components that receive it as a prop. */
export type UpdateSettings = ReturnType<typeof useSettings>['update'];
