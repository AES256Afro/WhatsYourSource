/**
 * The extension's mark in one colour, on a 24-unit grid: a magnifier over a pair of quotation marks.
 * The panel draws it in the accent colour, the highlight chip in its own light blue. The toolbar and
 * store icon is the same drawing on an amber tile (scripts/icon-svg.mjs); keep the two in step.
 * No imports: the content script on every page uses this.
 */
export const MARK = {
  /** The lens: a stroked ring. */
  ring: { cx: 10.4, cy: 10.4, r: 7 },
  /** The handle: a stroked line from the ring to the lower right. */
  handle: 'M15.77 15.77L20.58 20.58',
  /** The two quotation marks inside the lens: filled, not stroked. */
  quotes:
    'M6.18 11.66a1.88 1.88 0 1 0 3.77 0a1.88 1.88 0 1 0 -3.77 0ZM6.18 11.66C6.18 8.83 7.41 6.85 9.86 6.29L10.05 7.6C8.63 7.98 7.97 9.02 7.97 10.34Z' +
    'M10.85 11.66a1.88 1.88 0 1 0 3.77 0a1.88 1.88 0 1 0 -3.77 0ZM10.85 11.66C10.85 8.83 12.07 6.85 14.52 6.29L14.71 7.6C13.3 7.98 12.64 9.02 12.64 10.34Z',
} as const;
