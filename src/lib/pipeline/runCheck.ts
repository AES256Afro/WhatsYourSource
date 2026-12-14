import type { CheckInput } from '../messaging/protocol';
import { toProviderError, type LlmProvider, type ProviderErrorCode, type RawSource, type Usage } from '../providers/types';
import type { ProviderId } from '../storage/settings';
import { buildSources, resolveClaims, resolveOriginal, resolvePosts, resolveTimeline } from './merge';
import { buildRepairRequest, buildRequest } from './prompts';
import { isAccountAskId, normalizeAsk } from './question';
import { normalizeUrl } from '../util/url';
import { extractJsonBlock, parseModelResult, type CheckResult, type LocalProvenance, type ModelResult, stripThinking, TOPICS } from './schema';

/** Every way a check can fail, so hints and fallback rules are checked exhaustively by the compiler. */
export type CheckErrorCode = ProviderErrorCode | 'empty' | 'image' | 'image-permission' | 'image-page-closed';

/** An error as the UI sees it: the event plus which provider (and, for local servers, which endpoint) it came from. */
export interface RunError {
  code: CheckErrorCode;
  message: string;
  details?: string;
  provider?: ProviderId;
  /** The base URL for OpenAI-style providers, so hints can say "is Ollama running?" for local ones. */
  endpoint?: string;
}

export type CheckEvent =
  | { type: 'status'; message: string; done?: boolean }
  | { type: 'delta'; text: string }
  | { type: 'searchQueries'; queries: string[] }
  | { type: 'sources'; sources: RawSource[] }
  | { type: 'searchSuggestions'; html: string }
  | { type: 'usage'; usage: Usage }
  | { type: 'result'; result: CheckResult }
  | { type: 'error'; code: CheckErrorCode; message: string; details?: string };

export interface RunOptions {
  image?: { base64: string; mime: string; provenance?: LocalProvenance; provenanceFacts?: string; provenanceMetadata?: string };
  /** Pre-run lookups to show the model (see `lookupsForPrompt`). */
  lookups?: string;
  /** Claims from the extraction pass (see `claimsForPrompt`). */
  claims?: string;
  /** The answer-language line (see `answerLanguageLine`). */
  language?: string;
}

export async function* runCheck(input: CheckInput, provider: LlmProvider, signal: AbortSignal, opts: RunOptions = {}): AsyncGenerator<CheckEvent> {
  const req = buildRequest(input, {
    imageBase64: opts.image?.base64,
    imageMime: opts.image?.mime,
    provenanceFacts: opts.image?.provenanceFacts,
    provenanceMetadata: opts.image?.provenanceMetadata,
    lookups: opts.lookups,
    claims: opts.claims,
    language: opts.language,
  });

  let text = '';
  const raw: RawSource[] = [];
  let queries: string[] = [];
  let suggestions: string | undefined;
  let usage: Usage | undefined;
  let truncated: string | undefined;

  try {
    for await (const ev of provider.generate(req, signal)) {
      switch (ev.type) {
        case 'delta':
          text += ev.text;
          yield ev;
          break;
        case 'sources':
          raw.push(...ev.sources);
          yield ev;
          break;
        case 'searchQueries':
          queries = ev.queries;
          yield ev;
          break;
        case 'searchSuggestions':
          suggestions = ev.html;
          yield ev;
          break;
        case 'usage':
          usage = ev.usage;
          yield ev;
          break;
        case 'status':
          yield ev;
          break;
        case 'truncated':
          truncated = ev.message;
          break;
        case 'done':
          break;
      }
    }
  } catch (e) {
    const err = toProviderError(e);
    yield { type: 'error', code: err.code, message: err.message, details: err.details };
    return;
  }

  if (signal.aborted) {
    yield { type: 'error', code: 'cancelled', message: 'Cancelled.' };
    return;
  }
  // Reasoning first: a local model that spent its whole budget inside <think> has said nothing.
  text = stripThinking(text);
  if (!text.trim()) {
    yield {
      type: 'error',
      code: 'empty',
      message: 'The provider returned nothing.',
      details: 'The reply had no text. A local model may have run out of context; try a shorter selection or a bigger context window.',
    };
    return;
  }

  const accountAsk = isAccountAskId(normalizeAsk(input.ask).id);
  const extracted = extractJsonBlock(text);
  const narrative = extracted.narrative;
  let parsed = parseModelResult(extracted.jsonText);

  if (!parsed.ok) {
    yield { type: 'status', message: 'Tidying up the answer…' };
    try {
      let repairText = '';
      for await (const ev of provider.generate(buildRepairRequest(text, accountAsk), signal)) {
        if (ev.type === 'delta') repairText += ev.text;
      }
      const again = extractJsonBlock(repairText);
      const p2 = parseModelResult(again.jsonText);
      // A JSON-only reply has no narrative; the verdict summary stands in for it below, never the raw JSON.
      if (p2.ok) parsed = p2;
    } catch {
      /* keep the degraded result */
    }
  }

  const model: ModelResult | null = parsed.ok ? parsed.value : null;
  const sources = buildSources(model, raw);
  if (accountAsk && input.kind === 'page') {
    // A post's address the extension read on the site is no model's invention: it counts as retrieved.
    const read = new Set((input.account?.posts ?? []).map((p) => (p.permalink ? normalizeUrl(p.permalink) : '')));
    for (const s of sources) if (read.has(normalizeUrl(s.url))) s.verified = true;
  }
  const result: CheckResult = {
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    input,
    provider: { id: provider.id, label: provider.label, model: provider.model },
    narrative: narrative || (model ? model.verdict.summary : text.trim()),
    verdict: model
      ? // A search of an account's posts finds or does not find; it never rates anything, whatever the model wrote.
        { ...model.verdict, ...(accountAsk ? { kind: 'unverified' as const } : {}) }
      : { label: 'See assessment', kind: 'unverified', confidence: 'low', summary: 'The answer could not be structured; read the assessment below.' },
    originalSource: resolveOriginal(model, sources),
    claims: resolveClaims(model, sources),
    sources,
    searchQueries: queries,
    searchSuggestionsHtml: suggestions,
    usage,
    notes: truncated ? [`The answer is incomplete: ${truncated}`, model?.notes].filter(Boolean).join(' ') : (model?.notes ?? undefined),
    title: model?.title?.replace(/\s+/g, ' ').trim().slice(0, 140) || undefined,
    topic: TOPICS.find((t) => t === model?.topic?.trim().toLowerCase()),
    timeline: resolveTimeline(model, sources),
    ...(accountAsk ? { posts: resolvePosts(model, sources, input.kind === 'page' ? (input.account?.posts ?? []) : []) } : {}),
    evidence:
      model?.evidence && (model.evidence.for.length || model.evidence.against.length)
        ? { for: model.evidence.for, against: model.evidence.against }
        : undefined,
    missingContext: model?.missingContext ?? undefined,
    wouldChange: model?.wouldChange ?? undefined,
    provenance: opts.image?.provenance,
    degraded: !model || !!truncated,
    ...(truncated ? { truncated: true } : {}),
    rawText: text,
  };
  yield { type: 'status', message: 'Done', done: true };
  yield { type: 'result', result };
}

/** Convenience for tests and non-streaming callers. */
export async function collectCheck(
  input: CheckInput,
  provider: LlmProvider,
  signal = new AbortController().signal,
  opts?: RunOptions,
): Promise<{ result?: CheckResult; error?: Extract<CheckEvent, { type: 'error' }>; events: CheckEvent[] }> {
  const events: CheckEvent[] = [];
  let result: CheckResult | undefined;
  let error: Extract<CheckEvent, { type: 'error' }> | undefined;
  for await (const ev of runCheck(input, provider, signal, opts)) {
    events.push(ev);
    if (ev.type === 'result') result = ev.result;
    if (ev.type === 'error') error = ev;
  }
  return { result, error, events };
}
