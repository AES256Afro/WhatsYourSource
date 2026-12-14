// The extension's icon as SVG: a magnifier over a pair of quotation marks, ink on an amber tile, the
// handle running off the corner. Used by make-icons.mjs (the PNGs) and screenshots.mjs (the promo tiles).
// The same mark in one colour, for the panel and the highlight chip, is src/lib/mark.ts.
export const ICON_INK = '#16181B';
export const ICON_AMBER = '#E3A008';

const n = (v) => +v.toFixed(2);

/** A solid opening quotation mark on the 128 grid: a ball with a tapered tail rising to the right. */
function quoteMark(cx, cy, r) {
  const p = (x, y) => `${n(cx + x * r)} ${n(cy + y * r)}`;
  return (
    `<circle cx="${n(cx)}" cy="${n(cy)}" r="${r}"/>` +
    `<path d="M${p(-1, 0)}C${p(-1, -1.5)} ${p(-0.35, -2.55)} ${p(0.95, -2.85)}L${p(1.05, -2.15)}C${p(0.3, -1.95)} ${p(-0.05, -1.4)} ${p(-0.05, -0.7)}Z"/>`
  );
}

/**
 * Three drawings, by size. A ring that is right at 128 px is under two pixels wide at 16, so the
 * small sizes get a heavier ring and handle and a slightly tighter pair of marks.
 */
function drawing(size) {
  if (size <= 16) return { c: 56, r: 38, w: 16, reach: 44, hw: 24, gap: 4 };
  if (size <= 32) return { c: 57, r: 38.5, w: 14, reach: 42, hw: 21, gap: 4.5 };
  return { c: 58, r: 39, w: 12, reach: 40, hw: 19, gap: 5 };
}

export function iconSvg(size) {
  const { c, r, w, reach, hw, gap } = drawing(size);
  const s = Math.SQRT1_2;
  const from = n(c + (r + w / 2 - 1) * s);
  const to = n(c + (r + reach) * s);
  const mark = 10.5;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 128 128">
  <clipPath id="tile"><rect width="128" height="128" rx="28"/></clipPath>
  <g clip-path="url(#tile)">
    <rect width="128" height="128" fill="${ICON_AMBER}"/>
    <path d="M${from} ${from}L${to} ${to}" stroke="${ICON_INK}" stroke-width="${hw}" stroke-linecap="round"/>
    <circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${ICON_INK}" stroke-width="${w}"/>
    <g fill="${ICON_INK}">${quoteMark(c - mark - gap / 2, c + 7, mark)}${quoteMark(c + mark + gap / 2, c + 7, mark)}</g>
  </g>
</svg>`;
}
