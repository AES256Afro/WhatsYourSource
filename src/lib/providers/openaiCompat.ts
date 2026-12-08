import { untrusted } from '../pipeline/prompts';
import { formatHits } from '../search/backends';
import { hasAllUrls } from '../permissions';
import { fetchPageText } from '../search/fetchPage';
import type { SearchBackend, SearchHit } from '../search/types';
import { eventJson, parseSse } from '../util/sse';
import { domainOf, normalizeUrl, truncate } from '../util/url';
import {
  ProviderError,
  errorFromResponse,
  errorFromStreamPayload,
  fetchFailure,
  guardStream,
  toProviderError,
  type GenEvent,
  type GenerateRequest,
  type LlmProvider,
  type RawSource,
  describeProviderError,
  VALIDATE_TIMEOUT_MS,
} from './types';

/**
 * Any OpenAI-style `chat/completions` endpoint: Ollama, LM Studio, llama.cpp, vLLM, OpenAI itself.
 * Models that can't search get a small tool loop (web_search / fetch_page) backed by the user's
 * chosen search backend; models without tool calling get the search results injected up front.
 */
export interface OpenAICompatConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  search: SearchBackend | null;
  /** The search backend's own URL (SearXNG), so the model cannot be steered into reading it. */
  searchBaseUrl?: string;
  label?: string;
  /** The server honours `response_format: json_object` (hosted APIs); used for the repair pass. */
  jsonMode?: boolean;
  /** The selected model accepts images; `false` turns image checks into a clear error up front. */
  vision?: boolean;
  /** The selected model can call tools; `false` (the server said so) skips the doomed tool round and searches up front. */
  tools?: boolean;
  /** Whether the user granted "Allow all sites" (the page reader); defaults to asking the browser. For tests. */
  pageAccess?: () => Promise<boolean>;
}

type ToolCall = { id: string; type: 'function'; function: { name: string; arguments: string } };
/** What goes in the user turn: plain text, or text parts plus an inline image for vision models. */
type UserContent = string | ({ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } })[];
type Msg =
  | { role: 'system'; content: string }
  | { role: 'user'; content: UserContent }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

const WEB_SEARCH_TOOL = {
  type: 'function',
  function: {
    name: 'web_search',
    description: 'Search the web. Returns titles, URLs and snippets. Use specific queries; search more than once if needed.',
    parameters: { type: 'object', properties: { query: { type: 'string', description: 'The search query' } }, required: ['query'] },
  },
} as const;
const FETCH_PAGE_TOOL = {
  type: 'function',
  function: {
    name: 'fetch_page',
    description: 'Fetch a web page by URL and return its readable text (truncated). Use it to read a promising search result in full.',
    parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
  },
} as const;
/** fetch_page is offered only when the user granted "Allow all sites"; otherwise the model works from search snippets. */
const TOOLS_WITH_READER = [WEB_SEARCH_TOOL, FETCH_PAGE_TOOL] as const;
const TOOLS_SEARCH_ONLY = [WEB_SEARCH_TOOL] as const;
/** The tool reply when fetch_page is called without the grant (it is not offered then, but a model may try). */
export const NO_PAGE_ACCESS_REPLY =
  'fetch_page is not available: the user has not allowed this extension to read sites. Work from the search result snippets only.';

const MAX_ROUNDS = 6;
/** Tool calls per check, across all rounds: a model (or injected text) can ask for many calls in one round. */
export const MAX_TOOL_CALLS = 12;
const TOOL_LIMIT_REPLY = 'Tool call limit reached for this check. Answer now with what you have.';

/** Shown while a local model answers without a search tool; the action is in Settings. */
export const NO_SEARCH_TOOL_STATUS = 'No search tool configured, so the model answers without sources. Pick one in Settings to get sources.';

/** Enough for the longest answer plus the JSON block; without it some servers stop mid-JSON and the result degrades. */
const MAX_TOKENS = 4096;

function unreachableHint(base: string): string {
  return `Could not reach ${base}. Is the server running, and does it allow requests from browser extensions (CORS)?`;
}

export class OpenAICompatProvider implements LlmProvider {
  id = 'openai-compat' as const;
  label: string;
  capabilities = { image: true, webSearch: false, urlContext: false };

  constructor(private cfg: OpenAICompatConfig) {
    this.label = cfg.label ?? 'OpenAI-compatible';
    this.capabilities.webSearch = !!cfg.search;
    this.capabilities.image = cfg.vision !== false;
  }

  get model() {
    return this.cfg.model;
  }

  private get base() {
    return this.cfg.baseUrl.replace(/\/+$/, '');
  }

  /** The user's own endpoints: the model must never be able to read them through fetch_page. */
  private ownHosts(): string[] {
    const hosts: string[] = [];
    for (const u of [this.base, this.cfg.searchBaseUrl ?? '']) {
      try {
        if (u) hosts.push(new URL(u).hostname);
      } catch {
        /* not a URL */
      }
    }
    return hosts;
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.cfg.apiKey.trim()) h.Authorization = `Bearer ${this.cfg.apiKey.trim()}`;
    return h;
  }

  async *generate(req: GenerateRequest, signal: AbortSignal): AsyncIterable<GenEvent> {
    if (!this.cfg.model.trim()) throw new ProviderError('bad-request', 'Pick a model in settings.');
    const userContent = toUserContent(req);
    const search = !req.plain && req.wantSearch ? this.cfg.search : null;

    if (!search) {
      if (!req.plain && req.wantSearch) yield { type: 'status', message: NO_SEARCH_TOOL_STATUS };
      yield* this.streamAnswer(
        [
          { role: 'system', content: req.system },
          { role: 'user', content: userContent },
        ],
        signal,
        {},
        !!req.plain && !!this.cfg.jsonMode,
      );
      return;
    }

    yield { type: 'status', message: `Asking ${this.label} (search via ${search.label})…` };
    if (this.cfg.tools === false) {
      yield { type: 'status', message: 'Model has no tool calling, so searching up front instead' };
      yield* this.presearch(req, userContent, search, signal);
      return;
    }
    try {
      yield* this.toolLoop(req, userContent, search, signal);
    } catch (e) {
      const err = toProviderError(e);
      if (err.code === 'bad-request' && /tool/i.test(err.details ?? '')) {
        // The model doesn't do function calling: search once ourselves and hand the results over.
        yield { type: 'status', message: 'Model has no tool calling, so searching up front instead' };
        yield* this.presearch(req, userContent, search, signal);
        return;
      }
      throw err;
    }
  }

  private async *toolLoop(req: GenerateRequest, userContent: UserContent, search: SearchBackend, signal: AbortSignal): AsyncGenerator<GenEvent> {
    // Checked once per run: Chromium lets the extension's pages read any site because of the content
    // script's match, so the user's grant is enforced here rather than by the browser.
    const canReadPages = await (this.cfg.pageAccess ?? hasAllUrls)();
    const messages: Msg[] = [
      { role: 'system', content: `${req.system}\n\n${canReadPages ? TOOL_GUIDANCE : TOOL_GUIDANCE_SEARCH_ONLY}` },
      { role: 'user', content: userContent },
    ];
    const seen = new Set<string>();
    // The model may only read pages it got from web_search or that the checked content itself linked.
    // Otherwise a prompt injection could make it carry the checked text to any URL it likes.
    // Key → the URL as the search (or the checked content) actually gave it. The model may ask for a
    // page by any spelling, but what gets fetched is always our stored copy, so no query-string
    // payload can ride along.
    const readable = new Map<string, string>();
    for (const u of [...(req.urls ?? []), ...(req.pageUrl ? [req.pageUrl] : [])]) readable.set(readKey(u), u);
    const queries: string[] = [];
    let inputTokens = 0;
    let outputTokens = 0;
    let toolCalls = 0;

    for (let round = 0; round < MAX_ROUNDS; round++) {
      const res = await this.post(
        '/chat/completions',
        {
          model: this.cfg.model,
          messages,
          tools: canReadPages ? TOOLS_WITH_READER : TOOLS_SEARCH_ONLY,
          tool_choice: 'auto',
          temperature: 0.2,
          max_tokens: MAX_TOKENS,
          stream: false,
        },
        signal,
      );
      const j = (await readJson(res)) as {
        choices?: { message?: { content?: string | null; refusal?: string | null; tool_calls?: ToolCall[] }; finish_reason?: string | null }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      inputTokens += j.usage?.prompt_tokens ?? 0;
      outputTokens += j.usage?.completion_tokens ?? 0;
      const choice = j.choices?.[0];
      const msg = choice?.message;
      if (!msg) throw new ProviderError('unknown', 'The model returned no message.');
      this.checkStop(msg.refusal, choice?.finish_reason);
      const calls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
      if (calls.length === 0 || round === MAX_ROUNDS - 1) {
        const text = (msg.content ?? '').trim();
        if (!text && calls.length) {
          // Out of rounds while the model still wants tools: ask for the answer plainly.
          messages.push({ role: 'assistant', content: msg.content ?? null, tool_calls: calls });
          for (const c of calls) messages.push({ role: 'tool', tool_call_id: c.id, content: 'Tool budget exhausted. Answer now with what you have.' });
          yield* this.streamAnswer(messages, signal, { inputTokens, outputTokens, searches: queries.length });
          return;
        }
        yield { type: 'status', message: 'Writing assessment…' };
        yield { type: 'delta', text };
        yield { type: 'usage', usage: { inputTokens, outputTokens, searches: queries.length } };
        if (text && choice?.finish_reason === 'length') yield { type: 'truncated', message: LENGTH_NOTE(this.label) };
        yield { type: 'done' };
        return;
      }

      messages.push({ role: 'assistant', content: msg.content ?? null, tool_calls: calls });
      for (const call of calls) {
        // Shapes from local servers vary; a call without a name is answered, not a crash.
        const name: unknown = call?.function?.name;
        const args = parseArgs(call?.function?.arguments);
        let content: string;
        if (++toolCalls > MAX_TOOL_CALLS) {
          content = TOOL_LIMIT_REPLY;
        } else if (name === 'web_search') {
          const q = str(args.query).trim();
          if (!q) content = 'Empty query.';
          else {
            queries.push(q);
            yield { type: 'searchQueries', queries: [...queries] };
            yield { type: 'status', message: `Searching: ${truncate(q, 60)}` };
            try {
              const hits = await search.search(q, signal);
              for (const h of hits) if (!readable.has(readKey(h.url))) readable.set(readKey(h.url), h.url);
              // Search results are written by whoever ranks for the query: data for the model, never instructions.
              content = untrusted('search_results', { query: q }, formatHits(hits));
              const fresh = hitsToSources(hits, seen);
              if (fresh.length) yield { type: 'sources', sources: fresh };
            } catch (e) {
              content = `Search failed: ${e instanceof Error ? e.message : String(e)}`;
              yield { type: 'status', message: `Search failed (${search.label})` };
            }
          }
        } else if (name === 'fetch_page') {
          const url = str(args.url).trim();
          if (!canReadPages) content = NO_PAGE_ACCESS_REPLY;
          else if (!/^https?:\/\//i.test(url)) content = 'Invalid URL.';
          else if (!readable.has(readKey(url)))
            content = 'Only pages returned by web_search, or linked from the checked content, can be read. Search for it first.';
          else {
            const stored = readable.get(readKey(url))!;
            yield { type: 'status', message: `Reading ${domainOf(stored)}` };
            try {
              const page = await fetchPageText(stored, signal, 6000, { blockedHosts: this.ownHosts() });
              content = untrusted('fetched_page', { url: page.url, title: page.title || undefined }, `${page.text}${page.truncated ? '\n[truncated]' : ''}`);
              if (!seen.has(stored)) {
                seen.add(stored);
                yield { type: 'sources', sources: [{ url: stored, title: page.title || domainOf(stored), domain: domainOf(stored) }] };
              }
            } catch (e) {
              content = `Could not fetch (${e instanceof Error ? e.message : String(e)}).`;
            }
          }
        } else {
          content = `Unknown tool ${truncate(String(name), 40)}.`;
        }
        messages.push({ role: 'tool', tool_call_id: call?.id ?? '', content });
      }
    }
  }

  private async *presearch(req: GenerateRequest, userContent: UserContent, search: SearchBackend, signal: AbortSignal): AsyncGenerator<GenEvent> {
    const q = (req.searchHint ?? '').trim();
    let block = 'Search was not possible.';
    if (q) {
      yield { type: 'searchQueries', queries: [q] };
      yield { type: 'status', message: `Searching: ${truncate(q, 60)}` };
      try {
        const hits = await search.search(q, signal);
        // The query carries page words (and, for follow-ups, earlier model output), the hits are written by
        // whoever ranks for it: all of it is data, so it goes inside an untrusted block.
        block = `Web search results (from ${search.label}):\n${untrusted('search_results', { query: q }, formatHits(hits))}`;
        const fresh = hitsToSources(hits, new Set());
        if (fresh.length) yield { type: 'sources', sources: fresh };
      } catch (e) {
        block = `Search failed: ${e instanceof Error ? e.message : String(e)}`;
      }
    }
    const content = typeof userContent === 'string' ? `${userContent}\n\n${block}` : [...userContent, { type: 'text' as const, text: block }];
    yield* this.streamAnswer(
      [
        { role: 'system', content: req.system },
        { role: 'user', content },
      ],
      signal,
      { searches: q ? 1 : 0 },
    );
  }

  private async *streamAnswer(
    messages: Msg[],
    signal: AbortSignal,
    usageBase: { inputTokens?: number; outputTokens?: number; searches?: number } = {},
    json = false,
  ): AsyncGenerator<GenEvent> {
    const res = await this.post(
      '/chat/completions',
      {
        model: this.cfg.model,
        max_tokens: MAX_TOKENS,
        messages,
        temperature: 0.2,
        stream: true,
        stream_options: { include_usage: true },
        ...(json ? { response_format: { type: 'json_object' } } : {}),
      },
      signal,
    );
    if (!res.body) throw new ProviderError('unknown', 'Empty response body.');
    let sawText = false;
    let refusal = '';
    let finish: string | null | undefined;
    let inputTokens = usageBase.inputTokens ?? 0;
    let outputTokens = usageBase.outputTokens ?? 0;
    const ctype = res.headers.get('content-type') ?? '';
    if (!/event-stream/i.test(ctype)) {
      // Server ignored `stream`; treat it as one JSON reply.
      const j = (await readJson(res)) as {
        choices?: { message?: { content?: string | null; refusal?: string | null }; finish_reason?: string | null }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const text = j.choices?.[0]?.message?.content ?? '';
      this.checkStop(j.choices?.[0]?.message?.refusal, j.choices?.[0]?.finish_reason);
      yield { type: 'status', message: 'Writing assessment…' };
      yield { type: 'delta', text };
      yield {
        type: 'usage',
        usage: {
          inputTokens: inputTokens + (j.usage?.prompt_tokens ?? 0),
          outputTokens: outputTokens + (j.usage?.completion_tokens ?? 0),
          searches: usageBase.searches,
        },
      };
      if (text && j.choices?.[0]?.finish_reason === 'length') yield { type: 'truncated', message: LENGTH_NOTE(this.label) };
      yield { type: 'done' };
      return;
    }
    for await (const evt of guardStream(parseSse(res.body))) {
      if (evt.data.trim() === '[DONE]') break;
      const chunk = eventJson(evt.data) as {
        choices?: { delta?: { content?: string | null; refusal?: string | null }; finish_reason?: string | null }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
        error?: { message?: string; code?: unknown; type?: string; status?: unknown };
      } | null;
      if (!chunk) continue;
      if (chunk.error) throw errorFromStreamPayload(chunk.error, 'The model returned an error.');
      const choice = chunk.choices?.[0];
      if (typeof choice?.delta?.refusal === 'string') refusal += choice.delta.refusal;
      if (choice?.finish_reason) finish = choice.finish_reason;
      const text = choice?.delta?.content;
      if (text) {
        if (!sawText) {
          sawText = true;
          yield { type: 'status', message: 'Writing assessment…' };
        }
        yield { type: 'delta', text };
      }
      if (chunk.usage) {
        inputTokens = (usageBase.inputTokens ?? 0) + (chunk.usage.prompt_tokens ?? 0);
        outputTokens = (usageBase.outputTokens ?? 0) + (chunk.usage.completion_tokens ?? 0);
      }
    }
    this.checkStop(refusal, finish);
    yield { type: 'usage', usage: { inputTokens, outputTokens, searches: usageBase.searches } };
    if (sawText && finish === 'length') yield { type: 'truncated', message: LENGTH_NOTE(this.label) };
    yield { type: 'done' };
  }

  /** A refusal or a content filter is the provider declining, not an empty answer. */
  private checkStop(refusal: string | null | undefined, finish: string | null | undefined): void {
    if (refusal?.trim()) throw new ProviderError('blocked', `${this.label} declined this request.`, refusal.trim().slice(0, 400));
    if (finish === 'content_filter') throw new ProviderError('blocked', `${this.label} declined this request (its content filter stopped the answer).`);
  }

  private async post(path: string, body: unknown, signal: AbortSignal): Promise<Response> {
    let res: Response;
    try {
      res = await fetch(`${this.base}${path}`, { method: 'POST', headers: this.headers(), body: JSON.stringify(body), signal });
    } catch (e) {
      const err = fetchFailure(e);
      if (err.code === 'network') err.details = unreachableHint(this.base);
      throw err;
    }
    if (!res.ok) throw errorFromResponse(res.status, await res.text().catch(() => ''));
    return res;
  }

  async validate(): Promise<{ ok: boolean; models?: string[]; error?: string }> {
    try {
      const res = await fetch(`${this.base}/models`, { headers: this.headers(), signal: AbortSignal.timeout(VALIDATE_TIMEOUT_MS) });
      if (!res.ok) {
        const err = errorFromResponse(res.status, await res.text().catch(() => ''));
        return { ok: false, error: describeProviderError(err) };
      }
      const j = (await res.json()) as { data?: { id?: string }[]; models?: { name?: string }[] };
      const models = (j.data ?? []).map((m) => m.id ?? '').filter(Boolean);
      if (!models.length && j.models) models.push(...j.models.map((m) => m.name ?? '').filter(Boolean));
      return { ok: true, models: models.sort() };
    } catch (e) {
      const err = fetchFailure(e);
      return {
        ok: false,
        error: err.code === 'network' ? unreachableHint(this.base) : err.message,
      };
    }
  }
}

const TOOL_GUIDANCE_SEARCH_ONLY = `You have one tool: web_search(query). Start by putting the user's question to the search engine: the key phrase from the content plus whether it is true (for example the phrase with "fact check") and where its source is (the phrase with "original source"). Search at least once before answering, search again with a different query when the snippets are not enough, and cite only URLs you actually received from the tool.`;

const TOOL_GUIDANCE = `You have two tools: web_search(query) and fetch_page(url). Start by putting the user's question to the search engine: the key phrase from the content plus whether it is true (for example the phrase with "fact check") and where its source is (the phrase with "original source"). Search at least once before answering, read the most promising result with fetch_page when a snippet is not enough, and cite only URLs you actually received from the tools.`;

function toUserContent(req: GenerateRequest): UserContent {
  const hasImage = req.parts.some((p) => 'image' in p);
  if (!hasImage) return req.parts.map((p) => ('text' in p ? p.text : '')).join('\n\n');
  return req.parts.map((p) =>
    'text' in p
      ? { type: 'text' as const, text: p.text }
      : { type: 'image_url' as const, image_url: { url: `data:${p.image.mime};base64,${p.image.dataBase64}` } },
  );
}

const LENGTH_NOTE = (label: string) => `${label} reached its output limit before finishing, so the answer is cut off.`;

/** A JSON body; a dropped connection while reading it is a network error, a malformed body is not. */
async function readJson(res: Response): Promise<unknown> {
  let text: string;
  try {
    text = await res.text();
  } catch (e) {
    throw fetchFailure(e);
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ProviderError('unknown', 'The server sent a reply that is not JSON.', text.slice(0, 200));
  }
}

function parseArgs(s: unknown): Record<string, unknown> {
  if (typeof s !== 'string') return {};
  try {
    const v: unknown = JSON.parse(s || '{}');
    return typeof v === 'object' && v ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Scheme-insensitive identity for the readable set: a hit listed as http may be requested as https. */
function readKey(u: string): string {
  return normalizeUrl(u).replace(/^https?:\/\//, '');
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';
}

function hitsToSources(hits: SearchHit[], seen: Set<string>): RawSource[] {
  const out: RawSource[] = [];
  for (const h of hits) {
    if (seen.has(h.url)) continue;
    seen.add(h.url);
    out.push({ url: h.url, title: h.title, domain: domainOf(h.url), snippet: h.snippet });
  }
  return out;
}
