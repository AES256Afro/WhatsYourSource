import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CARD_MAX_CLAIMS, CARD_PALETTES, CARD_WIDTH, cardContent, cardText, fitLines, layoutCard, type CardText, type Measure } from '@/lib/history/card';
import { questionFor } from '@/lib/pipeline/question';
import type { CheckResult, Claim, Source } from '@/lib/pipeline/schema';

/** "Save as image": what goes on the card, how text is fitted, and where it is drawn. */

const sizeOf = (font: string) => Number(/([\d.]+)px/.exec(font)?.[1] ?? 10);
/** A stand-in for canvas measureText: CJK characters a full em, others about half, bold a little wider. */
const measure: Measure = (text, font) => {
  const size = sizeOf(font);
  const bold = /^(6|7)00 /.test(font) ? 1.06 : 1;
  let w = 0;
  for (const ch of text) w += /\p{Script=Han}/u.test(ch) ? size : size * 0.55;
  return w * bold;
};
const F = '400 14px system-ui';
const PAD = 32;

function result(over: Partial<CheckResult> = {}): CheckResult {
  return {
    id: 'r1',
    createdAt: Date.UTC(2026, 11, 11, 12),
    input: { kind: 'text', text: 'the definition of insanity', pageUrl: 'https://medium.com/@a/why?session=secret', pageTitle: 'Why' },
    provider: { id: 'gemini', label: 'Gemini (your key)', model: 'gemini-3.8-flash' },
    narrative: 'n',
    verdict: { label: 'Misattributed', kind: 'misattributed', confidence: 'high', summary: 'Not Einstein.' },
    claims: [],
    sources: [],
    searchQueries: [],
    rawText: '',
    ...over,
  };
}
const claim = (i: number, status: Claim['status'] = 'disputed'): Claim => ({ text: `Claim ${i}`, status, note: `Reason ${i}`, sourceIds: [] });
const source = (id: number, domain: string, verified = true): Source => ({ id, title: domain, url: `https://${domain}/x`, domain, verified });

describe('fitLines', () => {
  it('keeps short text on one line, as written', () => {
    expect(fitLines('Not Einstein.', F, 300, 3, measure)).toEqual(['Not Einstein.']);
  });

  it('wraps at spaces, every line within the width, nothing lost when it all fits', () => {
    const text = 'Quote Investigator traced the earliest print appearance to a 1981 Narcotics Anonymous text, and Wikiquote lists it under Misattributed.';
    const lines = fitLines(text, F, 200, 20, measure);
    expect(lines.length).toBeGreaterThan(3);
    for (const l of lines) expect(measure(l, F)).toBeLessThanOrEqual(200);
    expect(lines.join(' ')).toBe(text);
  });

  it('stops at maxLines and ends the last line with an ellipsis that still fits', () => {
    const lines = fitLines('word '.repeat(500), F, 200, 3, measure);
    expect(lines).toHaveLength(3);
    expect(lines[2]).toMatch(/…$/);
    for (const l of lines) expect(measure(l, F)).toBeLessThanOrEqual(200);
  });

  it('breaks a word wider than the line (an address) between characters', () => {
    const url = 'https://example.com/a/very/long/path/that/keeps/going/without/any/spaces/at/all';
    const lines = fitLines(`see ${url} now`, F, 150, 10, measure);
    for (const l of lines) expect(measure(l, F)).toBeLessThanOrEqual(150);
    expect(lines.join('').replace(/\s/g, '')).toBe(`see${url}now`);
  });

  it('wraps text with no spaces (Chinese) and loses no characters', () => {
    const zh = '这是一个没有空格的很长的中文句子用于测试换行是否正确'.repeat(3);
    const lines = fitLines(zh, F, 140, 20, measure);
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(measure(l, F)).toBeLessThanOrEqual(140);
    expect(lines.join('')).toBe(zh);
  });

  it('never splits an emoji, even one made of several code points', () => {
    const family = '👨‍👩‍👧';
    const lines = fitLines(family.repeat(40), F, 60, 50, measure);
    for (const l of lines) {
      expect(l.isWellFormed()).toBe(true);
      expect(l.replaceAll(family, '')).toBe('');
    }
  });

  it('makes the first line narrower by the lead-in drawn before it', () => {
    const lines = fitLines('word '.repeat(60), F, 300, 10, measure, 120);
    expect(measure(lines[0]!, F)).toBeLessThanOrEqual(180);
    expect(measure(lines[1]!, F)).toBeGreaterThan(180);
  });

  it('cuts at the start of a word rather than inside it, when that loses little', () => {
    // The first line just fits "aaaa bbbb cccc", so the ellipsis has to cut into cccc.
    const lines = fitLines('aaaa bbbb cccc dddd eeee ffff gggg hhhh iiii jjjj', F, 110, 1, measure);
    expect(lines).toEqual(['aaaa bbbb…']);
  });

  it('drops controls that reorder text, collapses whitespace, and gives nothing for empty text', () => {
    expect(cardText('a\u202Eb\u2066c\u200B d\n\n e')).toBe('abc d e');
    expect(fitLines('   \n ', F, 200, 3, measure)).toEqual([]);
    expect(fitLines('text', F, 200, 0, measure)).toEqual([]);
  });
});

describe('cardContent', () => {
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

  it('takes the quote, the site, the question, the verdict, the date and the model from the result', () => {
    const c = cardContent(result(), day);
    expect(c.subjectLabel).toBe('Checked text · medium.com');
    expect(c.subject).toBe('the definition of insanity');
    expect(c.ask).toEqual({ label: 'Fact-check', question: questionFor(undefined, 'text') });
    expect(c.verdict).toEqual({ label: 'Misattributed', confidence: 'High confidence', summary: 'Not Einstein.', tone: 'warn' });
    expect(c.date).toBe('2026-12-11');
    expect(c.model).toBe('Gemini · gemini-3.8-flash');
    expect(cardContent(result({ provider: { id: 'openai-compat', label: 'Ollama', model: 'qwen3:8b' } })).model).toBe('Ollama · qwen3:8b');
    expect(c.notice).toBeUndefined();
  });

  it('shows a question asked directly as the subject, with no question line', () => {
    const c = cardContent(result({ input: { kind: 'text', text: 'Did Einstein say it?', pageUrl: '', pageTitle: '', question: true } }));
    expect(c.subjectLabel).toBe('Question asked');
    expect(c.subject).toBe('Did Einstein say it?');
    expect(c.ask).toBeUndefined();
  });

  it(`keeps ${CARD_MAX_CLAIMS} claims with their rating and reason, and counts the rest`, () => {
    const statuses: Claim['status'][] = ['supported', 'disputed', 'misleading', 'unverified', 'disputed', 'disputed'];
    const c = cardContent(result({ claims: statuses.map((s, i) => claim(i + 1, s)) }));
    expect(c.claims.map((x) => [x.status, x.tone])).toEqual([
      ['Supported', 'ok'],
      ['Disputed', 'bad'],
      ['Misleading', 'warn'],
      ['Unverified', 'muted'],
    ]);
    expect(c.claims[0]).toMatchObject({ text: 'Claim 1', reason: 'Reason 1' });
    expect(c.moreClaims).toBe(2);
  });

  it('lists up to three sites, retrieved ones first and each once, and counts the rest', () => {
    const c = cardContent(
      result({
        sources: [source(1, 'model-only.example', false), source(2, 'a.org'), source(3, 'a.org'), source(4, 'b.org'), source(5, 'c.org'), source(6, 'd.org')],
      }),
    );
    expect(c.sources).toEqual({ domains: ['a.org', 'b.org', 'c.org'], more: 1, unverified: false });
  });

  it('says so when the model only named its sources', () => {
    const c = cardContent(result({ sources: [source(1, 'x.org', false), source(2, 'y.org', false)] }));
    expect(c.sources).toEqual({ domains: ['x.org', 'y.org'], more: 0, unverified: true });
    expect(cardContent(result()).sources.domains).toEqual([]);
  });

  it('names a post by site and author, a page by title, and never shows a page address query', () => {
    const post = cardContent(
      result({
        input: { kind: 'post', pageUrl: 'https://x.com/a', pageTitle: 't', site: 'x.com', author: '@someone', text: 'Post text', images: [], links: [] },
      }),
    );
    expect(post.subjectLabel).toBe('Checked post · x.com · @someone');
    expect(post.subject).toBe('Post text');
    const page = cardContent(result({ input: { kind: 'page', url: 'https://news.example/story?token=abc#x', title: '' } }));
    expect(page.subjectLabel).toBe('Checked page · news.example');
    expect(page.subject).toBe('news.example/story');
  });

  it('names an image by its description and calls its original the earliest match', () => {
    const c = cardContent(
      result({
        input: { kind: 'image', srcUrl: 'data:image/png;base64,AAAA', pageUrl: '', pageTitle: '', alt: 'Flooded street' },
        originalSource: { title: 'Floods in Jakarta', publisher: 'Reuters', date: '2019-01-04' },
      }),
    );
    expect(c.subjectLabel).toBe('Checked image');
    expect(c.subject).toBe('Flooded street');
    expect(c.original).toEqual({ heading: 'Earliest match found', title: 'Floods in Jakarta', meta: 'Reuters · 2019-01-04' });
  });

  it('carries the panel’s warning when the answer came back incomplete', () => {
    expect(cardContent(result({ degraded: true, truncated: true })).notice).toMatch(/stopped before it was finished/);
    expect(cardContent(result({ degraded: true })).notice).toMatch(/prose only/);
  });
});

describe('layoutCard', () => {
  const texts = (ops: ReturnType<typeof layoutCard>['ops']) => ops.filter((o): o is CardText => o.kind === 'text');
  const huge = result({
    input: {
      kind: 'post',
      pageUrl: 'https://x.com/a',
      pageTitle: 't',
      site: 'x.com',
      author: '@someone_with_a_very_long_handle_that_keeps_going_and_going',
      text: `https://example.com/${'path/'.repeat(80)} ${'长'.repeat(400)} ${'lorem ipsum '.repeat(1000)}`,
      images: [],
      links: [],
      ask: { id: 'custom', custom: 'Who is behind this, who pays for it, and has the same claim been made before? '.repeat(4) },
    },
    verdict: {
      label: 'Misleading because the numbers are from another year and another country '.repeat(3),
      kind: 'misleading',
      confidence: 'medium',
      summary: 'word '.repeat(600),
    },
    claims: Array.from({ length: 9 }, (_, i) => ({ ...claim(i), text: 'The rate tripled in one month, says a chart '.repeat(8), note: 'x'.repeat(500) })),
    originalSource: { title: 'A long title '.repeat(40), publisher: 'P'.repeat(300), date: '2019' },
    sources: Array.from({ length: 9 }, (_, i) => source(i + 1, `subdomain-${i}.${'very-long-'.repeat(20)}example.org`)),
    degraded: true,
    truncated: true,
  });

  it('keeps every line of text inside the card’s margins, however long the content', () => {
    for (const r of [result({ claims: [claim(1)], sources: [source(1, 'a.org')] }), huge]) {
      const layout = layoutCard(cardContent(r), measure, CARD_PALETTES.light);
      for (const t of texts(layout.ops)) {
        const w = measure(t.text, t.font);
        const left = t.align === 'right' ? t.x - w : t.x;
        expect(left, t.text).toBeGreaterThanOrEqual(PAD - 0.01);
        expect(left + w, t.text).toBeLessThanOrEqual(CARD_WIDTH - PAD + 0.01);
        expect(t.y).toBeGreaterThan(0);
        expect(t.y).toBeLessThan(layout.height);
      }
      for (const b of layout.ops.filter((o) => o.kind === 'box')) {
        expect(b.x).toBeGreaterThanOrEqual(PAD);
        expect(b.x + b.w).toBeLessThanOrEqual(CARD_WIDTH - PAD + 0.01);
        expect(b.y + b.h).toBeLessThan(layout.height);
      }
    }
  });

  it('never runs a verdict or claim into its rating pill', () => {
    const layout = layoutCard(cardContent(huge), measure, CARD_PALETTES.light);
    const pills = layout.ops.filter((o) => o.kind === 'box' && o.h <= 22 && o.r === o.h / 2);
    expect(pills).toHaveLength(1 + CARD_MAX_CLAIMS);
    for (const pill of pills) {
      if (pill.kind !== 'box') continue;
      const beside = texts(layout.ops).filter((t) => t.y > pill.y - 10 && t.y < pill.y + pill.h + 10 && t.x < pill.x);
      expect(beside.length).toBeGreaterThan(0);
      for (const t of beside) expect(t.x + measure(t.text, t.font), t.text).toBeLessThanOrEqual(pill.x);
    }
  });

  it('has a bounded height: long input is cut, not stretched', () => {
    const small = layoutCard(cardContent(result()), measure, CARD_PALETTES.light);
    const big = layoutCard(cardContent(huge), measure, CARD_PALETTES.light);
    expect(small.width).toBe(CARD_WIDTH);
    expect(big.height).toBeGreaterThan(small.height);
    expect(big.height).toBeLessThan(1500);
    const lines = texts(big.ops).map((t) => t.text);
    expect(lines.filter((l) => l.startsWith('The rate tripled'))).toHaveLength(CARD_MAX_CLAIMS);
    expect(lines).toContain('5 more claims not shown');
  });

  it('draws the verdict, claims, original source, sites, date and footer', () => {
    const r = result({
      claims: [claim(1, 'disputed'), claim(2, 'misleading')],
      originalSource: { title: 'Narcotics Anonymous, Basic Text (1981)', publisher: 'Narcotics Anonymous', date: '1981' },
      sources: [source(1, 'quoteinvestigator.com'), source(2, 'en.wikiquote.org')],
    });
    const lines = texts(
      layoutCard(
        cardContent(r, () => '11 Dec 2026'),
        measure,
        CARD_PALETTES.light,
      ).ops,
    ).map((t) => t.text);
    for (const want of [
      'CHECKED TEXT · MEDIUM.COM',
      'Fact-check:',
      'Misattributed',
      'High confidence',
      'Not Einstein.',
      'CLAIMS FOUND',
      'Claim 1',
      'Disputed',
      'Reason 1',
      'Misleading',
      'LIKELY ORIGINAL SOURCE',
      'Narcotics Anonymous, Basic Text (1981)',
      'Narcotics Anonymous · 1981',
      'quoteinvestigator.com · en.wikiquote.org',
      'Checked with WhatsYourSource',
      '11 Dec 2026',
      'Answer from Gemini · gemini-3.8-flash',
    ])
      expect(lines).toContain(want);
  });

  it('draws each box before the text on it, in the theme’s colours', () => {
    for (const theme of ['light', 'dark'] as const) {
      const p = CARD_PALETTES[theme];
      const layout = layoutCard(cardContent(result({ claims: [claim(1)] })), measure, p);
      expect(layout.background).toBe(p.paper);
      const verdictBox = layout.ops.findIndex((o) => o.kind === 'box' && o.fill === p['warn-soft'] && o.stroke === p['warn-line']);
      const verdictText = layout.ops.findIndex((o) => o.kind === 'text' && o.text === 'Misattributed');
      expect(verdictBox).toBeGreaterThanOrEqual(0);
      expect(verdictBox).toBeLessThan(verdictText);
      expect(layout.ops[verdictText]).toMatchObject({ color: p.warn });
      const claimBox = layout.ops.findIndex((o) => o.kind === 'box' && o.fill === p.paper && o.stroke === p.line);
      expect(claimBox).toBeLessThan(layout.ops.findIndex((o) => o.kind === 'text' && o.text === 'Claim 1'));
    }
  });

  it('puts the date under the name when a long local date would meet it', () => {
    const layout = layoutCard(
      cardContent(result(), () => 'D'.repeat(60)),
      measure,
      CARD_PALETTES.light,
    );
    const brand = texts(layout.ops).find((t) => t.text === 'Checked with WhatsYourSource')!;
    const date = texts(layout.ops).find((t) => t.text.startsWith('DDD'))!;
    expect(date.align).toBeUndefined();
    expect(date.y).toBeGreaterThan(brand.y);
  });
});

describe('card colours', () => {
  // Vitest runs from the repository root.
  const css = readFileSync(join(process.cwd(), 'src/styles/app.css'), 'utf8');
  const tokens = (block: string) => Object.fromEntries([...block.matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{3,8})/gi)].map((m) => [m[1], m[2]!.toLowerCase()]));
  const light = tokens(css.slice(css.indexOf('@theme'), css.indexOf('@media (prefers-color-scheme: dark)')));
  const dark = tokens(css.slice(css.indexOf('@media (prefers-color-scheme: dark)'), css.indexOf('@layer base')));

  it('are the panel’s own tokens, in light and in dark', () => {
    for (const [key, value] of Object.entries(CARD_PALETTES.light)) expect(light[key], key).toBe(value);
    for (const [key, value] of Object.entries(CARD_PALETTES.dark)) expect(dark[key], key).toBe(value);
  });
});
