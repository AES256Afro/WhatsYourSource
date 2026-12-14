import { useRef, useState, type Ref } from 'react';
import { readingUrl, type AccountRef } from '@/lib/account/account';
import { readAccountPosts, type ReadTab } from '@/lib/account/read';
import type { AccountPosts, CheckInput } from '@/lib/messaging/protocol';
import type { Ask } from '@/lib/pipeline/question';
import { Label } from './common';
import { External, Search } from './Icons';

export interface AccountHold {
  account: AccountRef;
  tabId: number | null;
}

/**
 * Home's main card when a question about the account is picked: whose posts, where they will be
 * read, and the button that reads them and starts the check.
 */
export function AccountCard({
  account,
  ask,
  tab,
  providerLabel,
  ready,
  webName,
  onRun,
  onSettings,
  onHold,
  buttonRef,
}: {
  account: AccountRef;
  /** The account question, with its topic. */
  ask: Ask;
  /** The user's tab: the reading tab opens beside it. */
  tab: ReadTab | null;
  providerLabel: string;
  /** A model is set up. */
  ready: boolean;
  /** Set when checks go to the web instead of a model: the name of the place. Nothing is read then. */
  webName?: string;
  onRun: (input: CheckInput) => void;
  onSettings: () => void;
  /**
   * Says which tab is this card's own reading tab (null id: about to open; null: none any more).
   * While that tab is in front, its address is a search or sign-in page, not the account's; the
   * owner keeps showing this account there instead of taking the card away mid-reading.
   */
  onHold?: (hold: AccountHold | null) => void;
  buttonRef?: Ref<HTMLButtonElement>;
}) {
  const topicMode = ask.id === 'account-topic';
  const topic = topicMode ? (ask.topic ?? '') : undefined;
  const [reading, setReading] = useState<number | null>(null);
  // How the last reading ended, kept with the question it was for: another account, question or topic starts clean.
  const asked = `${account.profileUrl}\n${ask.id}\n${ask.topic ?? ''}`;
  const [outcome, setOutcome] = useState<{ asked: string; empty?: AccountPosts; problem?: string } | null>(null);
  /** The last reading found nothing: kept so the web can be searched instead. */
  const empty = outcome?.asked === asked ? outcome.empty : undefined;
  const problem = outcome?.asked === asked ? outcome.problem : undefined;
  // Only Stop ends a reading early. Leaving Home does not: the reading is seconds long, closes its
  // own tab, and the check it leads to can be cancelled like any other.
  const abort = useRef<AbortController | null>(null);

  const input = (posts: AccountPosts): CheckInput => ({
    kind: 'page',
    url: account.profileUrl,
    title: `@${account.handle} on ${account.siteName}`,
    account: posts,
    ask,
  });
  const nothing: AccountPosts = { site: account.site, handle: account.handle, posts: [] };
  const where = topicMode && account.searchUrl ? `${account.siteName}’s search of this account` : 'the account’s page';
  const missingTopic = topicMode && !topic;

  const go = async () => {
    if (webName) return onRun(input(nothing));
    setOutcome(null);
    setReading(0);
    const controller = new AbortController();
    abort.current = controller;
    onHold?.({ account, tabId: null });
    let leftOpen = false;
    try {
      const read = await readAccountPosts(account, topicMode ? 'topic' : 'recent', topic, tab, {
        signal: controller.signal,
        onProgress: setReading,
        onTab: (tabId) => onHold?.({ account, tabId }),
      });
      leftOpen = read.leftOpen;
      if (controller.signal.aborted) return;
      if (read.account.posts.length) onRun(input(read.account));
      else setOutcome({ asked, empty: read.account });
    } catch (e) {
      if (!controller.signal.aborted) setOutcome({ asked, problem: `Couldn’t open ${account.siteName}: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      // A tab left open for the user (a sign-in page) stays this account's, so what happened stays on screen beside it.
      if (!leftOpen) onHold?.(null);
      if (abort.current === controller) setReading(null);
    }
  };

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-accent-line bg-accent-wash p-3">
      <Label right={<span className="text-[12px] text-ink-2">{account.site}</span>}>
        <span className="text-accent">Account on this page</span>
      </Label>
      <p dir="auto" className="m-0 text-[14px] leading-[18px] font-semibold wrap-anywhere">
        @{account.handle}
      </p>
      {!webName && ready && (
        <span className="text-[11px] leading-[15px] text-ink-2">
          Opens {where} in a new tab, reads the posts shown there and closes it, then sends those posts to {providerLabel}. {account.siteName} shows more to
          signed-in visitors.
        </span>
      )}
      <div className="flex flex-wrap gap-2">
        {webName ? (
          <button ref={buttonRef} className="wys-btn wys-btn-primary grow" disabled={missingTopic} onClick={() => void go()}>
            Open in {webName} <External size={14} />
          </button>
        ) : !ready ? (
          <button ref={buttonRef} className="wys-btn wys-btn-primary grow" onClick={onSettings}>
            Set up a model first
          </button>
        ) : reading !== null ? (
          <>
            <button ref={buttonRef} className="wys-btn wys-btn-primary grow" disabled>
              Reading posts… {reading > 0 ? reading : ''}
            </button>
            <button className="wys-btn" onClick={() => abort.current?.abort()}>
              Stop
            </button>
          </>
        ) : (
          <button ref={buttonRef} className="wys-btn wys-btn-primary grow" disabled={missingTopic} onClick={() => void go()}>
            <Search size={15} /> {topicMode ? 'Search posts' : 'Find posts'}
          </button>
        )}
        {reading === null && (
          <a className="wys-btn no-underline" href={readingUrl(account, topic || undefined)} target="_blank" rel="noopener noreferrer">
            Open on {account.siteName} <External size={13} />
          </a>
        )}
      </div>
      <div role="status" className="flex flex-col gap-2 text-[12px] leading-4 empty:hidden">
        {missingTopic && reading === null && !empty && <span className="text-ink-2">Type a topic above to search this account’s posts for it.</span>}
        {empty && (
          <>
            <span>
              {account.siteName} showed no posts by @{account.handle} in the tab that opened{topicMode ? ` for “${topic}”` : ''}. If it asks you to sign in,
              sign in there and try again.
            </span>
            <span>
              <button className="wys-btn h-8 px-2.5 text-[12px]" onClick={() => onRun(input(empty))}>
                Search the web instead
              </button>
            </span>
          </>
        )}
        {problem && <span className="font-semibold text-bad">{problem}</span>}
      </div>
    </div>
  );
}
