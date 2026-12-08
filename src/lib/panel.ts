import { browser } from 'wxt/browser';

interface PanelApis {
  sidePanel?: { open(opts: { windowId?: number; tabId?: number }): Promise<void> };
  sidebarAction?: { open(): Promise<void> };
}

/**
 * Open the side panel (Chrome) or sidebar (Firefox) for a tab. Must be called synchronously inside
 * a user-gesture handler, with no `await` before it, or both browsers refuse. Falls back to a
 * detached popup window when neither API exists or the call is rejected. `beforeWindow` runs just
 * before that window opens or is focused: the toolbar popup closes as soon as it loses focus, so
 * anything it still has to write must be written then.
 */
export function openPanelSync(tab: { id?: number; windowId?: number } | undefined, onNoApi?: () => void, beforeWindow?: () => Promise<void>): Promise<void> {
  const apis = browser as unknown as PanelApis;
  const fallback = async () => {
    await beforeWindow?.().catch(() => undefined);
    // Reuse a panel window we already opened rather than stacking a new one per click.
    const url = browser.runtime.getURL('/sidepanel.html');
    try {
      const wins = await browser.windows.getAll({ populate: true, windowTypes: ['popup'] });
      const mine = wins.find((w) => w.tabs?.some((t) => t.url?.startsWith(url)));
      if (mine?.id != null) {
        await browser.windows.update(mine.id, { focused: true });
        return;
      }
    } catch {
      /* fall through */
    }
    await browser.windows.create({ url, type: 'popup', width: 420, height: 840 });
  };
  try {
    if (apis.sidePanel?.open) {
      const opts = tab?.windowId != null ? { windowId: tab.windowId } : { tabId: tab?.id };
      return apis.sidePanel.open(opts).catch((e: unknown) => {
        console.warn('[wys] sidePanel.open failed, opening a window instead', e);
        return fallback();
      });
    }
    if (apis.sidebarAction?.open) {
      return apis.sidebarAction.open().catch((e: unknown) => {
        console.warn('[wys] sidebarAction.open failed, opening a window instead', e);
        return fallback();
      });
    }
  } catch (e) {
    console.warn('[wys] no side panel API', e);
  }
  if (onNoApi) {
    onNoApi();
    return Promise.resolve();
  }
  return fallback();
}

/**
 * `openPanelSync`, then which panel it was: the side panel/sidebar in the tab's window, or the
 * fallback `sidepanel.html` window. A job tagged with this goes to the panel that just opened,
 * never to some other panel window that happens to be open. Undefined when `onNoApi` took over:
 * whoever it asked opens the panel later, so which one is not known here.
 */
export function openPanel(
  tab: { id?: number; windowId?: number } | undefined,
  onNoApi?: () => void,
  beforeWindow?: () => Promise<void>,
): Promise<'side' | 'window' | undefined> {
  let handedOff = false;
  const noApi = onNoApi
    ? () => {
        handedOff = true;
        onNoApi();
      }
    : undefined;
  return openPanelSync(tab, noApi, beforeWindow).then(
    () => (handedOff ? undefined : fallbackWindowFocused().then((fallback) => (fallback ? 'window' : 'side'))),
    () => 'side' as const,
  );
}

/** The fallback ends with its popup `sidepanel.html` window focused; a side panel leaves the user's window focused. */
async function fallbackWindowFocused(): Promise<boolean> {
  try {
    const win = await browser.windows.getLastFocused({ populate: true });
    const url = browser.runtime.getURL('/sidepanel.html');
    return win.type === 'popup' && !!win.tabs?.some((t) => t.url?.startsWith(url));
  } catch {
    return false;
  }
}
