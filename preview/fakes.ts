/**
 * Dev-only harness: runs the side panel / popup outside the browser extension runtime.
 * `?scenario=` picks the seeded state: fresh (onboarding), home, nosel, result, history, popup, local, image, account
 * (the tab is a made-up account's page, with canned posts to read).
 * Never shipped — only used by `npm run preview`.
 */
import { fakeBrowser } from 'wxt/testing/fake-browser';

const CANNED_ANSWER = `No: there is no evidence Einstein ever said this. The line is attributed to him all over the web, but it does not appear in his published writings. Quote Investigator traced the earliest print appearance to a 1981 Narcotics Anonymous text, and Wikiquote lists it under "Misattributed".

\`\`\`json
{
  "verdict": { "label": "Misattributed", "kind": "misattributed", "confidence": "high", "summary": "No evidence Einstein said or wrote this. Earliest known print appearance: 1981, in Narcotics Anonymous literature." },
  "originalSource": { "title": "Narcotics Anonymous, Basic Text (1981)", "url": "https://archive.org/details/na-basic-text-1981", "publisher": "Narcotics Anonymous", "date": "1981", "how": "Earliest print appearance found, phrased as \\"Insanity is repeating the same mistakes and expecting different results.\\"" },
  "claims": [
    { "text": "Einstein said this", "status": "disputed", "note": "Not found in Einstein's published writings; the attribution only appears from the 1980s onward.", "sourceUrls": ["https://quoteinvestigator.com/2017/03/23/same/", "https://en.wikiquote.org/wiki/Albert_Einstein"] },
    { "text": "It is \\"the definition of insanity\\"", "status": "misleading", "note": "A proverb, not a clinical or dictionary definition.", "sourceUrls": ["https://en.wikiquote.org/wiki/Albert_Einstein"] }
  ],
  "sources": [
    { "title": "Insanity Is Doing the Same Thing Over and Over Again and Expecting Different Results", "url": "https://quoteinvestigator.com/2017/03/23/same/", "date": "2017" },
    { "title": "Albert Einstein — Misattributed", "url": "https://en.wikiquote.org/wiki/Albert_Einstein", "date": null },
    { "title": "Narcotics Anonymous Basic Text, 1981 (scan)", "url": "https://archive.org/details/na-basic-text-1981", "date": "1981" }
  ],
  "title": "Einstein insanity quote",
  "topic": "history",
  "timeline": [
    { "date": "1981", "event": "The line appears in Narcotics Anonymous literature, without Einstein's name.", "sourceUrl": "https://archive.org/details/na-basic-text-1981" },
    { "date": "1983", "event": "Rita Mae Brown uses it in the novel Sudden Death.", "sourceUrl": "https://quoteinvestigator.com/2017/03/23/same/" },
    { "date": "1990s onward", "event": "It starts to circulate with Einstein's name attached.", "sourceUrl": "https://en.wikiquote.org/wiki/Albert_Einstein" }
  ],
  "notes": null
}
\`\`\``;

/** The image scenario gets an answer about a photo, not the quote: the store screenshot must show what an image check looks like. */
const IMAGE_ANSWER = `Older than claimed: this photo is real, but it is not from this week's storm. Its earliest appearance online is a 2019 wire-service gallery of flooding in Jakarta, and the metadata on the file carries no camera or edit history, which is normal for a reposted image.

\`\`\`json
{
  "verdict": { "label": "Older than claimed", "kind": "older-than-claimed", "confidence": "high", "summary": "A real photograph, first published in 2019 from Jakarta; the post presents it as this week's storm." },
  "originalSource": { "title": "Floods in Jakarta — photo gallery", "url": "https://www.reuters.com/pictures/jakarta-floods-2019", "publisher": "Reuters", "date": "2019-01-04", "how": "Earliest dated appearance; the same frame, uncropped, with the photographer's credit." },
  "claims": [
    { "text": "The photo shows this week's storm", "status": "disputed", "note": "The identical frame was published in January 2019.", "sourceUrls": ["https://www.reuters.com/pictures/jakarta-floods-2019"] },
    { "text": "The photo is genuine", "status": "supported", "note": "No signs of compositing; matches the 2019 original pixel for pixel.", "sourceUrls": ["https://www.reuters.com/pictures/jakarta-floods-2019", "https://www.snopes.com/fact-check/jakarta-flood-photo/"] }
  ],
  "sources": [
    { "title": "Floods in Jakarta — photo gallery", "url": "https://www.reuters.com/pictures/jakarta-floods-2019", "date": "2019" },
    { "title": "Is this a photo of this week's storm? No — it is from 2019", "url": "https://www.snopes.com/fact-check/jakarta-flood-photo/", "date": "2024" }
  ],
  "notes": null
}
\`\`\``;

/** The account scenario: a made-up account and made-up posts, as the content script would read them from the site. */
const ACCOUNT_URL = 'https://x.com/ridgeline_report';
const status = (id: number) => `${ACCOUNT_URL}/status/19992844${id}`;
const ACCOUNT_POSTS = [
  {
    text: '“The definition of insanity is doing the same thing over and over again and expecting different results.” Einstein. Remember that before your next New Year’s resolution.',
    postedAt: '2026-12-12T17:41:00.000Z',
    permalink: status(12),
    author: 'Ridgeline Report @ridgeline_report',
    stats: '212 replies, 96 reposts, 1,480 likes, 84,000 views',
  },
  {
    text: 'A large review of brain-training studies found that people got better at the games they practised, and little sign that their everyday memory improved.',
    postedAt: '2026-12-10T15:02:00.000Z',
    permalink: status(10),
    author: 'Ridgeline Report @ridgeline_report',
    stats: '58 replies, 140 reposts, 902 likes, 41,000 views',
  },
  {
    text: 'Agreed.',
    postedAt: '2026-12-08T09:30:00.000Z',
    permalink: status(8),
    author: 'Ridgeline Report @ridgeline_report',
    context: 'Replying to @oakdale_library',
  },
  {
    text: 'Memory café every Thursday at 10 in the main branch: puzzles, music and coffee. Everyone welcome.',
    postedAt: '2026-12-07T20:15:00.000Z',
    permalink: 'https://x.com/oakdale_library/status/1999284407',
    author: 'Oakdale Library @oakdale_library',
    context: 'Ridgeline Report reposted',
  },
  {
    text: 'Sleep does more for memory than any app. People who slept after learning a list remembered more of it the next day than people who stayed awake.',
    postedAt: '2026-11-30T18:20:00.000Z',
    permalink: status(30),
    author: 'Ridgeline Report @ridgeline_report',
    stats: '301 replies, 410 reposts, 2,100 likes, 120,000 views',
  },
  { text: 'Big day tomorrow.', postedAt: '2026-11-02T22:10:00.000Z', permalink: status(2), author: 'Ridgeline Report @ridgeline_report' },
  {
    text: 'We asked five memory researchers whether brain-training apps help everyday memory. Three said no, one said only for older adults and one said it is too early to tell. Their full answers are in the thread below.',
    postedAt: '2026-10-14T16:00:00.000Z',
    permalink: status(14),
    author: 'Ridgeline Report @ridgeline_report',
    stats: '44 replies, 73 reposts, 388 likes, 22,000 views',
  },
  {
    text: 'Ten minutes of brain-training games a day could keep your memory sharp. Worth a try.',
    postedAt: '2026-06-02T14:45:00.000Z',
    permalink: status(6),
    author: 'Ridgeline Report @ridgeline_report',
    stats: '19 replies, 31 reposts, 204 likes, 9,800 views',
  },
];

const ACCOUNT_TOPIC_ANSWER = `@ridgeline_report has posted about memory four times since June, and its view of brain-training games has cooled: in June it said ten minutes a day could keep memory sharp, in October it reported that most of the researchers it asked doubt the apps help, and in December it shared a review that found little effect on everyday memory. In November it pointed to sleep instead. All four posts were read on X itself.

\`\`\`json
{
  "title": "Ridgeline Report on memory",
  "topic": "science",
  "verdict": { "label": "4 posts found", "kind": "unverified", "confidence": "high", "summary": "The account moved from recommending brain-training games (June) to reporting that they do little for everyday memory (October on), and points to sleep instead (November)." },
  "originalSource": null,
  "claims": [],
  "posts": [
    { "text": "A large review of brain-training studies found that people got better at the games they practised…", "date": "2026-12-10", "url": "${status(10)}", "note": "Reports what a review of brain-training studies found, without naming the review." },
    { "text": "Sleep does more for memory than any app…", "date": "2026-11-30", "url": "${status(30)}", "note": "Recommends sleep over apps, with one finding about sleep after learning." },
    { "text": "We asked five memory researchers whether brain-training apps help everyday memory…", "date": "2026-10-14", "url": "${status(14)}", "note": "Reports the researchers' answers without taking a side." },
    { "text": "Ten minutes of brain-training games a day could keep your memory sharp…", "date": "2026-06-02", "url": "${status(6)}", "note": "Its earliest post on the subject, and the most favorable to brain training." }
  ],
  "sources": [
    { "title": "Ridgeline Report on X", "url": "${status(10)}", "date": "2026-12-10" },
    { "title": "Ridgeline Report on X", "url": "${status(30)}", "date": "2026-11-30" },
    { "title": "Ridgeline Report on X", "url": "${status(14)}", "date": "2026-10-14" },
    { "title": "Ridgeline Report on X", "url": "${status(6)}", "date": "2026-06-02" }
  ],
  "evidence": null,
  "timeline": [
    { "date": "2 June 2026", "event": "Says ten minutes of brain-training games a day could keep memory sharp.", "sourceUrl": "${status(6)}" },
    { "date": "14 October 2026", "event": "Reports that three of five memory researchers it asked say the apps do not help everyday memory.", "sourceUrl": "${status(14)}" },
    { "date": "30 November 2026", "event": "Says sleep does more for memory than any app.", "sourceUrl": "${status(30)}" },
    { "date": "10 December 2026", "event": "Shares a review that found gains on the practised games and little on everyday memory.", "sourceUrl": "${status(10)}" }
  ],
  "missingContext": null,
  "wouldChange": null,
  "notes": null
}
\`\`\``;

const ACCOUNT_RECENT_ANSWER = `Three of @ridgeline_report's recent posts say something a reader can use: its summary of a review of brain-training studies, its post on sleep and memory, and its survey of memory researchers. The rest of what the page showed was a reply, a repost and one-line posts.

\`\`\`json
{
  "title": "Ridgeline Report's recent posts",
  "topic": "science",
  "verdict": { "label": "3 posts picked", "kind": "unverified", "confidence": "high", "summary": "Recent posts are mostly about memory: brain-training apps and sleep." },
  "originalSource": null,
  "claims": [],
  "posts": [
    { "text": "A large review of brain-training studies found that people got better at the games they practised…", "date": "2026-12-10", "url": "${status(10)}", "note": "States what the review found, without naming it." },
    { "text": "Sleep does more for memory than any app…", "date": "2026-11-30", "url": "${status(30)}", "note": "Makes one specific, checkable claim about sleep and learning." },
    { "text": "We asked five memory researchers whether brain-training apps help everyday memory…", "date": "2026-10-14", "url": "${status(14)}", "note": "Original reporting: each researcher's answer." }
  ],
  "sources": [{ "title": "Ridgeline Report on X", "url": "${status(10)}", "date": "2026-12-10" }],
  "evidence": null,
  "timeline": [],
  "missingContext": null,
  "wouldChange": null,
  "notes": null
}
\`\`\``;

const FOLLOW_UP_ANSWER = `The earliest wording Quote Investigator found is from a 1981 Narcotics Anonymous draft, which has no named author. Rita Mae Brown used a near-identical line in her 1983 novel Sudden Death, which is why she is often credited.

Einstein's name only becomes attached in the 1990s, decades after his death, so no primary source links him to it.`;

const SELECTION = {
  text: 'As Einstein put it, "the definition of insanity is doing the same thing over and over again and expecting different results."',
  pageUrl: 'https://medium.com/@author/why-we-keep-repeating-ourselves',
  pageTitle: 'Why we keep repeating ourselves',
  surrounding:
    'Most teams don’t fail because they lack ideas. They fail because they repeat the same plan with slightly different slides. As Einstein put it, "the definition of insanity is doing the same thing over and over again and expecting different results." The line gets a laugh in every kickoff meeting, and then the meeting proceeds exactly as before.',
};

const PAGE_HTML = `<h1>Why we keep repeating ourselves</h1><p><em>[Author name] · 6 min read</em></p><p>Most teams don’t fail because they lack ideas. They fail because they repeat the same plan with slightly different slides. As Einstein put it, "the definition of insanity is doing the same thing over and over again and expecting different results." The line gets a laugh in every kickoff meeting, and then the meeting proceeds exactly as before.</p><p>Repetition isn’t the problem — unexamined repetition is. The fix is not a better quote but a short, honest review of what actually changed between attempts.</p>`;

export async function installFakes(scenario: string) {
  fakeBrowser.reset();
  const b = fakeBrowser as unknown as Record<string, any>;

  // Pieces the fake doesn't implement.
  const noListeners = { addListener: () => undefined, removeListener: () => undefined };
  b.permissions = { contains: async () => true, request: async () => true, onAdded: noListeners, onRemoved: noListeners };
  b.runtime.openOptionsPage = async () => alert('(options page)');
  b.runtime.id = 'preview';
  b.tabs.captureVisibleTab = async () => {
    throw new Error('no screenshot in preview');
  };
  const account = scenario === 'account';
  b.tabs.sendMessage = async (id: number, msg: { type: string }) => {
    if (msg.type === 'wys:get-selection') {
      if (account) return { text: '', pageUrl: ACCOUNT_URL, pageTitle: 'Ridgeline Report (@ridgeline_report) / X' };
      return scenario === 'nosel' ? { text: '', pageUrl: SELECTION.pageUrl, pageTitle: SELECTION.pageTitle } : SELECTION;
    }
    // Only the tab the panel opened to read the account's posts answers; `?posts=none` makes it a sign-in wall.
    if (msg.type === 'wys:collect-posts' && id === 2) {
      const none = new URLSearchParams(location.search).get('posts') === 'none';
      return { pageUrl: `${ACCOUNT_URL}?reading`, posts: none ? [] : ACCOUNT_POSTS, more: false };
    }
    return null;
  };
  const TAB = {
    id: 1,
    windowId: 1,
    index: 0,
    active: true,
    highlighted: true,
    pinned: false,
    incognito: false,
    url: account ? ACCOUNT_URL : SELECTION.pageUrl,
    title: account ? 'Ridgeline Report (@ridgeline_report) / X' : SELECTION.pageTitle,
  };
  b.tabs.query = async () => [TAB];
  b.scripting = {
    executeScript: async () => [{ result: { url: SELECTION.pageUrl, title: SELECTION.pageTitle, html: PAGE_HTML, textLength: 500, capturedAt: Date.now() } }],
  };
  b.tabs.get = async () => TAB;
  b.tabs.create = async ({ url }: { url: string }) => {
    // The account scenario reads canned posts from this tab; the real site is never opened.
    if (!account) window.open(url, '_blank', 'noopener');
    return { ...TAB, id: 2, url };
  };
  b.tabs.remove = async () => undefined;
  b.tabs.update = async () => TAB;

  const g = globalThis as unknown as { chrome: unknown; browser: unknown };
  g.chrome = fakeBrowser;
  g.browser = fakeBrowser;

  // Seed settings.
  const base = {
    version: 1,
    onboarded: scenario !== 'fresh',
    defaultProvider: scenario === 'local' ? 'openai-compat' : 'gemini',
    providers: {
      gemini: { apiKey: scenario === 'fresh' ? '' : 'AIzaPreviewKeyQ7x', model: 'gemini-3.8-flash', grounding: true, urlContext: true },
      openaiCompat: { baseUrl: 'http://localhost:11434/v1', apiKey: '', model: 'qwen3:8b', searchTool: 'searxng', searxngUrl: 'http://localhost:8888' },
      anthropic: { apiKey: '', model: 'claude-sonnet-5-5' },
    },
    privacy: { snapshots: true, chip: true, disabledSites: ['example.com'] },
    // Sample saved questions, so the Home picker, the popup and Settings show the list.
    ask: {
      default: 'factcheck',
      custom: '',
      saved: ['Who is behind this, and who pays for it?', 'What does the other side say?', 'Has this been reported before, and when?'],
    },
    lookups: { factChecks: true, factCheckKey: 'preview-key', archive: true, credibility: true },
  };
  // Through the real save path (the settings database plus the public mirror), after the fake
  // browser is installed: the settings module reads the global browser when it loads. A save
  // overwrites what an earlier preview load left in this origin's IndexedDB.
  const { DEFAULT_SETTINGS, mergeSettings, saveSettings } = await import('@/lib/storage/settings');
  await saveSettings(mergeSettings(DEFAULT_SETTINGS, base));

  // Image scenario: a generated PNG queued as a job, so the whole image path runs (fetch → provenance → model).
  if (scenario === 'image') {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 400;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 640, 400);
    grad.addColorStop(0, '#0F5FA8');
    grad.addColorStop(1, '#F5D77A');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 640, 400);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 42px system-ui';
    ctx.fillText('[photo in the post]', 120, 210);
    const srcUrl = canvas.toDataURL('image/png');
    await fakeBrowser.storage.session.set({
      pendingJob: {
        id: 'preview-image',
        createdAt: Date.now(),
        tabId: 1,
        input: { kind: 'image', srcUrl, pageUrl: 'https://x.com/someone/status/1', pageTitle: 'Post by @someone', alt: 'Photo attached to the post' },
      },
    });
  }

  // A canned, slowly streamed Gemini reply so the checking view is visible for a moment.
  const realFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('generativelanguage.googleapis.com') && url.includes('streamGenerateContent')) {
      // A follow-up question gets prose, as the real model is asked to give.
      const body = typeof init?.body === 'string' ? init.body : '';
      const followUp = body.includes('follow-up question');
      // A question about an account is told apart by its own system prompt.
      const aboutAccount = body.includes('asking one question about what that account has posted');
      const answer = followUp
        ? FOLLOW_UP_ANSWER
        : aboutAccount
          ? body.includes('Which of this account')
            ? ACCOUNT_RECENT_ANSWER
            : ACCOUNT_TOPIC_ANSWER
          : scenario === 'image'
            ? IMAGE_ANSWER
            : CANNED_ANSWER;
      return new Response(geminiStream(answer, scenario === 'image', aboutAccount), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }
    if (url.includes('generativelanguage.googleapis.com') && url.includes('/models')) {
      return new Response(JSON.stringify({ models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }] }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.includes('factchecktools.googleapis.com') && scenario !== 'image') {
      return new Response(
        JSON.stringify({
          claims: [
            {
              text: 'Albert Einstein said the definition of insanity is doing the same thing over and over and expecting different results.',
              claimant: 'Viral image',
              claimDate: '2017-03-20T00:00:00Z',
              claimReview: [
                {
                  publisher: { name: 'Quote Investigator', site: 'quoteinvestigator.com' },
                  url: 'https://quoteinvestigator.com/2017/03/23/same/',
                  title: 'Insanity Is Doing the Same Thing…',
                  reviewDate: '2017-03-23T00:00:00Z',
                  textualRating: 'Misattributed',
                },
              ],
            },
          ],
        }),
        { headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.includes('web.archive.org/cdx')) {
      return new Response(JSON.stringify([['timestamp'], ['20150407100000']]), { headers: { 'Content-Type': 'application/json' } });
    }
    if (url.includes('localhost:11434')) {
      return new Response(JSON.stringify({ error: { message: 'preview: no local server' } }), { status: 503 });
    }
    return realFetch(input, init);
  };
}

function geminiStream(answer: string, image = false, aboutAccount = false): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  const chunk = (o: unknown) => enc.encode(`data: ${JSON.stringify(o)}\n\n`);
  const words = answer.split(/(?<=\s)/);
  const queries = aboutAccount
    ? ['ridgeline_report x.com memory']
    : image
      ? ['jakarta flood photo 2019 reuters', 'storm photo reverse image earliest']
      : ['einstein insanity quote origin', 'definition of insanity earliest appearance'];
  // The search finds nothing more for the account: its posts were read on the site.
  const chunks = aboutAccount
    ? []
    : image
      ? [
          { web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/1', title: 'reuters.com' } },
          { web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/2', title: 'snopes.com' } },
        ]
      : [
          { web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/1', title: 'quoteinvestigator.com' } },
          { web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/2', title: 'en.wikiquote.org' } },
        ];
  return new ReadableStream({
    async start(controller) {
      const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
      await sleep(700);
      controller.enqueue(
        chunk({
          candidates: [
            {
              content: { parts: [] },
              groundingMetadata: { webSearchQueries: queries },
            },
          ],
        }),
      );
      await sleep(900);
      controller.enqueue(
        chunk({
          candidates: [
            {
              content: { parts: [] },
              groundingMetadata: {
                groundingChunks: chunks,
                searchEntryPoint: aboutAccount
                  ? undefined
                  : {
                      renderedContent:
                        '<div style="font-family:system-ui;display:flex;gap:6px;flex-wrap:wrap"><a style="border:1px solid #ddd;border-radius:999px;padding:5px 10px;font-size:12px;color:#222;text-decoration:none" href="https://www.google.com/search?q=einstein+insanity+quote+origin">einstein insanity quote origin</a><a style="border:1px solid #ddd;border-radius:999px;padding:5px 10px;font-size:12px;color:#222;text-decoration:none" href="https://www.google.com/search?q=narcotics+anonymous+1981+insanity">narcotics anonymous 1981 insanity</a></div>',
                    },
              },
            },
          ],
        }),
      );
      for (let i = 0; i < words.length; i += 3) {
        await sleep(40);
        controller.enqueue(chunk({ candidates: [{ content: { parts: [{ text: words.slice(i, i + 3).join('') }] } }] }));
      }
      controller.enqueue(
        chunk({ candidates: [{ content: { parts: [] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 1480, candidatesTokenCount: 420 } }),
      );
      controller.close();
    },
  });
}
