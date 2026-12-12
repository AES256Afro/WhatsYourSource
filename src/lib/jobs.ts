import { browser } from 'wxt/browser';
import { clampInput, JobSchema, type CheckInput, type Job } from './messaging/protocol';

export type { Job } from './messaging/protocol';

/**
 * The background hands work to the side panel through `storage.session`, not messaging:
 * the panel may not be open yet when the user clicks, and a message to nobody is lost.
 * The panel reads the pending job on mount and listens for later ones.
 */
const KEY = 'pendingJob';

export async function enqueueJob(
  input: CheckInput,
  tabId?: number,
  windowId?: number,
  extra: { incognito?: boolean; surface?: Job['surface']; pick?: boolean } = {},
): Promise<Job> {
  const job: Job = { id: crypto.randomUUID(), createdAt: Date.now(), tabId, windowId, ...extra, input: clampInput(input) };
  await browser.storage.session.set({ [KEY]: job });
  return job;
}

/**
 * Which panel this is. A side panel / sidebar has no tab of its own and belongs to its window; the
 * fallback `sidepanel.html` *window* is itself a tab in a popup window, which no producer can know
 * the id of.
 */
export interface PanelContext {
  fallback: boolean;
  windowId?: number;
}

async function currentPanel(): Promise<PanelContext> {
  try {
    const self = await browser.tabs.getCurrent();
    if (self) return { fallback: true };
    return { fallback: false, windowId: (await browser.windows.getCurrent()).id };
  } catch {
    return { fallback: true };
  }
}

/** Panels are per window; a job for another window is somebody else's. */
export function jobIsForWindow(job: Job, windowId: number | undefined): boolean {
  return job.windowId == null || windowId == null || job.windowId === windowId;
}

/**
 * Whether this panel should run the job. A side panel takes its own window's jobs. The fallback window
 * takes only jobs routed to it; a job whose producer could not say where it went (no `surface`) is
 * still taken, as before, so it is never lost.
 */
export function jobIsForPanel(job: Job, panel: PanelContext): boolean {
  if (panel.fallback) return job.surface !== 'side';
  return job.surface !== 'window' && jobIsForWindow(job, panel.windowId);
}

const instanceId = crypto.randomUUID();

/**
 * Two panels can both be entitled to a job (a sidebar and a fallback window for the same browser
 * window). storage has no atomic test-and-set, so: write my claim unless someone else's is there,
 * wait a beat, and run only if my claim is still the one on record. Both contenders read the same
 * final value, so at most one runs.
 */
const CLAIM_KEY = 'jobClaim';

interface Claim {
  jobId: string;
  instance: string;
}
const claimOf = (v: unknown): Claim | null =>
  v && typeof v === 'object' && typeof (v as Claim).jobId === 'string' && typeof (v as Claim).instance === 'string' ? (v as Claim) : null;

// One key for the latest claim, not one per job: only one job is ever pending, and per-job keys were
// never removed, so every check left one behind for the rest of the browser session.
async function claimJob(id: string): Promise<boolean> {
  const before = claimOf((await browser.storage.session.get(CLAIM_KEY))[CLAIM_KEY]);
  if (before?.jobId === id && before.instance !== instanceId) return false;
  await browser.storage.session.set({ [CLAIM_KEY]: { jobId: id, instance: instanceId } satisfies Claim });
  await new Promise((r) => setTimeout(r, 80));
  const after = claimOf((await browser.storage.session.get(CLAIM_KEY))[CLAIM_KEY]);
  return after?.jobId === id && after.instance === instanceId;
}

/** A job nobody claimed (the panel closed first, a window failed to open) must not run hours later when a panel next mounts. */
const JOB_MAX_AGE_MS = 60_000;

export async function takeJob(): Promise<Job | null> {
  const r = await browser.storage.session.get(KEY);
  const parsed = JobSchema.safeParse(r[KEY]);
  if (!parsed.success) return null;
  if (Date.now() - parsed.data.createdAt > JOB_MAX_AGE_MS) {
    await browser.storage.session.remove(KEY);
    return null;
  }
  if (!jobIsForPanel(parsed.data, await currentPanel())) return null;
  if (!(await claimJob(parsed.data.id))) return null;
  await browser.storage.session.remove(KEY);
  return parsed.data;
}

export function onJob(cb: (job: Job) => void): () => void {
  const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area !== 'session') return;
    const change = changes[KEY];
    if (!change?.newValue) return;
    const parsed = JobSchema.safeParse(change.newValue);
    if (!parsed.success) return;
    void (async () => {
      if (!jobIsForPanel(parsed.data, await currentPanel())) return;
      if (!(await claimJob(parsed.data.id))) return;
      void browser.storage.session.remove(KEY).catch((e: unknown) => console.warn('[wys] could not clear the job', e));
      cb(parsed.data);
    })().catch((e: unknown) => console.warn('[wys] could not take the job', e));
  };
  browser.storage.onChanged.addListener(listener);
  return () => browser.storage.onChanged.removeListener(listener);
}
