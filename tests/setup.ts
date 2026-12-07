import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { resetSettingsDbForTests } from '@/lib/storage/settingsStore';
import { resetSettingsForTests } from '@/lib/storage/settings';

// Settings live in IndexedDB: every test starts with an empty settings database, as with fakeBrowser.reset().
beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  resetSettingsDbForTests();
  resetSettingsForTests();
});

// The fake browser has no permission events; views that follow a grant (Settings → On the web) add listeners.
for (const event of [fakeBrowser.permissions.onAdded, fakeBrowser.permissions.onRemoved]) {
  Object.assign(event, { addListener: () => undefined, removeListener: () => undefined, hasListener: () => false });
}
