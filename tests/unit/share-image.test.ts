import { describe, expect, it } from 'vitest';
import { CARD_PALETTES, type CardOp, type CardText, type Measure } from '@/lib/history/card';
import {
  layoutShare,
  noteFooter,
  quoted,
  replyText,
  SHARE_LAYOUT_IDS,
  SHARE_LAYOUTS,
  SHARE_MAX_EVENTS,
  SHARE_NOTE_CHARS,
  shareContent,
  shareLayoutsFor,
  type ShareOptions,
} from '@/lib/history/shareImage';
import type { CheckResult, Source } from '@/lib/pipeline/schema';

/** "Image to share": what goes on each layout, and that all of it stays inside the layout's fixed frame. */

const sizeOf = (font: string) => Number(/([\d.]+)px/.exec(font)?.[1] ?? 10);
/** A stand-in for canvas measureText: about half an em a character, bold a little wider. */
const measure: Measure = (text, font) => text.length * sizeOf(font) * 0.55 * (/^(6|7)00 /.test(font) ? 1.06 : 1);
const P = CARD_PALETTES.light;
const formatDate = () => 'Dec 13, 2026';

const source = (id: number, url: string, verified = true): Source => ({ id, title: 't', url, domain: new URL(url).hostname.replace(/^www\./, ''), verified });
function result(over: Partial<CheckResult> = {}): CheckResult {
  return {
    id: 'r1',
    createdAt: Date.UTC(2026, 11, 13, 12),
    input: {
      kind: 'post',
      pageUrl: 'https://x.com/ridgeline_report/status/1',
      pageTitle: 'Post',
      site: 'x.com',
      author: '@ridgeline_report',
      postedAt: '2026-12-12T17:41:00.000Z',
      text: '"The definition of insanity is doing the same thing over and over again and expecting different results." Einstein.',
      images: [],
      links: [],
      ask: { id: 'factcheck' },
    },
    provider: { id: 'gemini', label: 'Gemini', model: 'm' },
    narrative: 'n',
    verdict: { label: 'Misattributed', kind: 'misattributed', confidence: 'high', summary: 'Einstein never said or wrote this.' },
    claims: [{ text: 'Einstein said this', status: 'disputed', note: 'Not in his papers.', sourceIds: [1] }],
    sources: [
      source(1, 'https://quoteinvestigator.com/2017/03/23/same/'),
      source(2, 'https://en.wikiquote.org/wiki/Albert_Einstein'),
      source(3, 'https://archive.org/details/na-basic-text-1981'),
      source(4, 'https://example.org/another'),
    ],
    originalSource: { title: 'NA Basic Text', sourceId: 3 },
    evidence: { for: ['It is widely repeated.'], against: ['It first appears in print in 1981.', 'It was credited to Einstein from the 1990s on.'] },
    timeline: [
      { date: '1981', event: 'Appears in Narcotics Anonymous literature.' },
      { date: '1983', event: 'Rita Mae Brown uses it in a novel.' },
      { date: '1990s', event: 'It circulates with Einstein’s name.' },
    ],
    searchQueries: [],
    rawText: '',
    ...over,
  };
}
const options = (over: Partial<ShareOptions> = {}): ShareOptions => ({ layout: 'note', subject: false, sources: true, date: true, brand: true, ...over });
const texts = (ops: CardOp[]) => ops.filter((o): o is CardText => o.kind === 'text');
const words = (ops: CardOp[]) =>
  texts(ops)
    .map((t) => t.text)
    .join(' ');

describe('shareContent', () => {
  it('takes the points from the evidence in the verdict’s direction, and builds a short note from them', () => {
    const c = shareContent(result(), formatDate);
    expect(c.points).toEqual(['It first appears in print in 1981.', 'It was credited to Einstein from the 1990s on.']);
    expect(c.note).toBe('Einstein never said or wrote this. It first appears in print in 1981. It was credited to Einstein from the 1990s on.');
    expect(c.kicker).toBe('Fact-check');
    expect(c.byline).toBe('@ridgeline_report on x.com, Dec 13, 2026');
    expect(c.subjectHeading).toBe('The post says');
  });

  it('uses the evidence for it when the verdict is favorable, the claims’ notes when there is no evidence, then what is left out', () => {
    expect(shareContent(result({ verdict: { label: 'Supported', kind: 'supported', confidence: 'high', summary: 's' } })).points).toEqual([
      'It is widely repeated.',
    ]);
    expect(shareContent(result({ evidence: undefined })).points).toEqual(['Not in his papers.']);
    expect(shareContent(result({ evidence: undefined, claims: [], missingContext: 'The year.' })).points).toEqual(['The year.']);
    expect(shareContent(result({ evidence: undefined, claims: [] })).points).toEqual([]);
  });

  it('stops adding points to the note before it gets long', () => {
    const long = 'x'.repeat(200);
    const c = shareContent(result({ evidence: { for: [], against: [long, long] } }));
    expect(c.note.length).toBeLessThanOrEqual(SHARE_NOTE_CHARS);
    expect(c.note).toBe(`Einstein never said or wrote this. ${long}`);
  });

  it('lists up to three retrieved sources for the note, the original first, with the page’s path', () => {
    const c = shareContent(result());
    expect(c.noteSources).toEqual([
      { domain: 'archive.org', path: '/details/na-basic-text-1981' },
      { domain: 'quoteinvestigator.com', path: '/2017/03/23/same' },
      { domain: 'en.wikiquote.org', path: '/wiki/Albert_Einstein' },
    ]);
    expect(c.sourceLine).toBe('Sources: quoteinvestigator.com · en.wikiquote.org · archive.org · 1 more');
  });

  it('shows only the site for a search provider’s redirect link, and says when sources were only named', () => {
    const redirect: Source = {
      id: 1,
      title: 't',
      url: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc',
      domain: 'reuters.com',
      verified: true,
    };
    expect(shareContent(result({ sources: [redirect], originalSource: undefined })).noteSources).toEqual([{ domain: 'reuters.com', path: '' }]);
    const named = shareContent(result({ sources: [source(1, 'https://a.example/x', false)], originalSource: undefined }));
    expect(named.sourceLine).toBe('Sources named by the model: a.example');
    expect(shareContent(result({ sources: [] })).sourceLine).toBe('');
  });

  it('offers the timeline layout only when the check has dated events', () => {
    expect(shareLayoutsFor(shareContent(result()))).toEqual([...SHARE_LAYOUT_IDS]);
    expect(shareLayoutsFor(shareContent(result({ timeline: [{ date: '1981', event: 'One.' }] })))).toEqual(['note', 'correction', 'sides']);
    expect(shareLayoutsFor(shareContent(result({ timeline: undefined })))).not.toContain('timeline');
  });
});

describe('quoted', () => {
  it('turns quotation marks inside the checked words into single ones', () => {
    expect(quoted('As Einstein put it, "the definition of insanity."', 280)).toBe('“As Einstein put it, ‘the definition of insanity.’”');
    expect(quoted('“Curly” and "straight"', 280)).toBe('“‘Curly’ and ‘straight’”');
  });
  it('cuts long text with an ellipsis', () => {
    const q = quoted('word '.repeat(100), 40);
    expect(q.length).toBeLessThanOrEqual(42);
    expect(q).toMatch(/…”$/);
  });
});

describe('noteFooter', () => {
  const c = shareContent(result(), formatDate);
  it('always says a reader shared it and that it is not the site’s label', () => {
    for (const date of [true, false])
      for (const brand of [true, false]) expect(noteFooter(c, { date, brand })).toMatch(/by a reader\. Not a label from this site\.$/);
  });
  it('names the date and the extension only when they are included', () => {
    expect(noteFooter(c, { date: true, brand: true })).toBe('Checked Dec 13, 2026 with WhatsYourSource and shared by a reader. Not a label from this site.');
    expect(noteFooter(c, { date: false, brand: true })).toBe('Checked with WhatsYourSource and shared by a reader. Not a label from this site.');
    expect(noteFooter(c, { date: true, brand: false })).toBe('Checked Dec 13, 2026 and shared by a reader. Not a label from this site.');
    expect(noteFooter(c, { date: false, brand: false })).toBe('Shared by a reader. Not a label from this site.');
  });
});

describe('replyText', () => {
  it('puts the finding first, then the addresses of two retrieved pages, the original first', () => {
    expect(replyText(result(), 'Einstein never said this.')).toBe(
      'Einstein never said this.\nSources: https://archive.org/details/na-basic-text-1981 https://quoteinvestigator.com/2017/03/23/same/',
    );
  });
  it('fits a post: a link counts as 23 characters, and the finding is cut to what is left', () => {
    const text = replyText(result(), 'long '.repeat(100));
    const head = text.split('\n')[0]!;
    expect(head.length).toBeLessThanOrEqual(280 - ('Sources:'.length + 2 * 24) - 1);
    expect(head).toMatch(/…$/);
  });
  it('names the sites when the check has only redirect links, and never a link the model only wrote', () => {
    const redirect: Source = {
      id: 1,
      title: 't',
      url: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc',
      domain: 'reuters.com',
      verified: true,
    };
    expect(replyText(result({ sources: [redirect], originalSource: undefined }), 'Old photo.')).toBe('Old photo.\nSources: reuters.com');
    expect(replyText(result({ sources: [source(1, 'https://a.example/x', false)], originalSource: undefined }), 'Old photo.')).toBe(
      'Old photo.\nSources: a.example',
    );
    expect(replyText(result({ sources: [] }), 'Old photo.')).toBe('Old photo.');
  });
});

describe('layoutShare', () => {
  const c = shareContent(result(), formatDate);

  it.each(SHARE_LAYOUT_IDS)('keeps everything inside the %s frame, at one of its sizes', (layout) => {
    const l = layoutShare(c, options({ layout, subject: true }), measure, P);
    expect(l.width).toBe(SHARE_LAYOUTS[layout].width);
    expect(SHARE_LAYOUTS[layout].heights).toContain(l.height);
    expect(l.truncated).toBe(false);
    for (const op of l.ops) {
      if (op.kind === 'box') {
        expect(op.x).toBeGreaterThanOrEqual(0);
        expect(op.x + op.w).toBeLessThanOrEqual(l.width);
        expect(op.y + op.h).toBeLessThanOrEqual(l.height);
      } else if (op.kind === 'text') {
        const w = measure(op.text, op.font);
        const left = op.align === 'right' ? op.x - w : op.x;
        expect(left, op.text).toBeGreaterThanOrEqual(0);
        expect(left + w, op.text).toBeLessThanOrEqual(l.width);
        expect(op.y + sizeOf(op.font) / 2, op.text).toBeLessThanOrEqual(l.height);
      }
    }
  });

  it('draws the note with its heading, the verdict, the sources and the footer that says who shared it', () => {
    const l = layoutShare(c, options(), measure, P);
    const all = words(l.ops);
    expect(all).toContain('Context and sources');
    expect(all).toContain('Misattributed');
    expect(all).toContain('quoteinvestigator.com');
    expect(all).toContain('/wiki/Albert_Einstein');
    expect(all).toContain('Not a label from this site.');
    expect(l.ops.some((o) => o.kind === 'icon')).toBe(true);
    // The post's own words are left out of a note unless asked for: it sits under the post.
    expect(all).not.toContain('definition of insanity');
    expect(words(layoutShare(c, options({ subject: true }), measure, P).ops)).toContain('definition of insanity');
  });

  it('uses the user’s wording in place of the check’s', () => {
    expect(words(layoutShare(c, options({ text: 'My  own\nwords.' }), measure, P).ops)).toContain('My own words.');
    const correction = words(layoutShare(c, options({ layout: 'correction', subject: true, text: 'Reworded.' }), measure, P).ops);
    expect(correction).toContain('Reworded.');
    expect(correction).not.toContain('Einstein never said or wrote this.');
  });

  it('leaves out the sources, the date and the name when they are switched off', () => {
    const bare = layoutShare(c, options({ layout: 'correction', subject: true, sources: false, date: false, brand: false }), measure, P);
    const all = words(bare.ops);
    expect(all).not.toContain('Sources:');
    expect(all).not.toContain('Checked');
    expect(all).not.toContain('WhatsYourSource');
    expect(bare.ops.some((o) => o.kind === 'icon')).toBe(false);
    const note = words(layoutShare(c, options({ sources: false }), measure, P).ops);
    expect(note).not.toContain('quoteinvestigator.com');
  });

  it('always shows what was checked in the side-by-side layout', () => {
    const all = words(layoutShare(c, options({ layout: 'sides', subject: false }), measure, P).ops);
    expect(all).toContain('THE POST SAYS');
    expect(all).toContain('definition of insanity');
    expect(all).toContain('THE RECORD SHOWS');
  });

  it('makes a short timeline square and a long one tall, and says how many events it left out', () => {
    expect(layoutShare(c, options({ layout: 'timeline', subject: true }), measure, P).height).toBe(1080);
    const many = Array.from({ length: SHARE_MAX_EVENTS + 3 }, (_, i) => ({
      date: String(1980 + i),
      event: `Event ${i} happened and then some more words followed it in a long sentence.`,
    }));
    const long = layoutShare(shareContent(result({ timeline: many }), formatDate), options({ layout: 'timeline', subject: true }), measure, P);
    expect(long.height).toBe(1350);
    expect(words(long.ops)).toContain('3 more events not shown');
  });

  it('shrinks the text to fit before cutting it, and reports a cut it could not avoid', () => {
    const size = (text: string) => sizeOf(texts(layoutShare(c, options({ text }), measure, P).ops).find((t) => t.text.startsWith('Start'))!.font);
    expect(size('Start. ' + 'word '.repeat(20))).toBeGreaterThan(size('Start. ' + 'word '.repeat(110)));
    const huge = layoutShare(c, options({ text: 'Start. ' + 'word '.repeat(2000) }), measure, P);
    expect(huge.truncated).toBe(true);
    expect(words(huge.ops)).toContain('…');
    for (const t of texts(huge.ops)) expect(t.y).toBeLessThan(huge.height);
  });

  it('does not shrink everything because one line can never fit', () => {
    const summary = 'A very long sentence beside the verdict that cannot fit in two lines. '.repeat(6);
    const l = layoutShare(
      shareContent(result({ verdict: { label: 'Misattributed', kind: 'misattributed', confidence: 'high', summary } }), formatDate),
      options({ layout: 'sides' }),
      measure,
      P,
    );
    expect(l.truncated).toBe(true);
    const quote = texts(l.ops).find((t) => t.text.startsWith('“'))!;
    expect(sizeOf(quote.font)).toBeGreaterThanOrEqual(28);
  });

  it('uses the palette it is given', () => {
    const dark = layoutShare(c, options(), measure, CARD_PALETTES.dark);
    expect(dark.background).toBe(CARD_PALETTES.dark.paper);
    expect(texts(dark.ops).some((t) => t.color === CARD_PALETTES.dark.ink)).toBe(true);
  });
});
