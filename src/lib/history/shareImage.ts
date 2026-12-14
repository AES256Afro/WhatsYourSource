import { isDirectQuestion } from '../messaging/limits';
import { askLabel } from '../pipeline/question';
import type { CheckResult, Tone } from '../pipeline/schema';
import { truncate } from '../util/url';
import { cardContent, cardFont as font, cardText, fitLines, type CardLayout, type CardOp, type CardPalette, type Measure } from './card';

/*
 * "Fact-check image": a result as a picture sized for sharing, in one of four layouts. Like the
 * saved card (card.ts) it is drawn on the user's device from the result's own fields: no model
 * draws it, nothing is uploaded, and every word comes from the check or from the user's own edit.
 *
 * The note layout is for pasting into a reply. It is the extension's own design and says in its
 * footer that a reader shared it, so it cannot pass for a label the site itself put on a post.
 */

export const SHARE_LAYOUT_IDS = ['note', 'correction', 'timeline', 'sides'] as const;
export type ShareLayoutId = (typeof SHARE_LAYOUT_IDS)[number];

/**
 * Sizes are the PNG's pixels. 1200 × 675 is 16:9, which sites show whole in a reply. `heights` lists
 * the frames a layout may use, shortest first: a timeline of a few events is square, a long one tall.
 */
export const SHARE_LAYOUTS: Record<ShareLayoutId, { label: string; width: number; heights: readonly number[] }> = {
  note: { label: 'Note, for replies', width: 1200, heights: [675] },
  correction: { label: 'Correction, square', width: 1080, heights: [1080] },
  timeline: { label: 'Timeline', width: 1080, heights: [1080, 1350] },
  sides: { label: 'Side by side, wide', width: 1200, heights: [675] },
};

export interface ShareOptions {
  layout: ShareLayoutId;
  /** What was checked (the quote, the post's words). The side-by-side layout always shows it. */
  subject: boolean;
  sources: boolean;
  date: boolean;
  /** The extension's name. */
  brand: boolean;
  /** The user's own wording: the note's text in the note layout, the line beside the verdict in the others. */
  text?: string;
}

export const SHARE_MAX_POINTS = 3;
export const SHARE_MAX_EVENTS = 6;
export const SHARE_MAX_NOTE_SOURCES = 3;
/** A note is a few sentences: the default wording stops adding points here. */
export const SHARE_NOTE_CHARS = 300;

export interface ShareContent {
  /** The question's name: "Fact-check", "Timeline". */
  kicker: string;
  date: string;
  /** Who said it and where: "@author on x.com, Dec 12, 2026", or the page's site. */
  byline: string;
  /** "The post says", "The text says". */
  subjectHeading: string;
  subject: string;
  verdict: { label: string; summary: string; tone: Tone };
  /** The note's default wording: the summary, then as many points as fit a short note. */
  note: string;
  /** The evidence in the verdict's direction, one sentence each. */
  points: string[];
  timeline: { date: string; event: string }[];
  /** Events the check found beyond those drawn. */
  moreEvents: number;
  /** Sources for the note: the site, and the page's path when the address is the page's own. */
  noteSources: { domain: string; path: string }[];
  /** "Sources: a · b · c", or '' when the check has none. */
  sourceLine: string;
}

const unique = (xs: string[]) => [...new Set(xs.map(cardText).filter(Boolean))];

/**
 * The checked words inside quotation marks, cut to `max` characters. Double quotation marks inside
 * them become single ones, as in print, so the picture never ends in a pile of marks.
 */
export function quoted(text: string, max: number): string {
  const s = truncate(cardText(text), max);
  const inner = s
    .replace(/"/g, (_m, i: number) => (i === 0 || /[\s([{\u2014\u2018-]/.test(s[i - 1] ?? '') ? '‘' : '’'))
    .replace(/“/g, '‘')
    .replace(/”/g, '’');
  return `“${inner}”`;
}

/** A post's time as the page gave it (often an ISO stamp) in the reader's date format; anything else as written. */
function postDate(raw: string | undefined, formatDate: (ms: number) => string): string {
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}T/.test(raw)) {
    const ms = Date.parse(raw);
    if (!Number.isNaN(ms)) return formatDate(ms);
  }
  return cardText(raw);
}

function pointsOf(r: CheckResult, tone: Tone): string[] {
  const against = r.evidence?.against ?? [];
  const forIt = r.evidence?.for ?? [];
  const evidence = tone === 'ok' ? forIt : tone === 'muted' ? [...against, ...forIt] : against.length ? against : forIt;
  const fromClaims = r.claims.map((c) => c.note);
  const pool = unique(evidence).length ? evidence : unique(fromClaims).length ? fromClaims : [r.missingContext ?? ''];
  return unique(pool).slice(0, SHARE_MAX_POINTS);
}

function noteSourcesOf(r: CheckResult): ShareContent['noteSources'] {
  const retrieved = r.sources.filter((s) => s.verified);
  const pool = retrieved.length ? retrieved : r.sources;
  const original = pool.find((s) => s.id === r.originalSource?.sourceId);
  const out: ShareContent['noteSources'] = [];
  for (const s of original ? [original, ...pool.filter((x) => x !== original)] : pool) {
    let path = '';
    try {
      const u = new URL(s.url);
      // A search provider's redirect link says nothing about the page; only the site is shown then.
      if (u.hostname.replace(/^www\./, '').toLowerCase() === s.domain && u.pathname !== '/') path = u.pathname.replace(/\/$/, '');
    } catch {
      /* the site alone */
    }
    if (!s.domain || out.some((o) => o.domain === s.domain && o.path === path)) continue;
    out.push({ domain: s.domain, path });
    if (out.length === SHARE_MAX_NOTE_SOURCES) break;
  }
  return out;
}

const defaultDate = (ms: number) => new Date(ms).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });

/** What can go on the image, taken from the result and nothing else. */
export function shareContent(r: CheckResult, formatDate: (ms: number) => string = defaultDate): ShareContent {
  const card = cardContent(r, formatDate);
  const input = r.input;
  const direct = isDirectQuestion(input);
  const byline = direct
    ? ''
    : input.kind === 'post'
      ? [[cardText(input.author ?? ''), input.site].filter(Boolean).join(' on '), postDate(input.postedAt, formatDate)].filter(Boolean).join(', ')
      : (card.subjectLabel.split(' · ')[1] ?? '');
  const subjectHeading = direct
    ? 'The question'
    : input.kind === 'post'
      ? 'The post says'
      : input.kind === 'page'
        ? 'The page'
        : input.kind === 'image'
          ? 'The image'
          : 'The text says';
  const points = pointsOf(r, card.verdict.tone);
  let note = cardText(card.verdict.summary);
  for (const point of points) {
    if (note.length + 1 + point.length > SHARE_NOTE_CHARS) break;
    note = note ? `${note} ${point}` : point;
  }
  const events = (r.timeline ?? []).map((t) => ({ date: cardText(t.date ?? ''), event: cardText(t.event) })).filter((t) => t.event);
  const { domains, more, unverified } = card.sources;
  return {
    kicker: direct ? 'Question' : askLabel(input.ask),
    date: card.date,
    byline,
    subjectHeading,
    subject: cardText(card.subject),
    verdict: { label: cardText(card.verdict.label), summary: cardText(card.verdict.summary), tone: card.verdict.tone },
    note,
    points,
    timeline: events.slice(0, SHARE_MAX_EVENTS),
    moreEvents: Math.max(0, events.length - SHARE_MAX_EVENTS),
    noteSources: noteSourcesOf(r),
    sourceLine: domains.length
      ? `${unverified ? 'Sources named by the model' : 'Sources'}: ${[...domains, more ? `${more} more` : ''].filter(Boolean).join(' · ')}`
      : '',
  };
}

/** Which layouts a result can fill: the timeline needs dated events. */
export function shareLayoutsFor(c: ShareContent): ShareLayoutId[] {
  return SHARE_LAYOUT_IDS.filter((id) => id !== 'timeline' || c.timeline.length >= 2);
}

/** The footer of the note. The last sentence is always there: it is what keeps the note from reading as the site's own. */
export function noteFooter(c: ShareContent, o: Pick<ShareOptions, 'date' | 'brand'>): string {
  const checked = [o.date ? `Checked ${c.date}` : o.brand ? 'Checked' : '', o.brand ? 'with WhatsYourSource' : ''].filter(Boolean).join(' ');
  return `${checked ? `${checked} and shared` : 'Shared'} by a reader. Not a label from this site.`;
}

/**
 * A short line to post beside the image, since links inside a picture cannot be followed: the
 * finding, then the addresses of the pages the check retrieved (the sites alone when it has only
 * a search provider's redirect links). `max` is the length of a post; a link counts as 23 there.
 */
export function replyText(r: CheckResult, text: string, max = 280): string {
  const retrieved = r.sources.filter((s) => s.verified);
  const direct = retrieved.filter((s) => {
    try {
      return new URL(s.url).hostname.replace(/^www\./, '').toLowerCase() === s.domain;
    } catch {
      return false;
    }
  });
  const original = direct.find((s) => s.id === r.originalSource?.sourceId);
  const links = (original ? [original, ...direct.filter((s) => s !== original)] : direct).slice(0, 2).map((s) => s.url);
  const sites = unique((retrieved.length ? retrieved : r.sources).map((s) => s.domain)).slice(0, 3);
  const tail = links.length ? `Sources: ${links.join(' ')}` : sites.length ? `Sources: ${sites.join(', ')}` : '';
  const tailLength = links.length ? 'Sources:'.length + links.length * 24 : tail.length;
  const head = truncate(cardText(text), Math.max(40, max - (tail ? tailLength + 1 : 0)));
  return [head, tail].filter(Boolean).join('\n');
}

export type ShareLayout = CardLayout & {
  /** Some text did not fit even at the smallest size and ends in an ellipsis. */
  truncated: boolean;
};

/** Text sizes tried in turn, largest first. The layouts led by running text may also grow to fill their frame. */
const SCALES = [1, 0.9, 0.8, 0.72, 0.64, 0.56];
const LARGER = [1.2, 1.1];

interface Pen {
  ops: CardOp[];
  /** How many pieces of text were cut to fit. */
  cuts: () => number;
  /** Counts a piece that could not be drawn at all. */
  dropped: () => void;
  /** Up to `max` lines of `text` from `top`; returns the height used. */
  para: (text: string, f: string, lh: number, color: string, x: number, top: number, width: number, max: number, indent?: number, hang?: boolean) => number;
  /** One line, cut with an ellipsis, optionally ending at `x` instead of starting there. */
  line: (text: string, f: string, color: string, x: number, mid: number, width: number, align?: 'right') => number;
  bar: (x: number, y: number, w: number, h: number, fill: string, r?: number) => void;
}

function pen(measure: Measure): Pen {
  const ops: CardOp[] = [];
  let cuts = 0;
  return {
    ops,
    cuts: () => cuts,
    dropped: () => {
      cuts++;
    },
    para(text, f, lh, color, x, top, width, max, indent = 0, hang = false) {
      // With `hang`, every line starts after the lead-in, as a column beside it.
      const w = hang ? width - indent : width;
      const first = hang ? 0 : indent;
      let lines = fitLines(text, f, w, 400, measure, first);
      if (lines.length > max) {
        cuts++;
        lines = fitLines(text, f, w, Math.max(0, max), measure, first);
      }
      lines.forEach((t, i) => ops.push({ kind: 'text', x: hang || i === 0 ? x + indent : x, y: top + i * lh + lh / 2, text: t, font: f, color }));
      return lines.length * lh;
    },
    line(text, f, color, x, mid, width, align) {
      const t = fitLines(text, f, width, 1, measure)[0];
      if (!t) return 0;
      ops.push({ kind: 'text', x, y: mid, text: t, font: f, color, ...(align ? { align } : {}) });
      return measure(t, f);
    },
    bar(x, y, w, h, fill, r = 0) {
      ops.push({ kind: 'box', x, y, w, h, r, fill });
    },
  };
}

const px = (n: number) => Math.round(n);
/** How many lines of height `lh` fit between `top` and `limit`, at most `most`. */
const room = (top: number, limit: number, lh: number, most: number) => Math.max(0, Math.min(most, Math.floor((limit - top) / lh)));

function toneColours(p: CardPalette, tone: Tone) {
  switch (tone) {
    case 'ok':
      return { fg: p.ok, text: p.ok, soft: p['ok-soft'], line: p['ok-line'] };
    case 'warn':
      return { fg: p.warn, text: p['warn-ink'], soft: p['warn-soft'], line: p['warn-line'] };
    case 'bad':
      return { fg: p.bad, text: p['bad-ink'], soft: p['bad-soft'], line: p['bad-line'] };
    case 'muted':
      return { fg: p.ink, text: p['ink-2'], soft: p['surface-2'], line: p['line-strong'] };
  }
}

type Draw = (c: ShareContent, o: ShareOptions, measure: Measure, p: CardPalette, k: number, H: number) => { ops: CardOp[]; cuts: number };

/** The line under the picture: the sources at the left, the extension's mark and name at the right. */
function footer(d: Pen, c: ShareContent, o: ShareOptions, measure: Measure, p: CardPalette, left: number, right: number, mid: number, size: number) {
  const nameFont = font(size, 700);
  const name = 'WhatsYourSource';
  let used = 0;
  if (o.brand) {
    const w = measure(name, nameFont);
    d.ops.push({ kind: 'text', x: right, y: mid, text: name, font: nameFont, color: p['ink-2'], align: 'right' });
    d.ops.push({ kind: 'icon', name: 'lens', x: right - w - size * 0.45 - size, y: mid - size / 2, size, color: p['ink-2'] });
    used = w + size * 1.45 + 28;
  }
  if (o.sources && c.sourceLine) d.line(c.sourceLine, font(size), p['ink-2'], left, mid, right - left - used);
}

/** The heading row of the three explainers: the question's name, and when the check ran. */
function header(d: Pen, c: ShareContent, o: ShareOptions, p: CardPalette, left: number, right: number, mid: number, size: number) {
  const dateWidth = o.date ? d.line(`Checked ${c.date}`, font(size, 500), p['ink-2'], right, mid, (right - left) * 0.6, 'right') : 0;
  d.line(c.kicker.toUpperCase(), font(size, 700), p['ink-2'], left, mid, right - left - dateWidth - 24);
}

/** Numbered points, as many lines of each as fit above `limit`; returns the y below them. */
function numbered(d: Pen, points: string[], p: CardPalette, x: number, top: number, width: number, limit: number, size: number, gap: number): number {
  const lh = px(size * 1.46);
  const gutter = px(size * 1.9);
  let y = top;
  points.forEach((point, i) => {
    const max = room(y, limit, lh, 5);
    if (max > 0) d.ops.push({ kind: 'text', x, y: y + lh / 2, text: String(i + 1), font: font(size, 700), color: p['ink-2'] });
    y += d.para(point, font(size), lh, p.ink, x + gutter, y, width - gutter, max) + gap;
  });
  return y - (points.length ? gap : 0);
}

const drawNote: Draw = (c, o, measure, p, k, H) => {
  const W = SHARE_LAYOUTS.note.width;
  const d = pen(measure);
  const m = 28;
  const border = 2;
  // A two-pixel border, as two boxes: the drawing strokes one pixel only.
  d.bar(m, m, W - 2 * m, H - 2 * m, p['line-strong'], 22);
  d.bar(m + border, m + border, W - 2 * (m + border), H - 2 * (m + border), p.paper, 20);
  const left = m + border + 44;
  const right = W - left;
  const inner = right - left;
  const t = toneColours(p, c.verdict.tone);

  const footText = noteFooter(c, o);
  const footFont = font(19);
  const footLines = fitLines(footText, footFont, inner, 2, measure);
  const bottom = H - m - border - 20;
  const footTop = bottom - footLines.length * 26;
  footLines.forEach((line, i) => d.ops.push({ kind: 'text', x: left, y: footTop + i * 26 + 13, text: line, font: footFont, color: p['ink-2'] }));
  const rule = footTop - 18;
  d.bar(left, rule, inner, 1, p['line-2']);

  let y = m + border + 40;
  d.ops.push({ kind: 'icon', name: 'lens', x: left, y: y + 3, size: 34, color: p.accent });
  const headFont = font(31, 700);
  const heading = 'Context and sources';
  d.ops.push({ kind: 'text', x: left + 48, y: y + 20, text: heading, font: headFont, color: p.ink });
  d.line(c.verdict.label, font(26, 700), t.fg, right, y + 20, inner - 48 - measure(heading, headFont) - 32, 'right');
  y += 40 + 28;

  const sources = o.sources ? c.noteSources : [];
  const sourceLh = 33;
  const sourcesHeight = sources.length ? sources.length * sourceLh + (sources.length - 1) * 8 + 28 : 0;
  const limit = rule - 24 - sourcesHeight;

  if (o.subject && c.subject) {
    const size = px(25 * Math.max(k, 0.8));
    const lh = px(size * 1.34);
    const top = y;
    const h = d.para(quoted(c.subject, 170), font(size), lh, p['ink-2'], left + 20, top, inner - 20, room(top, limit - 60, lh, 2));
    if (h) {
      d.bar(left, top + 3, 4, h - 6, p['line-2'], 2);
      y += h + 20;
    }
  }

  const size = px(38 * k);
  const lh = px(size * 1.36);
  y += d.para(o.text ?? c.note, font(size), lh, p.ink, left, y, inner, room(y, limit, lh, 30));

  y += 28;
  for (const s of sources) {
    const siteFont = font(25, 600);
    const w = d.line(s.domain, siteFont, p.accent, left, y + sourceLh / 2, inner);
    if (s.path && inner - w > 60) d.line(s.path, font(25), p['ink-2'], left + w, y + sourceLh / 2, inner - w);
    y += sourceLh + 8;
  }
  return { ops: d.ops, cuts: d.cuts() };
};

const drawCorrection: Draw = (c, o, measure, p, k, H) => {
  const W = SHARE_LAYOUTS.correction.width;
  const d = pen(measure);
  const left = 76;
  const right = W - left;
  const inner = right - left;
  const t = toneColours(p, c.verdict.tone);

  const footMid = H - 70;
  const rule = footMid - 34;
  d.bar(left, rule, inner, 1, p['line-2']);
  footer(d, c, o, measure, p, left, right, footMid, 18);
  const limit = rule - 28;

  header(d, c, o, p, left, right, 90, 21);
  let y = 140;

  if (o.subject && c.subject) {
    if (c.byline) y += d.para(c.byline, font(21), 28, p['ink-2'], left, y, inner, 1) + 10;
    const size = px(46 * k);
    const lh = px(size * 1.26);
    // The verdict and one point must still fit under the quote.
    y += d.para(quoted(c.subject, 280), font(size, 700), lh, p.ink, left, y, inner, room(y, limit - 330 * k, lh, 5)) + 40;
  }

  {
    const pad = 30;
    const top = y;
    const from = d.ops.length;
    let iy = top + pad;
    iy += d.para(c.verdict.label, font(29, 700), 38, t.fg, left + pad, iy, inner - 2 * pad, 2);
    const size = px(26 * k);
    const lh = px(size * 1.44);
    const summary = o.text ?? c.verdict.summary;
    if (summary) iy += 8 + d.para(summary, font(size), lh, t.text, left + pad, iy + 8, inner - 2 * pad, room(iy + 8, limit - pad, lh, 7));
    iy += pad;
    d.ops.splice(
      from,
      0,
      { kind: 'box', x: left, y: top, w: inner, h: iy - top, r: 10, fill: t.line },
      { kind: 'box', x: left + 2, y: top + 2, w: inner - 4, h: iy - top - 4, r: 8, fill: t.soft },
    );
    y = iy + 44;
  }

  // The heading is drawn only with a point under it; no room for one counts as a cut.
  if (c.points.length && room(y + 44, limit, px(25 * k * 1.46), 1) > 0) {
    d.line('WHAT THE RECORD SHOWS', font(19, 700), p['ink-2'], left, y + 13, inner);
    numbered(d, c.points, p, left, y + 44, inner, limit, px(25 * k), px(22 * k));
  } else if (c.points.length) d.dropped();
  return { ops: d.ops, cuts: d.cuts() };
};

const drawTimeline: Draw = (c, o, measure, p, k, H) => {
  const W = SHARE_LAYOUTS.timeline.width;
  const d = pen(measure);
  const left = 76;
  const right = W - left;
  const inner = right - left;
  const t = toneColours(p, c.verdict.tone);

  const footMid = H - 70;
  const rule = footMid - 34;
  d.bar(left, rule, inner, 1, p['line-2']);
  footer(d, c, o, measure, p, left, right, footMid, 18);
  const limit = rule - 28;

  header(d, c, o, p, left, right, 90, 21);
  let y = 132;

  if (o.subject && c.subject) {
    if (c.byline) y += d.para(c.byline, font(21), 28, p['ink-2'], left, y, inner, 1) + 8;
    const size = px(40 * k);
    const lh = px(size * 1.3);
    y += d.para(quoted(c.subject, 240), font(size, 700), lh, p.ink, left, y, inner, room(y, limit - 520 * k, lh, 4)) + 34;
  }
  d.bar(left, y, inner, 2, p.ink);
  y += 2 + 22;

  {
    const labelFont = font(27, 700);
    const labelWidth = d.line(c.verdict.label, labelFont, t.fg, left, y + 19, inner * 0.6);
    const size = px(23 * k);
    const lh = px(size * 1.44);
    const summary = o.text ?? c.verdict.summary;
    const beside = labelWidth < inner * 0.45;
    // Beside the label when it is short; under it otherwise.
    const h = summary
      ? beside
        ? d.para(summary, font(size), lh, p.ink, left, y + 19 - lh / 2 + 2, inner, 3, labelWidth + 18, true)
        : 38 + d.para(summary, font(size), lh, p.ink, left, y + 38, inner, 3)
      : 0;
    y += Math.max(38, h + (beside ? 19 - lh / 2 + 2 : 0)) + 20;
  }
  d.bar(left, y, inner, 1, p['line-2']);
  y += 1 + 38;

  const size = px(25 * k);
  const lh = px(size * 1.46);
  const dateWidth = 196;
  const railX = left + dateWidth + 34;
  const textX = railX + 28;
  const gap = px(38 * k);
  const moreRoom = c.moreEvents ? 40 : 0;
  let lastDot: number | null = null;
  let shown = 0;
  for (const ev of c.timeline) {
    const max = room(y, limit - moreRoom, lh, 4);
    if (max < 1) {
      d.dropped();
      break;
    }
    const dotY = y + lh / 2;
    if (lastDot !== null) d.bar(railX - 1, lastDot + 12, 2, dotY - lastDot - 24, p['line-2']);
    d.bar(railX - 7, dotY - 7, 14, 14, p.ink, 7);
    lastDot = dotY;
    const dateHeight = ev.date ? d.para(ev.date, font(size, 700), lh, p.ink, left, y, dateWidth, Math.min(2, max)) : 0;
    const textHeight = d.para(ev.event, font(size), lh, p.ink, textX, y, right - textX, max);
    y += Math.max(dateHeight, textHeight, lh) + gap;
    shown++;
  }
  const hidden = c.moreEvents + (c.timeline.length - shown);
  // The count of what is missing must itself fit: a picture that drops events without saying so misleads.
  if (hidden > 0) {
    if (room(y, limit, 28, 1)) d.line(`${hidden} more event${hidden === 1 ? '' : 's'} not shown`, font(20), p['ink-2'], textX, y + 14, right - textX);
    else d.dropped();
  }
  return { ops: d.ops, cuts: d.cuts() };
};

const drawSides: Draw = (c, o, measure, p, k, H) => {
  const W = SHARE_LAYOUTS.sides.width;
  const d = pen(measure);
  const left = 60;
  const right = W - left;
  const inner = right - left;
  const t = toneColours(p, c.verdict.tone);

  const footMid = H - 54;
  const rule = footMid - 30;
  d.bar(left, rule, inner, 1, p['line-2']);
  footer(d, c, o, measure, p, left, right, footMid, 16);
  const limit = rule - 22;

  header(d, c, o, p, left, right, 64, 17);
  let y = 98;
  {
    const labelWidth = d.line(c.verdict.label, font(44, 700), t.fg, left, y + 28, inner * 0.62);
    const size = px(22 * Math.max(k, 0.8));
    const lh = px(size * 1.36);
    const summary = o.text ?? c.verdict.summary;
    const lines = summary ? d.para(summary, font(size), lh, p['ink-2'], left, y + 34 - lh / 2, inner, 2, labelWidth + 20, true) / lh : 0;
    y += Math.max(56, 34 - lh / 2 + lines * lh) + 16;
  }
  d.bar(left, y, inner, 2, p.ink);
  y += 2 + 26;

  const headFont = font(15, 700);
  const hasSubject = !!c.subject;
  const hasPoints = c.points.length > 0;
  const columnGap = 68;
  const leftWidth = hasPoints ? px((inner - columnGap) * 0.494) : inner;
  const rightX = hasSubject ? left + leftWidth + columnGap : left;
  if (hasSubject) {
    d.line(c.subjectHeading.toUpperCase(), headFont, p['ink-2'], left, y + 10, leftWidth);
    const size = px(32 * k);
    const lh = px(size * 1.3);
    let ly = y + 34;
    ly += d.para(quoted(c.subject, 280), font(size, 700), lh, p.ink, left, ly, leftWidth, room(ly, limit - (c.byline ? 32 : 0), lh, 7)) + 8;
    if (c.byline) d.para(c.byline, font(17), 24, p['ink-2'], left, ly, leftWidth, room(ly, limit, 24, 2));
  }
  if (hasPoints) {
    d.line('THE RECORD SHOWS', headFont, p['ink-2'], rightX, y + 10, right - rightX);
    numbered(d, c.points, p, rightX, y + 34, right - rightX, limit, px(23 * k), px(16 * k));
  }
  return { ops: d.ops, cuts: d.cuts() };
};

const DRAW: Record<ShareLayoutId, Draw> = { note: drawNote, correction: drawCorrection, timeline: drawTimeline, sides: drawSides };

/**
 * Where everything sits: in the shortest frame, at the largest text size, at which all of it fits.
 * When something can never fit (a sentence too long for its two lines), the size is the largest at
 * which the fewest pieces are cut, so one long line does not shrink everything else.
 */
export function layoutShare(c: ShareContent, o: ShareOptions, measure: Measure, p: CardPalette): ShareLayout {
  const { width, heights } = SHARE_LAYOUTS[o.layout];
  const options: ShareOptions = { ...o, subject: o.layout === 'sides' ? true : o.subject, text: o.text === undefined ? undefined : cardText(o.text) };
  const growing = o.layout === 'note' || o.layout === 'timeline';
  let best: { ops: CardOp[]; cuts: number; height: number } | null = null;
  for (const [i, height] of heights.entries()) {
    const last = i === heights.length - 1;
    // A shorter frame is used only when the text stays near its full size in it.
    for (const k of [...(growing ? LARGER : []), ...(last ? SCALES : SCALES.slice(0, 2))]) {
      const drawn = DRAW[o.layout](c, options, measure, p, k, height);
      if (!best || drawn.cuts < best.cuts) best = { ...drawn, height };
      if (!drawn.cuts) break;
    }
    if (best && !best.cuts) break;
  }
  const chosen = best ?? { ops: [], cuts: 0, height: heights[0] ?? 0 };
  return { width, height: chosen.height, background: p.paper, ops: chosen.ops, truncated: chosen.cuts > 0 };
}
