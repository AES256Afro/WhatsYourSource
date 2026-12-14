import { defineContentScript } from '#imports';
import { browser } from 'wxt/browser';
import { clampSelection, INLINE_IMAGE_SENTINEL, LIMITS } from '@/lib/messaging/limits';
import type { SelectionInfo } from '@/lib/messaging/protocol';
import { MARK } from '@/lib/mark';
import { collectPosts, extractFocusedPost, extractPost } from '@/lib/post/extract';
import { shortcutLabelForPlatform } from '@/lib/shortcut';
import { PUBLIC_KEY, readPublicSettings, SHORTCUT_KEY, siteAllowed, type PublicSettings } from '@/lib/storage/publicSettings';

/**
 * Runs on every page, does three small things and nothing else:
 *  1. shows a floating "Check source" chip when text is selected (if enabled),
 *  2. answers "what is selected?" for the background/popup,
 *  3. extracts the post under the cursor for the right-click "… this post" items.
 * Page snapshots for history are a separate script (`snapshot-capture.ts`) injected only when a
 * check runs, so Readability and DOMPurify never load on pages that are merely being read.
 * Nothing is sent anywhere until the user clicks.
 */
export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_idle',
  // WXT's default announces the script to the page with window.postMessage (extension id included):
  // any site could read it. Nothing here needs it.
  noScriptStartedPostMessage: true,
  main(ctx) {
    // XML, SVG and other non-HTML documents: no chip (attachShadow throws there) and nothing to snapshot.
    if (!(document instanceof HTMLDocument) || document.contentType === 'application/xml' || document.contentType === 'text/xml') return;
    // Only the small public copy of the settings (chip on/off, sites, where a check goes, the
    // question's name) is read here. The settings and keys live in the extension's own database,
    // which this script, running in the page's origin, cannot open.
    let settings: PublicSettings = readPublicSettings(undefined);
    // The live key binding, as the background last read it (users rebind or remove it); null = unknown, '' = unbound.
    let binding: string | null = null;
    void browser.storage.local.get([PUBLIC_KEY, SHORTCUT_KEY]).then(
      (r) => {
        settings = readPublicSettings(r[PUBLIC_KEY]);
        if (typeof r[SHORTCUT_KEY] === 'string') binding = r[SHORTCUT_KEY];
      },
      () => undefined,
    ); // an orphaned script (extension updated or disabled) cannot read storage; the defaults stand
    const onStorage = (changes: Record<string, { newValue?: unknown }>, area: string) => {
      if (area !== 'local') return;
      if (changes[PUBLIC_KEY]) settings = readPublicSettings(changes[PUBLIC_KEY].newValue);
      const sc = changes[SHORTCUT_KEY]?.newValue;
      if (typeof sc === 'string') {
        binding = sc;
        chip.setShortcut(binding);
      }
    };
    browser.storage.onChanged.addListener(onStorage);

    // Page listeners hang on this script's own controller, not WXT's context: WXT ends the context when
    // a "newer script started" event arrives on the document, and a page that knows the extension id
    // can send that event itself. Only a dead extension (an update or a disable) retires the script.
    const life = new AbortController();
    const on = (target: EventTarget, type: string, handler: (e: Event) => void, opts: AddEventListenerOptions = {}) =>
      target.addEventListener(type, handler, { ...opts, signal: life.signal });
    const alive = (): boolean => {
      try {
        return browser.runtime?.id != null;
      } catch {
        return false;
      }
    };

    // The selection the chip was shown for, and the last real input at that moment. A click counts only
    // if the selection is still that one: a page can swap or extend it after the chip appears.
    let shownFor: { anchor: Node | null; anchorOffset: number; focus: Node | null; focusOffset: number } | null = null;
    let inputAtShow = 0;
    const sameAsShown = (sel: Selection | null): boolean =>
      !!sel &&
      !!shownFor &&
      sel.anchorNode === shownFor.anchor &&
      sel.anchorOffset === shownFor.anchorOffset &&
      sel.focusNode === shownFor.focus &&
      sel.focusOffset === shownFor.focusOffset;
    const hideChip = () => {
      shownFor = null;
      chip.hide();
    };

    const chip = createChip(
      () => binding,
      (choose) => {
        const live = window.getSelection();
        // Focus in a frame means the user's latest selection is there, not the one this chip was for.
        const untouched = sameAsShown(live) && document.hasFocus();
        window.clearTimeout(timer);
        hideChip();
        if (!untouched) return;
        const sel = currentSelection();
        if (!sel) return;
        // "▾" opens the panel on its question dropdown with this selection; nothing runs until the user picks.
        const type = choose ? 'wys:choose' : settings.trigger === 'webmode' ? 'wys:open-webmode' : 'wys:check';
        try {
          void browser.runtime
            .sendMessage({ type, input: { kind: 'text', ...sel } })
            .catch((e: unknown) => console.warn('[wys] could not reach the extension', e));
        } catch {
          // The extension was updated or switched off while this page stayed open: this script is an
          // orphan and can reach nothing. Take the chip away for good.
          retire();
        }
      },
    );

    // After an update or a disable, Chrome leaves this script running in tabs that were already open.
    // It must then do nothing at all: no chip, no timers, nothing of ours left in the page.
    let retired = false;
    const retire = () => {
      if (retired) return;
      retired = true;
      window.clearTimeout(timer);
      life.abort();
      chip.destroy();
      try {
        browser.storage.onChanged.removeListener(onStorage);
        browser.runtime.onMessage.removeListener(onMessage);
      } catch {
        /* the extension is gone; so are its listeners */
      }
    };
    ctx.onInvalidated(() => {
      if (!alive()) retire();
    });

    // A page can set a selection itself (getSelection().addRange) and park it under the pointer so a
    // click meant for the page lands on the chip. Only selections that follow real input count.
    let lastUserInput = 0;
    const noteInput = (e: Event) => {
      if (!e.isTrusted || retired) return;
      // Input on the chip is the click being judged, not a new selection by the user.
      if (chip.contains(e.target as Node | null)) return;
      lastUserInput = Date.now();
      // A slow drag-select ends with pointerup but no further selectionchange: re-evaluate now.
      // Keyboard selection already fires selectionchange per move, so no key (and never a copy or
      // paste shortcut) schedules work here.
      if (e.type === 'pointerup') schedule();
    };
    // pointerdown/keydown as well as the *up* events: a held shift+arrow repeats keydown for as long
    // as the user extends the selection, and a drag-select is a pointerdown long before its pointerup.
    for (const ev of ['pointerdown', 'pointerup', 'keydown', 'keyup'] as const) on(document, ev, noteInput, { capture: true, passive: true });

    // Everything in here runs on the page's main thread after every selection change, so it must
    // stay cheap on any page: no serialising the selection (`toString()` of a select-all on a long
    // page is the whole page) and no geometry for the whole range (`getClientRects()` is one rect
    // per text fragment). Only the end of the selection is measured; the text is read on click.
    let timer: number | undefined;
    const schedule = () => {
      if (retired) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!alive()) return retire();
        if (!chipAllowed()) return hideChip();
        if (Date.now() - lastUserInput > 1500) return hideChip();
        const sel = window.getSelection();
        // The selection moved while the chip was up and nobody touched a key or the pointer: the page
        // moved it. Take the chip away rather than offer to check the page's pick.
        if (shownFor && lastUserInput === inputAtShow && !sameAsShown(sel)) return hideChip();
        if (!sel || sel.isCollapsed || sel.rangeCount === 0) return hideChip();
        if (chip.contains(sel.anchorNode)) return;
        if (isEditable(sel.anchorNode) || isEditable(sel.focusNode)) return hideChip();
        const range = sel.getRangeAt(0);
        // A select-all is a page, not a highlight: the panel's "This page" covers it, and the chip
        // would sit at the bottom of the document anyway.
        const top = selectionTop(range);
        if (top === document || top === document.documentElement || top === document.body) return hideChip();
        if (!likelyLongEnough(range)) return hideChip();
        if (!chip.show(selectionEndRect(sel, range), settings.askName, settings.trigger === 'webmode')) {
          shownFor = null; // a hint: nothing to send
          return;
        }
        shownFor = { anchor: sel.anchorNode, anchorOffset: sel.anchorOffset, focus: sel.focusNode, focusOffset: sel.focusOffset };
        inputAtShow = lastUserInput;
      }, 220);
    };

    on(document, 'selectionchange', schedule);
    on(window, 'scroll', hideChip, { capture: true, passive: true });
    on(window, 'resize', hideChip);
    // Selecting inside an iframe moves focus into it and leaves this page's selection in place: a chip
    // still up for that older selection would sit over the new highlight and check the wrong text.
    on(window, 'blur', hideChip);
    on(document, 'keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Escape') hideChip();
    });
    on(document, 'pointerdown', (e) => {
      if (!chip.contains(e.target as Node | null)) hideChip();
    });
    // Remember what was under the cursor when the context menu opened, for the "… this post" items.
    // Capture phase (a site that stops propagation must not leave a stale target), real clicks only,
    // and the innermost element even when it sits inside a web component's open shadow root.
    let lastContextTarget: Element | null = null;
    on(
      document,
      'contextmenu',
      (e) => {
        if (!e.isTrusted) return;
        const inner = e.composedPath()[0] ?? e.target;
        lastContextTarget = inner instanceof Element ? inner : inner instanceof Node ? inner.parentElement : null;
      },
      { capture: true, passive: true },
    );

    const onMessage = (raw: unknown, _sender: unknown, sendResponse: (r: unknown) => void): false => {
      // Only our own extension can message a content script; a plain shape check keeps zod out of every page.
      const msg = raw as { type?: unknown; srcUrl?: unknown; scroll?: unknown; focused?: unknown } | null;
      const type = msg && typeof msg.type === 'string' ? msg.type : '';
      switch (type) {
        case 'wys:get-selection':
          try {
            sendResponse(currentSelection() ?? clampSelection({ text: '', pageUrl: location.href, pageTitle: pageTitle() }));
          } catch {
            sendResponse(clampSelection({ text: '', pageUrl: location.href, pageTitle: '' }));
          }
          return false;
        case 'wys:extract-post':
          try {
            sendResponse(msg?.focused === true ? extractFocusedPost() : extractPost(lastContextTarget));
          } catch (e) {
            sendResponse({ ok: false, error: e instanceof Error ? e.message : String(e) });
          }
          return false;
        case 'wys:collect-posts':
          // For a question about an account, asked in the side panel. The page is only read; with
          // `scroll` (a tab the panel opened for this) it is moved down one step so more posts load.
          try {
            const scroller = document.scrollingElement ?? document.documentElement;
            sendResponse({
              pageUrl: location.href.slice(0, LIMITS.url),
              posts: collectPosts(),
              more: window.innerHeight + scroller.scrollTop < scroller.scrollHeight - 40,
            });
            if (msg?.scroll === true) window.scrollBy({ top: Math.round(window.innerHeight * 1.6), behavior: 'instant' });
          } catch {
            sendResponse(null);
          }
          return false;
        case 'wys:locate-image': {
          const src = typeof msg?.srcUrl === 'string' ? msg.srcUrl : '';
          // An oversized inline image is referenced by a sentinel; the right-clicked element is the image.
          // The right-clicked image first: the same address can appear twice on a page (a hidden
          // preload, a carousel clone), and the first match is not always the one the user meant.
          const clicked = lastContextTarget?.closest('img') ?? null;
          const img =
            src === INLINE_IMAGE_SENTINEL
              ? (clicked ?? lastContextTarget?.querySelector('img') ?? null)
              : clicked && (clicked.currentSrc === src || clicked.src === src)
                ? clicked
                : (Array.from(document.images).find((i) => i.currentSrc === src || i.src === src) ?? null);
          if (!img) {
            sendResponse(null);
            return false;
          }
          const r = img.getBoundingClientRect();
          sendResponse({ rect: { x: r.x, y: r.y, width: r.width, height: r.height }, dpr: window.devicePixelRatio || 1 });
          return false;
        }
        default:
          return false;
      }
    };
    browser.runtime.onMessage.addListener(onMessage);

    function chipAllowed(): boolean {
      if (!settings.chip) return false;
      return siteAllowed(location.hostname, settings.disabledSites);
    }
  },
});

/** Not the gaps between blocks: line breaks, comments, scripts, styles, empty wrappers. */
function holdsContent(n: Node): boolean {
  if (n.nodeType === Node.TEXT_NODE) return !!(n as Text).data.trim() && !n.parentElement?.closest('script, style, noscript, template');
  if (n.nodeType === Node.ELEMENT_NODE) return /^(IMG|VIDEO|CANVAS|SVG|PICTURE|IFRAME|INPUT|TEXTAREA|SELECT|BUTTON|HR)$/i.test((n as Element).tagName);
  return false;
}

/**
 * The node that contains the whole selection. A triple-click ends at offset 0 of the *next* block, so
 * the range's own common ancestor can be <body> for one paragraph; step the end back to where the
 * selected content really stops before asking. Cost: the depth of the tree, never its size.
 */
function selectionTop(range: Range): Node {
  if (range.endOffset !== 0 || range.endContainer === range.startContainer) return range.commonAncestorContainer;
  // The last node before the end that holds something (not the line breaks between blocks); a few steps at most.
  let last: Node | null = range.endContainer;
  for (let i = 0; i < 8 && last; i++) {
    let n: Node | null = last;
    while (n && !n.previousSibling) n = n.parentNode;
    last = n?.previousSibling ?? null;
    while (last?.lastChild) last = last.lastChild;
    if (last && holdsContent(last)) break;
  }
  if (!last) return range.commonAncestorContainer;
  try {
    const r = range.cloneRange();
    r.setEnd(last, last.nodeType === Node.TEXT_NODE ? (last as Text).length : last.childNodes.length);
    return r.collapsed ? range.commonAncestorContainer : r.commonAncestorContainer;
  } catch {
    return range.commonAncestorContainer;
  }
}

/** Three characters or more, judged without reading the selection: exact inside one text node, assumed otherwise. */
function likelyLongEnough(range: Range): boolean {
  if (range.startContainer === range.endContainer && range.startContainer.nodeType === Node.TEXT_NODE) {
    return (range.startContainer as Text).data.slice(range.startOffset, range.endOffset).trim().length >= 3;
  }
  return true;
}

/** Where the selection ends on screen, measured from one character, so the cost does not grow with the selection. */
function selectionEndRect(sel: Selection, range: Range): DOMRect {
  let node = sel.focusNode ?? range.endContainer;
  let offset = sel.focusNode ? sel.focusOffset : range.endOffset;
  // A triple-click ends the selection at offset 0 of the *next* block; measuring there would put the
  // chip over the following paragraph. Measure where the selection began instead.
  if (offset === 0 && node === range.endContainer && node !== range.startContainer) {
    node = range.startContainer;
    offset = range.startOffset + 1;
  }
  try {
    offset = Math.min(offset, node.nodeType === Node.TEXT_NODE ? (node as Text).length : offset);
    const r = document.createRange();
    if (node.nodeType === Node.TEXT_NODE) {
      r.setStart(node, Math.max(0, offset - 1));
      r.setEnd(node, Math.max(offset, Math.min(1, (node as Text).length)));
    } else {
      r.selectNodeContents(node);
      r.collapse(false);
    }
    const rect = r.getBoundingClientRect();
    if (rect.width || rect.height || rect.x || rect.y) return rect;
  } catch {
    /* fall through to the element's box */
  }
  const el = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
  return el?.getBoundingClientRect() ?? new DOMRect(8, 8, 0, 0);
}

/** Text the user is typing (inputs, textareas, contenteditable) is theirs, not something to check. */
function isEditable(node: Node | null): boolean {
  const el = node?.nodeType === Node.ELEMENT_NODE ? (node as Element) : node?.parentElement;
  if (!el) return false;
  if (el.closest('input, textarea, select')) return true;
  return el.closest('[contenteditable]:not([contenteditable="false"])') !== null;
}

/** `document.title` can be shadowed by a page element named "title" (`<form name="title">`); never trust its type. */
function pageTitle(): string {
  const t: unknown = document.title;
  return typeof t === 'string' ? t : '';
}

/** Blocks larger than this (a layout table cell holding the whole page) are not read for context. */
const MAX_CONTEXT_BLOCK = 20_000;

function currentSelection(): SelectionInfo | null {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed) return null;
  // Cut to the limit first, and only collapse horizontal whitespace before a newline: `\s+\n` on an
  // unbounded string is quadratic on long runs of spaces (padded <pre> blocks).
  const text = sel
    .toString()
    .slice(0, LIMITS.text * 2)
    .replace(/[^\S\n]+\n/g, '\n')
    .trim();
  if (text.length < 3) return null;
  const node = sel.anchorNode;
  const el = node?.nodeType === Node.ELEMENT_NODE ? (node as Element) : node?.parentElement;
  // Small blocks only: `article`/`section` would mean serialising a whole page for 1,200 characters of context.
  const block = el?.closest('p, li, blockquote, td, h1, h2, h3, h4, figcaption') ?? null;
  return clampSelection({
    text,
    pageUrl: location.href,
    pageTitle: pageTitle(),
    surrounding: surroundingText(block, text),
  });
}

/** The part of the block around the selection (not simply its first characters), or nothing when the block adds nothing. */
function surroundingText(block: Element | null, text: string): string | undefined {
  const raw = block?.textContent ?? '';
  if (!raw || raw.length > MAX_CONTEXT_BLOCK) return undefined;
  const flat = raw.replace(/\s+/g, ' ').trim();
  if (flat.length <= text.length) return undefined;
  const max = LIMITS.surroundingForPrompt;
  if (flat.length <= max) return flat;
  const at = flat.indexOf(text.replace(/\s+/g, ' ').slice(0, 60));
  const start = at < 0 ? 0 : Math.max(0, Math.min(at - Math.floor(max / 4), flat.length - max));
  return flat.slice(start, start + max);
}

function textSpan(text: string, className?: string): HTMLSpanElement {
  const s = document.createElement('span');
  if (className) s.className = className;
  s.textContent = text;
  return s;
}

function logoSvg(): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({
    width: '16',
    height: '16',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: '#8FC1F2',
    'stroke-width': '2.4',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  }))
    svg.setAttribute(k, v);
  const circle = document.createElementNS(NS, 'circle');
  circle.setAttribute('cx', String(MARK.ring.cx));
  circle.setAttribute('cy', String(MARK.ring.cy));
  circle.setAttribute('r', String(MARK.ring.r));
  const handle = document.createElementNS(NS, 'path');
  handle.setAttribute('d', MARK.handle);
  handle.setAttribute('stroke-width', '3');
  const quotes = document.createElementNS(NS, 'path');
  quotes.setAttribute('d', MARK.quotes);
  quotes.setAttribute('fill', '#8FC1F2');
  quotes.setAttribute('stroke', 'none');
  svg.append(circle, handle, quotes);
  return svg;
}

/** Properties that let a page hide, fade, cover-through or move an element without touching its own box. */
const UNTOUCHED: [string, string][] = [
  ['opacity', '1'],
  ['visibility', 'visible'],
  ['filter', 'none'],
  ['clip-path', 'none'],
  ['mask-image', 'none'],
  ['transform', 'none'],
  ['translate', 'none'],
  ['scale', 'none'],
  ['rotate', 'none'],
  ['mix-blend-mode', 'normal'],
  ['zoom', '1'],
];

/** The chip host and the root element it hangs from show it as drawn: nothing fades, hides, moves or zooms it. */
function drawnAsIs(host: Element): boolean {
  for (const el of [host, document.documentElement]) {
    const cs = getComputedStyle(el);
    // '' = a property this browser does not have.
    for (const [prop, want] of UNTOUCHED) {
      const v = cs.getPropertyValue(prop);
      if (v !== '' && v !== want) return false;
    }
  }
  return true;
}

// IntersectionObserver v2 (Chromium) reports whether an element is really visible: not covered, faded,
// filtered or transformed by anything on the page, including the top layer. Firefox lacks it.
const HAS_IO_V2 = typeof IntersectionObserverEntry !== 'undefined' && 'isVisible' in IntersectionObserverEntry.prototype;

function createChip(binding: () => string | null, onClick: (choose: boolean) => void) {
  // Nothing touches the page's DOM until the first selection that deserves a chip: most page views never get one.
  let built: {
    host: HTMLDivElement;
    root: ShadowRoot;
    btn: HTMLButtonElement;
    /** "▾": choose the question in the panel instead of asking the default. */
    more: HTMLButtonElement;
    kbd: HTMLSpanElement;
    ask: HTMLSpanElement;
    label: HTMLSpanElement;
    watch: MutationObserver;
    io: IntersectionObserver | null;
  } | null = null;
  let shown = false;
  // Where show() put the button, and whether the browser has confirmed it is visible there.
  let placed = { left: 0, top: 0 };
  let placedMore = { left: 0, top: 0 };
  // Both buttons must be confirmed visible: one observer reports each separately.
  const visible = new WeakSet<Element>();
  let seenVisible = false;
  // The page draws the chip filtered, faded or zoomed (a dark-mode filter, a greyscale page, or an
  // attempt to hide it): it then shows as a hint that sends nothing and points to the right-click menu.
  let hinting = false;
  const build = () => {
    const host = document.createElement('div');
    host.setAttribute('data-wys', 'chip');
    // Every declaration is !important: a page stylesheet must not be able to restyle the host (a
    // transform or opacity on it would stretch an invisible chip over the page).
    host.style.cssText =
      'all:initial!important;position:fixed!important;top:0!important;left:0!important;width:0!important;height:0!important;z-index:2147483647!important;pointer-events:none!important;opacity:1!important;transform:none!important;filter:none!important;user-select:none!important;-webkit-user-select:none!important;';
    const root = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = `
    :host { all: initial; }
    :host::before, :host::after { content: none !important; display: none !important; }
    .chip { position: fixed; display: none; align-items: center; gap: 8px; padding: 7px 11px 7px 9px;
      background: #15181C; color: #fff; border-radius: 999px; box-shadow: 0 6px 18px rgba(0,0,0,.28), 0 0 0 1px rgba(255,255,255,.14);
      font: 600 13px/1 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; cursor: pointer; pointer-events: auto;
      border: 0; white-space: nowrap; user-select: none; -webkit-user-select: none; }
    .chip.on { display: inline-flex; }
    .chip:hover { background: #0F5FA8; }
    .chip:focus-visible { outline: 2px solid #0A4A85; outline-offset: 2px; box-shadow: 0 6px 18px rgba(0,0,0,.28), 0 0 0 6px #8FC1F2; }
    .kbd { font-size: 11px; font-weight: 600; padding: 2px 5px; border-radius: 4px; background: rgba(255,255,255,.18); color: #E5E7EB; }
    /* Nothing of "▾" may paint outside its own box: IntersectionObserver v2 counts a shadow or focus ring
       that spills onto the main button as covering it, and the chip then hides itself. */
    .more { padding: 6px 9px; gap: 0; box-shadow: none; border: 1px solid rgba(255,255,255,.22); }
    .more:focus-visible { outline: none; box-shadow: inset 0 0 0 2px #8FC1F2; }
    .ask { font-weight: 500; color: #C9D2DC; }
    .ask:empty { display: none; }
    svg { flex-shrink: 0; }
  `;
    const btn = document.createElement('button');
    btn.className = 'chip';
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Check source of selected text');
    const kbd = textSpan('', 'kbd');
    const ask = textSpan('', 'ask');
    const label = textSpan('Check source');
    btn.append(logoSvg(), label, ask, kbd);
    const more = document.createElement('button');
    more.className = 'chip more';
    more.type = 'button';
    more.title = 'Choose a question';
    more.setAttribute('aria-label', 'Choose a question in the side panel');
    more.textContent = '▾';
    // Our own code never changes the host after this point, so any attribute change is the page's.
    // Throw the chip away; the next selection builds a fresh one.
    const watch = new MutationObserver(() => api.destroy());
    const io = HAS_IO_V2
      ? new IntersectionObserver(
          (entries) => {
            let hidden = false;
            for (const entry of entries) {
              const e = entry as IntersectionObserverEntry & { isVisible?: boolean };
              if (e.isVisible === true && e.intersectionRatio > 0.99) visible.add(e.target);
              else {
                visible.delete(e.target);
                hidden = true;
              }
            }
            // The two buttons may report in separate callbacks: a click counts only once both have.
            seenVisible = !!built && visible.has(built.btn) && visible.has(built.more);
            if (hidden) api.hide();
          },
          { threshold: [0, 1], trackVisibility: true, delay: 100 } as IntersectionObserverInit,
        )
      : null;
    built = { host, root, btn, more, label, kbd, ask, watch, io };
    setKbd(binding());
    const onPress = (choose: boolean) => (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      // The hint only says where to go instead; clicking it puts it away.
      if (hinting) return api.hide();
      // Only a real click on a chip that looks like one: not a scripted click, and not a chip the
      // page has managed to stretch, move, cover or hide.
      if (!e.isTrusted || !intact()) return;
      onClick(choose);
    };
    for (const b of [btn, more]) b.addEventListener('pointerdown', (e) => e.preventDefault()); // keep the selection alive
    btn.addEventListener('click', onPress(false));
    more.addEventListener('click', onPress(true));
    root.append(style, btn, more);
    return built;
  };
  const intact = (): boolean => {
    if (!built || !shown || !seenVisible) return false;
    const r = built.btn.getBoundingClientRect();
    if (r.width > 420 || r.height > 80) return false;
    if (Math.abs(r.left - placed.left) > 1 || Math.abs(r.top - placed.top) > 1) return false;
    const m = built.more.getBoundingClientRect();
    if (m.width > 80 || m.height > 80) return false;
    if (Math.abs(m.left - placedMore.left) > 1 || Math.abs(m.top - placedMore.top) > 1) return false;
    return drawnAsIs(built.host);
  };
  // The host is in the page only while the chip is visible. Hidden, nothing of ours is in the DOM,
  // so nothing of ours can end up inside a selection, a copy, or a page's own DOM walk.
  const attach = (host: HTMLDivElement) => {
    if (!host.isConnected) (document.documentElement || document.body).appendChild(host);
  };
  /** '' = the user unbound the command (no hint); null = not known yet (show the default). */
  const setKbd = (b: string | null) => {
    if (!built) return;
    built.kbd.textContent = b === '' ? '' : shortcutLabelForPlatform(b ?? undefined);
    built.kbd.style.display = b === '' ? 'none' : '';
  };

  const api = {
    /** False when the page draws the chip faded, filtered or zoomed: it is shown as a hint that sends nothing. */
    show(rect: DOMRect, askName = '', opensTab = false): boolean {
      const { btn, more, host, ask, label, kbd, watch, io } = built ?? build();
      attach(host);
      shown = true;
      btn.classList.add('on');
      hinting = !drawnAsIs(host);
      // The hint sends nothing, so it has no "▾" either.
      more.classList.toggle('on', !hinting);
      if (hinting) {
        label.textContent = 'Right-click to check this text';
        ask.textContent = '';
        kbd.style.display = 'none';
        btn.setAttribute('aria-label', 'Check source is not available on this page. Right-click the selection to check it.');
      } else {
        // In web mode the click opens another site in a new tab; the arrow says so, as on the panel's buttons.
        label.textContent = opensTab ? 'Check source ↗' : 'Check source';
        setKbd(binding());
        // The chip says what it will ask when that is not the ordinary fact-check.
        ask.textContent = askName ? `· ${askName}` : '';
        const where = opensTab ? ' in a new tab' : '';
        btn.setAttribute('aria-label', askName ? `Check source of selected text${where} (${askName})` : `Check source of selected text${where}`);
      }
      const w = btn.offsetWidth || 180;
      const h = btn.offsetHeight || 32;
      const gap = 4;
      const mw = hinting ? 0 : more.offsetWidth || 32;
      const total = w + (mw ? gap + mw : 0);
      let left = rect.right - total;
      let top = rect.bottom + 8;
      if (left < 8) left = 8;
      if (left + total > window.innerWidth - 8) left = window.innerWidth - total - 8;
      if (top + h > window.innerHeight - 8) top = rect.top - h - 8;
      if (top < 8) top = 8;
      btn.style.left = `${Math.round(left)}px`;
      btn.style.top = `${Math.round(top)}px`;
      placed = { left: Math.round(left), top: Math.round(top) };
      placedMore = { left: Math.round(left + w + gap), top: Math.round(top) };
      more.style.left = `${placedMore.left}px`;
      more.style.top = `${placedMore.top}px`;
      watch.observe(host, { attributes: true });
      // Without IntersectionObserver v2 the checks at click time are all there is. A hint is not
      // watched: the filter that made it a hint also makes the observer call it hidden.
      seenVisible = !io;
      if (io) {
        io.unobserve(btn);
        io.unobserve(more);
        visible.delete(btn);
        visible.delete(more);
        if (!hinting) {
          io.observe(btn);
          io.observe(more);
        }
      }
      return !hinting;
    },
    hide() {
      if (!shown || !built) return; // scroll fires constantly; nothing to do while hidden
      shown = false;
      seenVisible = false;
      built.btn.classList.remove('on');
      built.more.classList.remove('on');
      built.io?.unobserve(built.btn);
      built.io?.unobserve(built.more);
      built.host.remove();
    },
    destroy() {
      shown = false;
      seenVisible = false;
      if (built) {
        built.watch.disconnect();
        built.io?.disconnect();
        built.host.remove();
      }
      built = null;
    },
    setShortcut(b: string | null) {
      setKbd(b);
    },
    contains(node: Node | null | undefined): boolean {
      return !!node && !!built && (node === built.host || built.host.contains(node) || built.root.contains(node));
    },
  };
  return api;
}
