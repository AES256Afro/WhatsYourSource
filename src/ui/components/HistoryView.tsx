import { useEffect, useMemo, useRef, useState } from 'react';
import { clearHistory, eachEntry, enforceSnapshotCap, exportAll, listEntries, storageStats, type HistoryEntry } from '@/lib/history/db';
import { CSV_HEAD, csvLine, downloadBlob } from '@/lib/history/export';
import { importHistory, type ImportReport } from '@/lib/history/import';
import { localDay } from '@/lib/history/row';
import { dayLabel } from './RecentList';
import { useActionError } from '../hooks/useActionError';
import type { CheckInput } from '@/lib/messaging/protocol';
import { Label } from './common';
import { HistoryRow } from './HistoryRow';
import { Camera } from './Icons';
import { DEFAULT_SETTINGS, inPrivateExtensionPage } from '@/lib/storage/settings';

type KindFilter = CheckInput['kind'] | 'all';
const PAGE = 100;

export function HistoryView({
  onOpen,
  refreshKey,
  snapshotCapMb = DEFAULT_SETTINGS.history.maxMb,
  onImported,
}: {
  onOpen: (id: string) => void;
  refreshKey?: number;
  /** Settings → History's cap on saved pages, applied after an import as after a check. */
  snapshotCapMb?: number;
  onImported?: () => void;
}) {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<KindFilter>('all');
  const [withSnapshot, setWithSnapshot] = useState(false);
  const [items, setItems] = useState<HistoryEntry[] | null>(null);
  // A failed read (the database could not open) shows a line with a retry, never "Loading…" forever.
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const filterSeq = useRef(0);
  const [stats, setStats] = useState<{ checks: number; web: number; snapshotBytes: number } | null>(null);
  const [tick, setTick] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const [privateWindow] = useState(inPrivateExtensionPage);
  useEffect(() => {
    heading.current?.focus();
  }, []);

  // Typing should not scan the store on every keystroke.
  const [debouncedQuery, setDebouncedQuery] = useState(query);
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query), 180);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    let alive = true;
    filterSeq.current++;
    listEntries({ query: debouncedQuery, kind, withSnapshot, limit: PAGE + 1 }).then(
      (r) => {
        if (!alive) return;
        setLoadError(null);
        setHasMore(r.length > PAGE);
        setItems(r.slice(0, PAGE));
      },
      (e: unknown) => {
        console.warn('[wys] could not read history', e);
        if (alive) setLoadError('Couldn’t read your history.');
      },
    );
    return () => {
      alive = false;
    };
  }, [debouncedQuery, kind, withSnapshot, tick, refreshKey]);

  useEffect(() => {
    let alive = true;
    storageStats().then(
      (s) => alive && setStats(s),
      () => undefined, // the footer line is optional; the list reports a failed read
    );
    return () => {
      alive = false;
    };
  }, [tick, refreshKey]);

  const { error: actionError, guard } = useActionError();
  const loadMore = guard('Loading older checks', async () => {
    const last = items?.[items.length - 1];
    if (!last || loadingMore) return;
    const seq = filterSeq.current; // the filters this request belongs to
    setLoadingMore(true);
    try {
      const r = await listEntries({ query: debouncedQuery, kind, withSnapshot, limit: PAGE + 1, before: last.createdAt, beforeId: last.id });
      if (seq !== filterSeq.current) return; // filters changed meanwhile; the effect replaced the list
      setHasMore(r.length > PAGE);
      setItems((cur) => [...(cur ?? []), ...r.slice(0, PAGE)]);
    } finally {
      setLoadingMore(false);
    }
  });

  const groups = useMemo(() => groupByDay(items ?? []), [items]);

  // The last export or import, said in the footer for a few seconds.
  const [notice, setNotice] = useState<string | null>(null);
  const showNotice = (text: string, ms = 4000) => {
    setNotice(text);
    setTimeout(() => setNotice((cur) => (cur === text ? null : cur)), ms);
  };
  const total = stats ? stats.checks + stats.web : null;
  const clearAll = guard('Clear all', async () => {
    if (!confirm('Delete all saved checks and page snapshots? This cannot be undone.')) return;
    await clearHistory();
    setTick((t) => t + 1);
  });
  // The table follows the search box and the filter, so "everything about X" is one export away.
  const exportCsv = guard('Export', async () => {
    // A page at a time, 200 lines to a Blob: the heap never holds the whole history, and a few
    // dozen parts build faster than one per line.
    const parts: BlobPart[] = [CSV_HEAD];
    let n = 0;
    let batch = '';
    for await (const c of eachEntry({ query: debouncedQuery, kind, withSnapshot })) {
      batch += csvLine(c);
      if (++n % 200 === 0) {
        parts.push(new Blob([batch]));
        batch = '';
      }
    }
    if (batch) parts.push(new Blob([batch]));
    // Say so when the search or a filter narrowed it: the file looks the same either way.
    const filtered = !!debouncedQuery.trim() || kind !== 'all' || withSnapshot;
    downloadBlob(new Blob(parts, { type: 'text/csv;charset=utf-8' }), `whatsyoursource-checks${filtered ? '-filtered' : ''}-${localDay()}.csv`);
    showNotice(
      filtered && total != null
        ? `Exported ${n} matching check${n === 1 ? '' : 's'} (of ${total})`
        : `Exported ${n} check${n === 1 ? '' : 's'} as a spreadsheet`,
    );
  });
  const exportJson = guard('Export', async () => {
    downloadBlob(await exportAll(), `whatsyoursource-history-${localDay()}.json`);
  });

  const fileInput = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const importFile = (file: File) =>
    void guard('Import', async () => {
      setImporting(true);
      setNotice('Importing…');
      try {
        const report = await importHistory(file, (r) => setNotice(`Importing… ${r.added + r.present + r.unreadable} read`));
        // An import can bring more saved pages than Settings → History allows; the oldest go, as after a check.
        await enforceSnapshotCap(snapshotCapMb * 1024 * 1024).catch((e: unknown) => console.warn('[wys] could not trim saved pages', e));
        showNotice(importNotice(report), 10_000);
        setTick((t) => t + 1);
        onImported?.();
      } catch (e) {
        setNotice(null);
        throw e;
      } finally {
        setImporting(false);
      }
    })();

  return (
    <div className="flex h-full flex-col">
      <div className="flex grow flex-col gap-2.5 overflow-y-auto p-3.5">
        <div className="flex items-center gap-2">
          <h1 ref={heading} tabIndex={-1} className="m-0 text-[18px] font-bold outline-none">
            History
          </h1>
          <span className="grow" />
          {stats && (
            <span className="text-[12px] text-ink-2">
              {total} {total === 1 ? 'check' : 'checks'}
            </span>
          )}
        </div>
        <label htmlFor="wys-hsearch" className="wys-sr-only">
          Search history
        </label>
        <input id="wys-hsearch" type="search" className="wys-input" placeholder="Search checks…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by kind">
          {(
            [
              ['all', 'All'],
              ['text', 'Text'],
              ['image', 'Image'],
              ['post', 'Post'],
              ['page', 'Page'],
            ] as [KindFilter, string][]
          ).map(([k, label]) => (
            <button
              key={k}
              aria-pressed={kind === k}
              className={`h-7 shrink-0 rounded-full border px-2.5 text-[12px] font-medium ${kind === k ? 'border-accent bg-accent-soft text-accent' : 'border-line-strong bg-paper text-ink-2'}`}
              onClick={() => setKind(k)}
            >
              {label}
            </button>
          ))}
          <button
            className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[12px] font-medium ${withSnapshot ? 'border-accent bg-accent-soft text-accent' : 'border-line-strong bg-paper text-ink-2'}`}
            onClick={() => setWithSnapshot((v) => !v)}
            aria-pressed={withSnapshot}
          >
            <Camera size={12} /> With snapshot
          </button>
        </div>

        {privateWindow ? (
          <div className="rounded-xl border border-dashed border-line-strong p-4 text-center text-[13px] text-ink-2">
            History is kept in your regular windows and can’t be shown in a private window. Checks made here are not saved.
          </div>
        ) : loadError && items === null ? (
          <div role="alert" className="flex items-center gap-2 text-[13px] text-bad">
            <span className="grow">{loadError}</span>
            <button className="wys-btn h-8 px-3 text-[12px]" onClick={() => setTick((t) => t + 1)}>
              Try again
            </button>
          </div>
        ) : items === null ? (
          <div className="text-[13px] text-ink-2">Loading…</div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line-strong p-4 text-center text-[13px] text-ink-2">
            {debouncedQuery || kind !== 'all' || withSnapshot
              ? 'Nothing matches.'
              : 'No saved checks yet. Checks you run appear here: with a key or local model, the whole answer; opened on the web, what you asked and where.'}
          </div>
        ) : (
          groups.map((g) => (
            <div key={g.label} className="flex flex-col gap-1.5">
              <Label>{g.label}</Label>
              {g.items.map((c) => (
                <HistoryRow key={c.id} check={c} onOpen={() => onOpen(c.id)} />
              ))}
            </div>
          ))
        )}
        {hasMore && (
          <button className="wys-btn" disabled={loadingMore} onClick={() => void loadMore()}>
            {loadingMore ? 'Loading…' : 'Load older checks'}
          </button>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 border-t border-line bg-paper px-3.5 py-2.5 text-[11px] text-ink-2">
        <span role="status" className={`min-w-0 basis-full truncate ${actionError || loadError ? 'text-bad' : ''}`}>
          {actionError ?? (items !== null ? loadError : null) ?? notice ?? (stats ? `${fmtBytes(stats.snapshotBytes)} of saved pages` : '')}
        </span>
        <span className="grow" />
        <button
          className="wys-btn h-8 px-3 text-[12px]"
          onClick={exportCsv}
          disabled={!items?.length}
          aria-label="Export the matching checks as a spreadsheet (CSV)"
          aria-describedby="wys-export-note"
        >
          Spreadsheet
        </button>
        <button
          className="wys-btn h-8 px-3 text-[12px]"
          onClick={exportJson}
          disabled={!(total ?? items?.length)}
          aria-label="Export all checks as JSON"
          aria-describedby="wys-export-note"
        >
          Export all (JSON)
        </button>
        <button
          className="wys-btn h-8 px-3 text-[12px]"
          onClick={() => fileInput.current?.click()}
          // A private window's pages keep their own database, gone when the window closes.
          disabled={importing || privateWindow}
          aria-label="Import checks from a JSON export"
          aria-describedby="wys-export-note"
        >
          Import
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          className="hidden"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ''; // the same file can be picked again
            if (file) importFile(file);
          }}
        />
        <button className="wys-btn h-8 px-3 text-[12px] text-bad" onClick={clearAll} disabled={!(total ?? items?.length)}>
          Clear all
        </button>
        <p id="wys-export-note" className="m-0 basis-full text-[11px] leading-4 text-ink-2">
          Spreadsheet: the checks shown above, one row each, for Excel, Sheets or Numbers. JSON: every check with the text of its saved page, no screenshots or
          settings. Import reads a JSON export back and skips checks already here.
        </p>
      </div>
    </div>
  );
}

/** What an import did, in one line. */
export function importNotice(r: ImportReport): string {
  const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
  const parts = [
    r.added ? `Imported ${n(r.added, 'check')}` : r.present ? 'Nothing new to import' : 'No checks found in the file',
    r.present ? `${n(r.present, 'was', 'were')} already in History` : '',
    r.unreadable ? `${n(r.unreadable, 'row')} couldn’t be read` : '',
    r.withoutPage ? `${n(r.withoutPage, 'check')} without the saved page (out of space)` : '',
  ];
  return parts.filter(Boolean).join('. ') + '.';
}

function groupByDay(items: HistoryEntry[]): { label: string; items: HistoryEntry[] }[] {
  const groups = new Map<string, HistoryEntry[]>();
  for (const c of items) {
    const label = dayLabel(c.createdAt);
    groups.set(label, [...(groups.get(label) ?? []), c]);
  }
  return Array.from(groups, ([label, items]) => ({ label, items }));
}

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
