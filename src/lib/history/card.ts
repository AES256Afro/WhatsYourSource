import { isDirectQuestion } from '../messaging/limits';
import type { CheckInput } from '../messaging/protocol';
import { askLabel, questionFor } from '../pipeline/question';
import { providerShortName } from '../providers/labels';
import { CLAIM_STATUS_LABEL, toneForClaim, toneForVerdict, type CheckResult, type Tone } from '../pipeline/schema';
import { domainOf } from '../util/url';

/*
 * "Save as image": one result as a picture, drawn on the user's device from the result's own fields,
 * so every word on it comes from the check and nothing is generated or uploaded. This module is the
 * pure part (what goes on the card, how text is fitted, where everything sits); `ui/resultCard.ts`
 * draws the layout on a canvas.
 */

/** Width in CSS pixels of `text` drawn in `font`: the canvas's measureText in the panel, a stand-in in tests. */
export type Measure = (text: string, font: string) => number;

/** The panel's colour tokens (src/styles/app.css, without `--color-`); a test keeps the two in step. */
export interface CardPalette {
  paper: string;
  'surface-2': string;
  line: string;
  'line-2': string;
  'line-strong': string;
  ink: string;
  'ink-2': string;
  'ink-3': string;
  accent: string;
  'accent-line': string;
  'accent-wash': string;
  ok: string;
  'ok-soft': string;
  'ok-line': string;
  warn: string;
  'warn-ink': string;
  'warn-soft': string;
  'warn-line': string;
  bad: string;
  'bad-ink': string;
  'bad-soft': string;
  'bad-line': string;
  'muted-soft': string;
}

export const CARD_PALETTES: Record<'light' | 'dark', CardPalette> = {
  light: {
    paper: '#ffffff',
    'surface-2': '#f3f4f6',
    line: '#e3e6ea',
    'line-2': '#d6dae0',
    'line-strong': '#8e95a0',
    ink: '#15181c',
    'ink-2': '#4b5563',
    'ink-3': '#6b7280',
    accent: '#0f5fa8',
    'accent-line': '#bfd7f5',
    'accent-wash': '#f2f7fd',
    ok: '#166534',
    'ok-soft': '#dcfce7',
    'ok-line': '#9bd6b0',
    warn: '#7a4e00',
    'warn-ink': '#5c3d00',
    'warn-soft': '#fef3c7',
    'warn-line': '#f5d77a',
    bad: '#991b1b',
    'bad-ink': '#7f1d1d',
    'bad-soft': '#fee2e2',
    'bad-line': '#f3b4b4',
    'muted-soft': '#e5e7eb',
  },
  dark: {
    paper: '#15181c',
    'surface-2': '#242930',
    line: '#2c3138',
    'line-2': '#3a4049',
    'line-strong': '#667080',
    ink: '#e8eaed',
    'ink-2': '#a8b0ba',
    'ink-3': '#8b939e',
    accent: '#6fb1f0',
    'accent-line': '#2f5478',
    'accent-wash': '#121e2b',
    ok: '#7ed29a',
    'ok-soft': '#12301d',
    'ok-line': '#2f5a3d',
    warn: '#f1c35a',
    'warn-ink': '#f6d98c',
    'warn-soft': '#332a10',
    'warn-line': '#6b5520',
    bad: '#f28b8b',
    'bad-ink': '#f6b1b1',
    'bad-soft': '#3a1818',
    'bad-line': '#6e2a2a',
    'muted-soft': '#2c3138',
  },
};

export const CARD_MAX_CLAIMS = 4;
export const CARD_MAX_SOURCES = 3;

export interface CardContent {
  /** What was checked, and where: "Checked text · medium.com". */
  subjectLabel: string;
  /** The quote, the post's text, the page's title or the image's description; '' when there is none. */
  subject: string;
  /** The question, unless it was asked directly (then it is the subject). */
  ask?: { label: string; question: string };
  verdict: { label: string; confidence: string; summary: string; tone: Tone };
  /** Set when the answer came back incomplete, so the card does not look more certain than the panel. */
  notice?: string;
  claims: { text: string; status: string; tone: Tone; reason: string }[];
  /** Claims the check found beyond those on the card. */
  moreClaims: number;
  original?: { heading: string; title: string; meta: string };
  /** Sites of the sources, those the provider retrieved first; `unverified` when the model only named them. */
  sources: { domains: string[]; more: number; unverified: boolean };
  date: string;
  /** The provider and model that answered. */
  model: string;
}

const httpDomain = (u: string) => (/^https?:/i.test(u) ? domainOf(u) : '');
const joinDot = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ');

/** A page address without its query or fragment, which can carry a session or a share token. */
function bareAddress(u: string): string {
  try {
    const url = new URL(u);
    return `${url.host}${url.pathname === '/' ? '' : url.pathname}`;
  } catch {
    return '';
  }
}

function subjectOf(input: CheckInput): { label: string; text: string } {
  if (isDirectQuestion(input)) return { label: 'Question asked', text: input.text };
  switch (input.kind) {
    case 'text':
      return { label: joinDot('Checked text', httpDomain(input.pageUrl)), text: input.text };
    case 'post':
      return { label: joinDot('Checked post', input.site, input.author), text: input.text };
    case 'page':
      return { label: joinDot('Checked page', httpDomain(input.url)), text: input.title || bareAddress(input.url) };
    case 'image':
      return { label: joinDot('Checked image', httpDomain(input.pageUrl)), text: input.alt ?? '' };
  }
}

const unique = (xs: string[]) => [...new Set(xs.filter(Boolean))];

/** What goes on the card, taken from the result and nothing else. */
export function cardContent(
  r: CheckResult,
  formatDate = (ms: number) => new Date(ms).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }),
): CardContent {
  const subject = subjectOf(r.input);
  const retrieved = unique(r.sources.filter((s) => s.verified).map((s) => s.domain));
  const pool = retrieved.length ? retrieved : unique(r.sources.map((s) => s.domain));
  const domains = pool.slice(0, CARD_MAX_SOURCES);
  const o = r.originalSource;
  return {
    subjectLabel: subject.label,
    subject: subject.text,
    ask: isDirectQuestion(r.input) ? undefined : { label: askLabel(r.input.ask), question: questionFor(r.input.ask, r.input.kind) },
    verdict: {
      label: r.verdict.label,
      confidence: `${r.verdict.confidence.charAt(0).toUpperCase()}${r.verdict.confidence.slice(1)} confidence`,
      summary: r.verdict.summary,
      tone: toneForVerdict(r.verdict.kind),
    },
    notice: r.degraded
      ? r.truncated
        ? 'The answer stopped before it was finished, so parts may be missing.'
        : 'The model answered in prose only, so claims and sources could not be read from it.'
      : undefined,
    claims: r.claims
      .slice(0, CARD_MAX_CLAIMS)
      .map((c) => ({ text: c.text, status: CLAIM_STATUS_LABEL[c.status], tone: toneForClaim(c.status), reason: c.note })),
    moreClaims: Math.max(0, r.claims.length - CARD_MAX_CLAIMS),
    original: o?.title.trim()
      ? { heading: r.input.kind === 'image' ? 'Earliest match found' : 'Likely original source', title: o.title, meta: joinDot(o.publisher, o.date) }
      : undefined,
    sources: { domains, more: pool.length - domains.length, unverified: !retrieved.length && pool.length > 0 },
    date: formatDate(r.createdAt),
    // The name on the panel's badge: "Gemini (your key)" would read as the reader's key on a shared picture.
    model: joinDot(r.provider.id === 'openai-compat' ? r.provider.label : providerShortName(r.provider.id), r.provider.model),
  };
}

// Embedding, override and isolate controls can show text in an order other than the one it has;
// zero-width spaces, word joiners and byte-order marks only get in the way of wrapping.
const HIDDEN = /[\u200B\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;

/** Text as the card shows it: one paragraph, no controls that reorder it. */
export function cardText(s: string): string {
  return s.replace(HIDDEN, '').replace(/\s+/g, ' ').trim();
}

let segmenter: Intl.Segmenter | null | undefined;
/** User-perceived characters, so a word is never broken inside an emoji or an accented letter. */
function graphemes(s: string): string[] {
  segmenter ??= typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
  return segmenter ? Array.from(segmenter.segment(s), (x) => x.segment) : Array.from(s);
}

const ELLIPSIS = '…';

/** The longest start of `line` that fits with an ellipsis after it. */
function ellipsize(line: string, font: string, width: number, measure: Measure): string {
  const gs = graphemes(line);
  let keep = gs.length;
  while (keep > 0 && measure(gs.slice(0, keep).join('') + ELLIPSIS, font) > width) keep--;
  let text = gs.slice(0, keep).join('');
  // A cut inside a word goes back to the word's start, unless that would empty most of the line.
  if (keep < gs.length && !/\s/u.test(gs[keep] ?? ' ')) {
    const space = text.lastIndexOf(' ');
    if (space > text.length * 0.6) text = text.slice(0, space);
  }
  return text.replace(/[\s.,;:!?·\-\u2013\u2014]+$/u, '') + ELLIPSIS;
}

/**
 * `text` broken into lines no wider than `maxWidth`, at most `maxLines` of them; when it does not
 * all fit, the last line ends in an ellipsis. Words wider than a line (an address, a run of CJK
 * text) are broken between characters. The first line is `firstIndent` narrower, for a lead-in
 * drawn before it.
 */
export function fitLines(text: string, font: string, maxWidth: number, maxLines: number, measure: Measure, firstIndent = 0): string[] {
  const clean = cardText(text);
  if (!clean || maxLines < 1) return [];
  const out: string[] = [];
  const widthOf = (i: number) => (i === 0 ? maxWidth - firstIndent : maxWidth);
  const fits = (s: string) => measure(s, font) <= widthOf(out.length);
  let line = '';
  let cut = false;
  words: for (const word of clean.split(' ')) {
    const joined = line ? `${line} ${word}` : word;
    if (fits(joined)) {
      line = joined;
      continue;
    }
    if (line) {
      out.push(line);
      line = '';
      if (out.length === maxLines) {
        cut = true;
        break;
      }
    }
    if (fits(word)) {
      line = word;
      continue;
    }
    for (const g of graphemes(word)) {
      if (line && !fits(line + g)) {
        out.push(line);
        line = '';
        if (out.length === maxLines) {
          cut = true;
          break words;
        }
      }
      line += g;
    }
  }
  if (!cut && line) out.push(line);
  if (cut) {
    const last = out.length - 1;
    out[last] = ellipsize(out[last] ?? '', font, widthOf(last), measure);
  }
  return out;
}

export interface CardBox {
  kind: 'box';
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
  fill?: string;
  stroke?: string;
}
/** One line of text; `y` is the middle of the line (drawn with textBaseline 'middle'), `x` its left edge, or its right edge when aligned right. */
export interface CardText {
  kind: 'text';
  x: number;
  y: number;
  text: string;
  font: string;
  color: string;
  align?: 'right';
}
/** The extension's own mark (the lens with a tick), stroked inside a square of `size` at `x`, `y`. */
export interface CardIcon {
  kind: 'icon';
  name: 'lens';
  x: number;
  y: number;
  size: number;
  color: string;
}
export type CardOp = CardBox | CardText | CardIcon;
export interface CardLayout {
  width: number;
  height: number;
  background: string;
  /** In drawing order: a box comes before the text on it. */
  ops: CardOp[];
}

/** CSS pixels; the PNG is drawn at twice this. */
export const CARD_WIDTH = 600;
const PAD = 32;
const GAP = 20;
const FAMILY = `system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif`;
const font = (size: number, weight = 400) => `${weight} ${size}px ${FAMILY}`;
export { font as cardFont };

function toneColours(p: CardPalette, tone: Tone) {
  switch (tone) {
    case 'ok':
      return { fg: p.ok, text: p.ok, soft: p['ok-soft'], line: p['ok-line'], pill: p['ok-soft'], pillText: p.ok };
    case 'warn':
      return { fg: p.warn, text: p['warn-ink'], soft: p['warn-soft'], line: p['warn-line'], pill: p['warn-soft'], pillText: p.warn };
    case 'bad':
      return { fg: p.bad, text: p['bad-ink'], soft: p['bad-soft'], line: p['bad-line'], pill: p['bad-soft'], pillText: p.bad };
    case 'muted':
      return { fg: p.ink, text: p['ink-2'], soft: p['surface-2'], line: p['line-strong'], pill: p['muted-soft'], pillText: p['ink-2'] };
  }
}

/** Where everything on the card sits, for the panel's fonts (`measure`) and colours (`p`). */
export function layoutCard(c: CardContent, measure: Measure, p: CardPalette): CardLayout {
  const ops: CardOp[] = [];
  const inner = CARD_WIDTH - 2 * PAD;
  let y = PAD;

  /** Up to `maxLines` lines of `text` from `top`; returns the height used. */
  const para = (text: string, f: string, lh: number, color: string, x: number, top: number, width: number, maxLines: number, indent = 0) => {
    const lines = fitLines(text, f, width, maxLines, measure, indent);
    lines.forEach((t, i) => ops.push({ kind: 'text', x: i === 0 ? x + indent : x, y: top + i * lh + lh / 2, text: t, font: f, color }));
    return lines.length * lh;
  };
  /** A box under what was drawn since `from`. */
  const boxUnder = (from: number, box: Omit<CardBox, 'kind'>) => ops.splice(from, 0, { kind: 'box', ...box });
  const heading = (text: string) => {
    y += para(text.toUpperCase(), font(11.5, 700), 16, p['ink-2'], PAD, y, inner, 1) + 8;
  };
  const pill = (
    text: string,
    f: string,
    h: number,
    padX: number,
    right: number,
    top: number,
    fill: string | undefined,
    stroke: string | undefined,
    color: string,
  ) => {
    const w = measure(text, f) + 2 * padX;
    ops.push({ kind: 'box', x: right - w, y: top, w, h, r: h / 2, fill, stroke });
    ops.push({ kind: 'text', x: right - w + padX, y: top + h / 2, text, font: f, color });
    return w;
  };

  // What was checked.
  heading(c.subjectLabel);
  if (c.subject) {
    const top = y;
    const h = para(c.subject, font(17), 24, p.ink, PAD + 16, top, inner - 16, 6);
    ops.push({ kind: 'box', x: PAD, y: top + 2, w: 3, h: h - 4, r: 1.5, fill: p['accent-line'] });
    y += h;
  }
  y += GAP - 6;

  // The question, with its name as a lead-in on the first line.
  if (c.ask) {
    const lead = `${c.ask.label}:`;
    const leadFont = font(13.5, 600);
    const indent = measure(`${lead} `, leadFont);
    ops.push({ kind: 'text', x: PAD, y: y + 19 / 2, text: lead, font: leadFont, color: p.ink });
    // A lead-in that leaves no room (it never does for the preset names) puts the question under it.
    const under = indent > inner / 2;
    y += (under ? 19 : 0) + para(`“${c.ask.question}”`, font(13.5), 19, p['ink-2'], PAD, under ? y + 19 : y, inner, 3, under ? 0 : indent);
    y += GAP;
  }

  // The verdict, in the colours of the panel's banner.
  {
    const t = toneColours(p, c.verdict.tone);
    const top = y;
    const from = ops.length;
    const bp = 16;
    const pillFont = font(12, 600);
    const pillW = measure(c.verdict.confidence, pillFont) + 20;
    let iy = top + bp;
    pill(c.verdict.confidence, pillFont, 22, 10, PAD + inner - bp, iy + 3, undefined, t.line, t.fg);
    iy += Math.max(28, para(c.verdict.label, font(22, 700), 28, t.fg, PAD + bp, iy, inner - 2 * bp - pillW - 12, 2));
    if (c.verdict.summary) iy += 6 + para(c.verdict.summary, font(14.5), 21, t.text, PAD + bp, iy + 6, inner - 2 * bp, 5);
    iy += bp;
    boxUnder(from, { x: PAD, y: top, w: inner, h: iy - top, r: 12, fill: t.soft, stroke: t.line });
    y = iy + GAP;
  }

  if (c.notice) {
    const top = y;
    const from = ops.length;
    const h = para(c.notice, font(13), 18, p['warn-ink'], PAD + 12, top + 10, inner - 24, 3);
    boxUnder(from, { x: PAD, y: top, w: inner, h: h + 20, r: 10, fill: p['warn-soft'], stroke: p['warn-line'] });
    y += h + 20 + GAP;
  }

  if (c.claims.length) {
    heading('Claims found');
    const cp = 12;
    for (const claim of c.claims) {
      const t = toneColours(p, claim.tone);
      const top = y;
      const from = ops.length;
      const pillW = pill(claim.status, font(11.5, 600), 20, 8, PAD + inner - cp, top + cp, t.pill, undefined, t.pillText);
      let iy = top + cp + Math.max(20, para(claim.text, font(14, 600), 19, p.ink, PAD + cp, top + cp, inner - 2 * cp - pillW - 10, 2));
      if (claim.reason) iy += 3 + para(claim.reason, font(12.5), 17, p['ink-2'], PAD + cp, iy + 3, inner - 2 * cp, 1);
      iy += cp;
      boxUnder(from, { x: PAD, y: top, w: inner, h: iy - top, r: 10, fill: p.paper, stroke: p.line });
      y = iy + 8;
    }
    if (c.moreClaims) y += para(`${c.moreClaims} more claim${c.moreClaims === 1 ? '' : 's'} not shown`, font(12.5), 17, p['ink-2'], PAD, y, inner, 1) + 8;
    y += GAP - 8;
  }

  if (c.original) {
    heading(c.original.heading);
    const top = y;
    const from = ops.length;
    let iy = top + 12 + para(c.original.title, font(14, 600), 19, p.ink, PAD + 12, top + 12, inner - 24, 2);
    if (c.original.meta) iy += 2 + para(c.original.meta, font(12.5), 17, p['ink-2'], PAD + 12, iy + 2, inner - 24, 1);
    iy += 12;
    boxUnder(from, { x: PAD, y: top, w: inner, h: iy - top, r: 10, fill: p['accent-wash'], stroke: p['accent-line'] });
    y = iy + GAP;
  }

  if (c.sources.domains.length) {
    heading(c.sources.unverified ? 'Sources named by the model, not retrieved' : 'Sources');
    const f = font(13.5);
    // Each site is cut to a line of its own, so a long one never pushes the others or the count off the card.
    const sites = c.sources.domains.map((d) => fitLines(d, f, inner, 1, measure)[0] ?? '');
    const more = c.sources.more ? `${c.sources.more} more` : '';
    y += para([...sites, more].filter(Boolean).join(' · '), f, 19, p['ink-2'], PAD, y, inner, CARD_MAX_SOURCES + 1) + GAP;
  }

  // Footer: who drew the card, when the check ran, and which model answered.
  ops.push({ kind: 'box', x: PAD, y, w: inner, h: 1, r: 0, fill: p.line });
  y += 14;
  const brand = 'Checked with WhatsYourSource';
  const footFont = font(12.5, 600);
  const dateFont = font(12.5);
  ops.push({ kind: 'text', x: PAD, y: y + 9, text: brand, font: footFont, color: p['ink-2'] });
  // The date goes right of the name, or under it when a long local date format would meet it.
  if (measure(brand, footFont) + 16 + measure(c.date, dateFont) <= inner) {
    ops.push({ kind: 'text', x: PAD + inner, y: y + 9, text: c.date, font: dateFont, color: p['ink-2'], align: 'right' });
    y += 18;
  } else {
    y += 18 + para(c.date, dateFont, 18, p['ink-2'], PAD, y + 18, inner, 1);
  }
  if (c.model) y += 2 + para(`Answer from ${c.model}`, font(12), 17, p['ink-3'], PAD, y + 2, inner, 2);

  return { width: CARD_WIDTH, height: Math.ceil(y + PAD), background: p.paper, ops };
}
