export interface SseEvent {
  event?: string;
  data: string;
}

/** Minimal Server-Sent Events parser over a fetch body. Yields one event per blank-line-separated block. */
export async function* parseSse(body: ReadableStream<Uint8Array>): AsyncGenerator<SseEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      // Normalise after appending, so a CRLF pair split across two chunks still becomes one newline.
      buffer = (buffer + decoder.decode(value, { stream: true })).replace(/\r\n/g, '\n');
      let idx: number;
      while ((idx = buffer.indexOf('\n\n')) !== -1) {
        const block = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        const evt = parseBlock(block);
        if (evt) yield evt;
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      const evt = parseBlock(buffer);
      if (evt) yield evt;
    }
  } finally {
    // Cancel, not just release: when the consumer stops early (an error mid-stream, a cancel), the
    // connection must close now rather than whenever the body is garbage-collected.
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export function parseBlock(block: string): SseEvent | null {
  let event: string | undefined;
  const data: string[] = [];
  for (const line of block.split('\n')) {
    if (line.startsWith(':')) continue;
    if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    else if (line.startsWith('event:')) event = line.slice(6).trim();
  }
  if (data.length === 0) return null;
  return { event, data: data.join('\n') };
}

/**
 * An event's JSON payload, or null when it is not JSON or not an object. Servers (above all
 * OpenAI-compatible ones) send keep-alive scalars and `null`; those are skipped, never read as a
 * chunk, where the first property access would end the check as a provider error.
 */
export function eventJson(data: string): object | null {
  try {
    const v: unknown = JSON.parse(data);
    return v !== null && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}
