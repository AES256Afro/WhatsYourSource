import type { LocalProvenance } from '../pipeline/schema';

/** What the prompt's "reliable facts" line and the provenance card say when the format is not one we know. */
export const UNRECOGNISED_FORMAT = 'unrecognised format';

/**
 * Image types by fixed label. A Content-Type header or a data: URL is written by whoever serves the
 * image, so its text is never echoed: it is mapped to one of these, or to "unrecognised format".
 */
const KNOWN_MIMES: Record<string, string> = {
  'image/jpeg': 'image/jpeg',
  'image/jpg': 'image/jpeg',
  'image/pjpeg': 'image/jpeg',
  'image/png': 'image/png',
  'image/apng': 'image/png',
  'image/webp': 'image/webp',
  'image/gif': 'image/gif',
  'image/bmp': 'image/bmp',
  'image/x-bmp': 'image/bmp',
  'image/x-ms-bmp': 'image/bmp',
  'image/avif': 'image/avif',
  'image/heic': 'image/heic',
  'image/heif': 'image/heic',
  'image/x-icon': 'image/x-icon',
  'image/vnd.microsoft.icon': 'image/x-icon',
  'image/svg+xml': 'image/svg+xml',
};

export function safeImageMime(mime: string | null | undefined): string {
  const key = (mime ?? '').split(';')[0]!.trim().toLowerCase();
  return KNOWN_MIMES[key] ?? UNRECOGNISED_FORMAT;
}

const FORMAT_NAME: Record<string, string> = {
  'image/jpeg': 'JPEG',
  'image/png': 'PNG',
  'image/webp': 'WebP',
  'image/gif': 'GIF',
  'image/bmp': 'BMP',
  'image/avif': 'AVIF',
  'image/heic': 'HEIC',
  'image/x-icon': 'ICO',
  'image/svg+xml': 'SVG',
};

/**
 * Facts read from the file itself, on the user's device. These are shown separately from the AI's
 * opinion and also handed to the model as trustworthy context.
 */
export async function readProvenance(bytes: Uint8Array, mime: string): Promise<LocalProvenance> {
  const out: LocalProvenance = { mime: safeImageMime(mime), bytes: bytes.length };
  out.c2pa = { present: detectC2PA(bytes, mime) };
  if (out.c2pa.present) out.c2pa.summary = 'Content Credentials data found (not yet verified)';

  const fields: Record<string, string> = {};
  try {
    // exifr is 74 KB; only image checks need it, so it loads on first use rather than with the panel.
    const { default: exifr } = await import('exifr');
    const parsed = (await exifr.parse(bytes, { tiff: true, exif: true, gps: true, xmp: true, iptc: true, icc: false, interop: false, ihdr: true })) as
      Record<string, unknown> | undefined;
    if (parsed) {
      pick(fields, parsed, 'Make', 'Camera make');
      pick(fields, parsed, 'Model', 'Camera model');
      pick(fields, parsed, 'Software', 'Software');
      pick(fields, parsed, 'CreatorTool', 'Creator tool');
      pick(fields, parsed, 'DateTimeOriginal', 'Taken');
      pick(fields, parsed, 'CreateDate', 'Created');
      pick(fields, parsed, 'ModifyDate', 'Modified');
      pick(fields, parsed, 'Artist', 'Artist');
      pick(fields, parsed, 'Creator', 'Creator');
      pick(fields, parsed, 'Copyright', 'Copyright');
      pick(fields, parsed, 'Credit', 'Credit');
      pick(fields, parsed, 'Source', 'Source');
      pick(fields, parsed, 'ImageDescription', 'Description');
      pick(fields, parsed, 'DigitalSourceType', 'Digital source type');
      pick(fields, parsed, 'digitalSourceType', 'Digital source type');
      // EXIF dates are wall-clock times; the offset tags (when present) say which zone.
      withOffset(fields, 'Taken', parsed.OffsetTimeOriginal);
      withOffset(fields, 'Created', parsed.OffsetTimeDigitized);
      withOffset(fields, 'Modified', parsed.OffsetTime);
      if (parsed.latitude != null && parsed.longitude != null) fields.GPS = `${Number(parsed.latitude).toFixed(4)}, ${Number(parsed.longitude).toFixed(4)}`;
    }
  } catch {
    // A format exifr cannot read (WebP, GIF, BMP, ICO): its metadata is unknown, not absent.
    out.metadataUnread = FORMAT_NAME[out.mime ?? ''] ?? 'this format';
  }
  const pngHints = new Set<string>();
  if (mime === 'image/png') {
    for (const [k, v] of pngTextChunks(bytes)) {
      if (/^(parameters|prompt|comment|software|description|title|author|copyright|source)$/i.test(k)) {
        fields[k] = v.slice(0, 300);
        // Hints from the whole chunk: a Stable Diffusion "parameters" block puts its Steps/Sampler line
        // after the prompt and negative prompt, usually past the 300 characters kept for display.
        for (const h of aiHints({ [k]: v.slice(0, 20_000) })) pngHints.add(h);
      }
    }
  }
  if (Object.keys(fields).length) out.exif = fields;
  out.aiHints = Array.from(new Set([...aiHints(fields), ...pngHints]));
  return out;
}

/** Facts the extension measured itself. Safe to present to the model as reliable. */
export function provenanceFacts(p: LocalProvenance): string {
  const bits: string[] = [];
  // The format through the fixed allowlist again: a stored or older provenance may carry server text.
  if (p.width && p.height) bits.push(`${p.width}x${p.height} ${p.mime ? safeImageMime(p.mime) : ''}`.trim());
  if (p.bytes) bits.push(`${Math.round(p.bytes / 1024)} KB`);
  bits.push(p.c2pa?.present ? 'a C2PA Content Credentials manifest is present (not verified)' : 'no C2PA Content Credentials');
  bits.push(
    p.exif && Object.keys(p.exif).length
      ? `${Object.keys(p.exif).length} metadata fields present`
      : p.metadataUnread
        ? `metadata not read (${p.metadataUnread}), so whether it has any is unknown`
        : 'no EXIF/XMP metadata (typical after social-media upload)',
  );
  if (p.aiHints?.length) bits.push('metadata names an AI generator: ' + p.aiHints.join('; '));
  return bits.join('. ');
}

/** The free text inside the file. Whoever made or edited the file wrote it, so it is a claim, not a fact. */
export function provenanceMetadata(p: LocalProvenance): string {
  if (!p.exif) return '';
  return Object.entries(p.exif)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');
}

/** One-line summary for the UI and history. */
export function provenanceSummary(p: LocalProvenance): string {
  const meta = provenanceMetadata(p);
  return provenanceFacts(p) + (meta ? `. Metadata: ${meta.replace(/\n/g, '; ')}` : '');
}

function pick(out: Record<string, string>, src: Record<string, unknown>, key: string, label: string) {
  const v = src[key];
  if (v == null || v === '') return;
  if (out[label]) return;
  if (v instanceof Date) {
    if (!Number.isNaN(v.getTime())) out[label] = formatExifDate(v);
  } else if (typeof v === 'object') {
    const s = JSON.stringify(v);
    if (s.length < 120) out[label] = s;
  } else if (typeof v === 'string') out[label] = v.trim().slice(0, 200);
  else if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'bigint') out[label] = String(v);
}

/**
 * exifr builds EXIF dates in the viewer's local zone from the file's wall-clock digits, so the local
 * getters give those digits back unchanged (`toISOString` would shift them by the viewer's offset).
 */
export function formatExifDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function withOffset(out: Record<string, string>, label: string, offset: unknown) {
  if (out[label] && typeof offset === 'string' && /^[+-]\d{2}:\d{2}$/.test(offset.trim()) && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(out[label]))
    out[label] += ` ${offset.trim()}`;
}

const AI_PATTERNS: [RegExp, string][] = [
  [/trainedAlgorithmicMedia/i, 'IPTC digital source type = trained algorithmic media'],
  // Whole names, judged by letters only: "Imagen3", "sdxl_turbo" and "ComfyUI_0.3" are the tool,
  // "fireflies" and "Klingler" are not.
  [/(?<![a-z])firefly(?![a-z])/i, 'Adobe Firefly'],
  [/(?<![a-z])dall[-· ]?e(?![a-z])/i, 'DALL·E'],
  [/(?<![a-z])midjourney(?![a-z])/i, 'Midjourney'],
  [/(?<![a-z])(stable[- ]?diffusion|sdxl|comfyui|automatic1111|invokeai|novelai)(?![a-z])/i, 'Stable Diffusion tooling'],
  [/(?<![a-z])(imagen|gemini|nano banana|synthid)(?![a-z])/i, 'Google image model'],
  [/(?<![a-z])flux\.?1|(?<![a-z])black forest(?![a-z])/i, 'FLUX'],
  [/(?<![a-z])(ideogram|leonardo\.ai|runway|pika|kling)(?![a-z])/i, 'AI image service'],
  [/(^|\n|: )(Steps|Sampler|CFG scale|Seed):/i, 'Stable Diffusion parameters block'],
];

const TOOL_FIELDS = /^(software|creator tool|digital source type|parameters|prompt|comment)$/i;

export function aiHints(fields: Record<string, string>): string[] {
  const hits = new Set<string>();
  for (const [k, v] of Object.entries(fields)) {
    // Only the fields a tool writes about itself. Captions, credits and names are free text: a photo
    // of fireflies or "Imagen de archivo" is not an AI generator.
    if (!TOOL_FIELDS.test(k)) continue;
    const hay = `${k}: ${v}`;
    for (const [re, label] of AI_PATTERNS) if (re.test(hay)) hits.add(label);
  }
  return Array.from(hits);
}

/**
 * Presence check for C2PA manifests (JUMBF). JPEG carries them in APP11 segments, PNG in a
 * `caBX` chunk, WebP in a `C2PA` chunk, HEIF/AVIF in a `jumb`/`uuid` box. Verification is a later step.
 */
export function detectC2PA(b: Uint8Array, mime: string): boolean {
  if (mime === 'image/png') {
    for (const c of pngChunks(b)) if (c.type === 'caBX') return true;
    return false;
  }
  if (mime === 'image/webp') {
    for (const c of riffChunks(b)) if (c === 'C2PA') return true;
    return false;
  }
  if (mime === 'image/jpeg') {
    let i = 2;
    while (i + 4 < b.length && b[i] === 0xff) {
      const marker = b[i + 1]!;
      if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
        i += 2;
        continue;
      }
      if (marker === 0xda || marker === 0xd9) break; // start of scan / end
      const len = (b[i + 2]! << 8) | b[i + 3]!;
      if (marker === 0xeb) {
        // APP11: "JP" + box; look for the jumb box type / c2pa label in the segment.
        const seg = b.subarray(i + 4, Math.min(b.length, i + 2 + len));
        if (indexOfAscii(seg, 'jumb') !== -1 || indexOfAscii(seg, 'c2pa') !== -1) return true;
      }
      i += 2 + len;
    }
    return false;
  }
  // ISO BMFF (HEIC/AVIF) and anything else: a cheap scan for the manifest box label.
  return indexOfAscii(b, 'c2pa.manifest') !== -1 || (indexOfAscii(b, 'jumb') !== -1 && indexOfAscii(b, 'c2pa') !== -1);
}

/**
 * More chunks than any real image carries. A file of empty chunks costs 12 bytes each, so without a
 * bound a 24 MB file is two million entries.
 */
const MAX_CHUNKS = 20_000;

/** The chunks one at a time, so nothing is held for chunks already passed. */
export function* pngChunks(b: Uint8Array): Generator<{ type: string; data: Uint8Array }> {
  if (b.length < 8) return;
  let i = 8;
  for (let n = 0; n < MAX_CHUNKS && i + 8 <= b.length; n++) {
    const len = ((b[i]! << 24) | (b[i + 1]! << 16) | (b[i + 2]! << 8) | b[i + 3]!) >>> 0;
    const type = String.fromCharCode(b[i + 4]!, b[i + 5]!, b[i + 6]!, b[i + 7]!);
    yield { type, data: b.subarray(i + 8, Math.min(b.length, i + 8 + len)) };
    if (type === 'IEND') return;
    i += 12 + len;
  }
}

/** tEXt / iTXt chunks (uncompressed) as [keyword, text]. This is where Stable Diffusion writes its "parameters". */
export function pngTextChunks(b: Uint8Array): [string, string][] {
  const out: [string, string][] = [];
  const dec = new TextDecoder('latin1');
  const utf8 = new TextDecoder('utf-8');
  for (const c of pngChunks(b)) {
    if (c.type === 'tEXt') {
      const nul = c.data.indexOf(0);
      if (nul > 0) out.push([dec.decode(c.data.subarray(0, nul)), dec.decode(c.data.subarray(nul + 1))]);
    } else if (c.type === 'iTXt') {
      const nul = c.data.indexOf(0);
      if (nul <= 0) continue;
      const keyword = dec.decode(c.data.subarray(0, nul));
      const compressed = c.data[nul + 1] === 1;
      if (compressed) continue;
      // skip compression method, language tag, translated keyword
      let p = nul + 3;
      p = c.data.indexOf(0, p) + 1;
      p = c.data.indexOf(0, p) + 1;
      if (p > 0 && p < c.data.length) out.push([keyword, utf8.decode(c.data.subarray(p))]);
    }
  }
  return out;
}

function* riffChunks(b: Uint8Array): Generator<string> {
  if (b.length < 12) return;
  let i = 12;
  for (let n = 0; n < MAX_CHUNKS && i + 8 <= b.length; n++) {
    const type = String.fromCharCode(b[i]!, b[i + 1]!, b[i + 2]!, b[i + 3]!);
    const len = (b[i + 4]! | (b[i + 5]! << 8) | (b[i + 6]! << 16) | (b[i + 7]! << 24)) >>> 0;
    yield type;
    i += 8 + len + (len & 1);
  }
}

function indexOfAscii(b: Uint8Array, s: string): number {
  const first = s.charCodeAt(0);
  outer: for (let i = 0; i <= b.length - s.length; i++) {
    if (b[i] !== first) continue;
    for (let j = 1; j < s.length; j++) if (b[i + j] !== s.charCodeAt(j)) continue outer;
    return i;
  }
  return -1;
}
