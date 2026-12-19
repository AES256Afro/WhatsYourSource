/**
 * The question a check asks, in the words put to the model, to the search engine and to Google AI
 * Mode. The user picks one of the presets below or writes their own; "fact-check" is the default.
 * Its own module, with no imports, so the popup and the background can use it cheaply.
 */
// Stored settings keep the id, so ids are never renamed; new presets go before 'custom'. Display order is ASK_GROUPS.
export const ASK_IDS = [
  'factcheck',
  'explain',
  'summarize',
  'timeline',
  'flaws',
  'sources',
  'tactics',
  'omitted',
  'who',
  'account-topic',
  'account-recent',
  'custom',
] as const;
export type AskId = (typeof ASK_IDS)[number];
/**
 * Questions about the account behind a page, not about a piece of content: a search of its own posts.
 * They are offered only in the side panel, on an account's page, and are never a default, a menu row
 * or an "Ask instead" choice.
 */
export const ACCOUNT_ASK_IDS = ['account-topic', 'account-recent'] as const;
export type AccountAskId = (typeof ACCOUNT_ASK_IDS)[number];
export type PresetAskId = Exclude<AskId, 'custom' | AccountAskId>;

/**
 * Which question to ask; `custom` carries the user's own words when `id` is `'custom'`, `topic` what
 * to look for when it is `'account-topic'`.
 */
export interface Ask {
  id: AskId;
  custom?: string;
  topic?: string;
}

export function isAccountAskId(id: AskId): id is AccountAskId {
  return id === 'account-topic' || id === 'account-recent';
}
/** A topic is a few words, not a question. */
export const MAX_TOPIC = 80;
/** A topic as it will be sent: one line, bounded, without quotation marks of its own. */
export function cleanTopic(s: string | undefined): string {
  return (s ?? '').replace(/["“”]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_TOPIC);
}

export const DEFAULT_ASK: Ask = { id: 'factcheck' };
/** A custom question is one sentence or two, not a prompt. */
export const MAX_CUSTOM_QUESTION = 300;
/** How many questions of their own the user can keep (each one is a row on every right-click target). */
export const MAX_SAVED_QUESTIONS = 8;

export type AskKind = 'text' | 'image' | 'page' | 'post';

interface Preset {
  /** Short name on buttons and menus. */
  label: string;
  /** One line shown under the picker: what the answer will cover. */
  hint: string;
  /** The question itself, per kind of content. */
  question: Record<AskKind, string>;
  /** What to do beyond the question, put after it in the request. */
  detail: Record<AskKind, string>;
}

const same = (s: string): Record<AskKind, string> => ({ text: s, image: s, page: s, post: s });

export const ASK_PRESETS: Record<PresetAskId, Preset> = {
  factcheck: {
    label: 'Fact-check',
    hint: 'Checks whether it is accurate, what it leaves out, and where it first came from',
    question: {
      text: 'Is this accurate, what context is it missing, and where can I find the original source?',
      image: 'Is this image real, edited or AI-made, is it shown in its true context, and where can I find its original source?',
      page: 'Is what this page says accurate, what context is it missing, and where can I find the original source?',
      post: 'Is this post accurate, what context is it missing, and where can I find the source of what it claims?',
    },
    detail: {
      text: 'Specifically: do the claims in the highlighted text hold up, who originally said or wrote it (author, publication, date), and is the attribution right?',
      image:
        'Describe what it shows, say whether it is being presented accurately here, and find its earliest or original appearance online (publisher, date, original caption). Note any signs of editing or AI generation, but do not overclaim.',
      page: 'Who publishes it, is it an original source or a repost, and do its main claims hold up?',
      post: 'Identify the specific claims it makes, say whether they hold up, whether the linked material says what the post says it does, and where the claims originally come from (is this the original source or a repost?).',
    },
  },
  explain: {
    label: 'Explain it',
    hint: 'Explains what they are talking about, with the background needed to follow it',
    question: {
      text: 'What are they talking about? Explain it in plain terms, with the background needed to follow it.',
      image: 'What does this image show and what is it about? Explain it in plain terms, with the background needed to follow it.',
      page: 'What is this page talking about? Explain it in plain terms, with the background needed to follow it.',
      post: 'What is this post talking about? Explain it in plain terms, with the background needed to follow it.',
    },
    detail: same(
      'Explain it for someone meeting the topic for the first time: the background, the people and organizations involved, and the primary sources to read. Say plainly if any part of it is inaccurate, but the explanation comes first.',
    ),
  },
  summarize: {
    label: 'Summarize',
    hint: 'Sums up the main points, who is saying it and what they want you to take away',
    question: {
      text: 'Summarize this text: the main points, who is saying it and what they want the reader to take away.',
      image: 'Summarize what this image shows: the main points, who published it and what they want the viewer to take away.',
      page: 'Summarize this article: the main points, who is saying it and what they want the reader to take away.',
      post: 'Summarize this post: the main points, who is saying it and what they want the reader to take away.',
    },
    detail: same(
      'Summarize it faithfully first, in a few short points, without adding to it or arguing with it. Then, as always, say how far it can be trusted and where it comes from.',
    ),
  },
  timeline: {
    label: 'Timeline',
    hint: 'Lists the key events in date order, up to today',
    question: {
      text: 'What is the timeline behind this: when did it start, how has it developed, and where does it stand now?',
      image: 'What is the timeline of this image: when was it made, when did it first appear, and how has it been used since?',
      page: 'What is the timeline behind what this page describes: when did it start, how has it developed, and where does it stand now?',
      post: 'What is the timeline behind this post: when did the story start, how has it developed, and where does it stand now?',
    },
    detail: same(
      'Put the key events in order in the "timeline" field, earliest first, each with a date as precise as the sources allow and the source it comes from. Say what is established, what is still disputed, and whether the content describes the current state of things or an earlier one.',
    ),
  },
  flaws: {
    label: 'Find the flaws',
    hint: 'Picks it apart: errors and weak reasoning, and what holds up',
    question: {
      text: 'What in this is wrong, misleading or badly argued, and what does it get right?',
      image: 'What about this image or the way it is presented is inaccurate or misleading, and what is genuine?',
      page: 'What on this page is wrong, misleading or badly argued, and what does it get right?',
      post: 'What in this post is wrong, misleading or badly argued, and what does it get right?',
    },
    detail: same(
      'Go through it part by part. List each inaccurate or misleading statement and each error of reasoning as its own claim, naming the error in plain words (for example: a cherry-picked number, a false comparison, a cause assumed from a coincidence), with the evidence. List what it gets right as well. Do not invent flaws: if it holds up, say so.',
    ),
  },
  sources: {
    label: 'Find more sources',
    hint: 'Finds other reporting, the original source, and what confirms or contradicts it',
    question: same('Find additional sources on this: other reporting, the original or primary source, and anything that confirms or contradicts it.'),
    detail: same(
      'List each source you found in the "sources" field and say in the answer what each one adds: whether it is the original, independent reporting, or a confirmation or contradiction. Then, as always, say how far the content can be trusted and where it comes from.',
    ),
  },
  tactics: {
    label: 'Spin and tactics',
    hint: 'Names inflammatory, dismissive or propaganda tactics, quoting the words, and who gains from them',
    question: {
      text: 'Is this trying to push my reaction rather than inform me? What tactics does it use, and who gains from them?',
      image: 'Is this image, or the way it is presented, trying to push my reaction rather than inform me? What tactics does it use, and who gains from them?',
      page: 'Is this page trying to push my reaction rather than inform me? What tactics does it use, and who gains from them?',
      post: 'Is this post trying to push my reaction rather than inform me? What tactics does it use, and who gains from them?',
    },
    detail: same(
      'List each tactic as its own claim: quote the exact words, name the tactic in plain words, and say what the evidence supports instead. Tactics to look for: inflammatory or loaded wording, appeals to fear or outrage, us-versus-them framing, false urgency, dismissing a point by ridicule, a label or an attack on the person instead of answering it, downplaying scale ("only a few"), straw-manning the other side, whataboutism and changing the subject. Say who publishes it and who gains if readers accept it. Strong wording about something that is true and serious is not a tactic: if the content is fair, say so and list no tactics.',
    ),
  },
  omitted: {
    label: "What's left out",
    hint: 'Lists the facts, figures and voices it leaves out that would change the picture',
    question: {
      text: 'What does this leave out that would change how a reader understands it?',
      image: 'What does this image leave out (cropping, the moment before or after, the setting) that would change how a viewer understands it?',
      page: 'What does this page leave out that would change how a reader understands it?',
      post: 'What does this post leave out that would change how a reader understands it?',
    },
    detail: same(
      'List each omission as its own claim, with the source that shows it: facts or figures that cut the other way, the fuller quote or the rest of the document, the time period or comparison that changes the meaning, and the people affected or involved who are not heard from. Say for each one whether leaving it out changes the conclusion or only the tone. Every piece of writing leaves things out: list only what matters to the conclusion, and say so if nothing important is missing.',
    ),
  },
  who: {
    label: "Who's behind it",
    hint: 'Who wrote or posted it, who owns or funds them, and their record with fact-checkers',
    question: {
      text: 'Who is behind this: who wrote it, who owns or funds them, and what is their track record?',
      image: 'Who is behind this image: who made it and first published it, who owns or funds them, and what is their track record?',
      page: 'Who is behind this page: who wrote it, who owns or funds the site, and what is its track record?',
      post: 'Who is behind this post: who is the account, who owns or funds them, and what is their track record?',
    },
    detail: same(
      'Name the author and the publisher or account, who owns or funds them, and any stated political, commercial or government affiliation (state media, campaigns, advocacy groups, sponsors). For the track record, cite published fact-checks, corrections or ratings of that outlet or account by name, with dates. Report only what sources document: do not judge a person or account from this one piece, and say plainly when little is known about them.',
    ),
  },
};

/** The picker's groups, in display order. Every preset is in exactly one. */
export const ASK_GROUPS: readonly { label: string; ids: readonly PresetAskId[] }[] = [
  { label: 'Is it true and fair?', ids: ['factcheck', 'flaws', 'tactics', 'omitted'] },
  { label: 'Where it comes from', ids: ['who', 'sources', 'timeline'] },
  { label: 'Understand it', ids: ['explain', 'summarize'] },
];

const ACCOUNT_ASKS: Record<AccountAskId, { label: string; hint: string; question: (topic: string) => string; detail: string }> = {
  'account-topic': {
    label: 'Posts about a topic',
    hint: 'Finds what this account has posted about a topic you type, and how its view has changed',
    // Single marks: the question is itself shown in quotation marks.
    question: (topic) => `What has this account posted about ‘${topic}’?`,
    detail:
      'List the account’s own posts about that topic in the "posts" field, newest first, including posts that are about it without using those exact words. Say in the summary what the account says about it, and in the "timeline" field how that has changed over time if it has. This is a search of the account’s posts, not a fact-check of them.',
  },
  'account-recent': {
    label: 'Recent posts worth reading',
    hint: 'Picks the account’s recent posts that say the most, leaving out replies, reposts and one-liners',
    question: () => 'Which of this account’s recent posts are worth reading?',
    detail:
      'Pick up to 6 of the account’s own recent posts that say the most: ones that make a specific claim, cite a source, or give detail a reader can use. Leave out replies, reposts, one-line reactions, jokes and promotions. Put them in the "posts" field, newest first, each with one sentence on why it is worth reading. Do not judge here whether what they say is true.',
  },
};

const CUSTOM_DETAIL =
  'Answer that question first and directly, from what you can find. Then, as always, say how far the content can be trusted and where it comes from.';

/** A custom question as it will be sent: one line, bounded, or '' when there is nothing usable. */
export function cleanCustomQuestion(s: string | undefined): string {
  return (s ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_CUSTOM_QUESTION);
}

/** The ask to use: the one given, unless it is a custom ask with no text (then the default). */
export function normalizeAsk(ask: Ask | undefined | null): Ask {
  if (!ask || !ASK_IDS.includes(ask.id)) return DEFAULT_ASK;
  if (ask.id === 'account-topic') {
    const topic = cleanTopic(ask.topic);
    // A topic search with no topic is the other account question.
    return topic ? { id: 'account-topic', topic } : { id: 'account-recent' };
  }
  if (ask.id !== 'custom') return { id: ask.id };
  const custom = cleanCustomQuestion(ask.custom);
  return custom ? { id: 'custom', custom } : DEFAULT_ASK;
}

/** The question in the user's words, for this kind of content. */
export function questionFor(ask: Ask | undefined | null, kind: AskKind): string {
  const a = normalizeAsk(ask);
  if (isAccountAskId(a.id)) return ACCOUNT_ASKS[a.id].question(a.topic ?? '');
  return a.id === 'custom' ? (a.custom ?? '') : ASK_PRESETS[a.id].question[kind];
}

/** What the model should do beyond answering the question. */
export function detailFor(ask: Ask | undefined | null, kind: AskKind): string {
  const a = normalizeAsk(ask);
  if (isAccountAskId(a.id)) return ACCOUNT_ASKS[a.id].detail;
  return a.id === 'custom' ? CUSTOM_DETAIL : ASK_PRESETS[a.id].detail[kind];
}

/** The line under the picker for an account question. */
export function accountAskHint(id: AccountAskId): string {
  return ACCOUNT_ASKS[id].hint;
}

/** The picker's button for writing a question. An action, so never used as the name of a question that was asked. */
export const CUSTOM_ASK_BUTTON = 'Ask your own';
/** What a question the user wrote is called once it exists (results, history, the chip, exports). */
export const CUSTOM_ASK_NAME = 'Your question';

/** The name of a question that was or will be asked ("Fact-check", "Timeline", "Your question"). */
export function askLabel(ask: Ask | undefined | null): string {
  const a = normalizeAsk(ask);
  if (isAccountAskId(a.id)) return ACCOUNT_ASKS[a.id].label;
  return a.id === 'custom' ? CUSTOM_ASK_NAME : ASK_PRESETS[a.id].label;
}

/** The label of an option in the picker, where the custom one is an invitation ("Ask your own"). */
export function askIdLabel(id: AskId): string {
  if (isAccountAskId(id)) return ACCOUNT_ASKS[id].label;
  return id === 'custom' ? CUSTOM_ASK_BUTTON : ASK_PRESETS[id].label;
}

/**
 * The saved questions as kept: each one cleaned, empty ones and repeats dropped, at most
 * `MAX_SAVED_QUESTIONS`. Anything that is not a list of strings counts as no questions.
 */
export function cleanSavedQuestions(saved: unknown): string[] {
  if (!Array.isArray(saved)) return [];
  const out: string[] = [];
  for (const raw of saved) {
    const q = typeof raw === 'string' ? cleanCustomQuestion(raw) : '';
    if (q && !out.includes(q)) out.push(q);
    if (out.length === MAX_SAVED_QUESTIONS) break;
  }
  return out;
}

/** The user's saved questions as asks, in their order. */
export function savedAsks(saved: readonly string[] | undefined): Ask[] {
  return cleanSavedQuestions(saved).map((custom): Ask => ({ id: 'custom', custom }));
}

/** The preset ids, in display order. */
export const PRESET_ASK_IDS: readonly PresetAskId[] = ASK_GROUPS.flatMap((g) => g.ids);

/**
 * Every question on offer: the presets, then the user's saved questions. A single string is read as
 * a list of one (the 1.2.x single custom question).
 */
export function availableAsks(saved: readonly string[] | string | undefined): Ask[] {
  const list = typeof saved === 'string' ? [saved] : (saved ?? []);
  return [...PRESET_ASK_IDS.map((id): Ask => ({ id })), ...savedAsks(list)];
}

/** The question settings as kept in storage (`Settings['ask']`), without the schema library. */
export interface AskSettings {
  /** Never an account question: those need an account's page, which a default cannot promise. */
  default: AskId;
  /** The custom question used as the default when `default` is `'custom'`; '' otherwise. */
  custom: string;
  /** The user's own questions, offered on the right-click menu, the Home picker and the popup. */
  saved: string[];
}

/**
 * The question settings made consistent: the saved list cleaned; a custom default that is not saved
 * is added to the list when there is room; a custom question that is not the default and not saved
 * is dropped; a custom default with no words falls back to the fact-check.
 */
export function normalizeAskSettings(ask: AskSettings): AskSettings {
  const saved = cleanSavedQuestions(ask.saved);
  let custom = cleanCustomQuestion(ask.custom);
  let def = isAccountAskId(ask.default) ? 'factcheck' : ask.default;
  if (def === 'custom') {
    if (!custom) def = 'factcheck';
    else if (!saved.includes(custom) && saved.length < MAX_SAVED_QUESTIONS) saved.push(custom);
  } else if (!saved.includes(custom)) custom = '';
  return { default: def, custom, saved };
}

/** Adds a question to the end of the saved list (unchanged when it is empty, already saved, or the list is full). */
export function addSavedQuestion(ask: AskSettings, text: string): AskSettings {
  const q = cleanCustomQuestion(text);
  if (!q || ask.saved.includes(q) || ask.saved.length >= MAX_SAVED_QUESTIONS) return ask;
  return { ...ask, saved: [...ask.saved, q] };
}

/**
 * Rewords the saved question at `index`. The default follows the edit. Empty words, a missing index
 * or the words of another saved question leave everything as it was.
 */
export function editSavedQuestion(ask: AskSettings, index: number, text: string): AskSettings {
  const q = cleanCustomQuestion(text);
  const old = ask.saved[index];
  if (old === undefined || !q || q === old || ask.saved.includes(q)) return ask;
  const saved = ask.saved.map((s, i) => (i === index ? q : s));
  return { ...ask, saved, custom: ask.custom === old ? q : ask.custom };
}

/** Removes the saved question at `index`. When it was the default, the default goes back to the fact-check. */
export function removeSavedQuestion(ask: AskSettings, index: number): AskSettings {
  const old = ask.saved[index];
  if (old === undefined) return ask;
  const saved = ask.saved.filter((_, i) => i !== index);
  if (ask.custom !== old) return { ...ask, saved };
  return { default: ask.default === 'custom' ? 'factcheck' : ask.default, custom: '', saved };
}

/** The default question for each kind, kept under their old names for the places that only ever fact-check. */
export const QUESTION = ASK_PRESETS.factcheck.question.text;
export const IMAGE_QUESTION = ASK_PRESETS.factcheck.question.image;
export const PAGE_QUESTION = ASK_PRESETS.factcheck.question.page;
export const POST_QUESTION = ASK_PRESETS.factcheck.question.post;
