import { CARD_PALETTES, cardContent, cardText, layoutCard, type CardLayout } from '@/lib/history/card';
import { safeFilename } from '@/lib/history/export';
import type { CheckResult } from '@/lib/pipeline/schema';

/** Device pixels per CSS pixel in the PNG: the 600-pixel layout becomes a 1200-pixel image, sharp on phones. */
const SCALE = 2;

/**
 * The result as a PNG, drawn on a canvas in this page: system fonts, no images, no network. Light
 * or dark as the panel is.
 */
export async function resultCardPng(result: CheckResult, dark = matchMedia('(prefers-color-scheme: dark)').matches): Promise<Blob> {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser could not draw the image.');
  const measure = (text: string, font: string) => {
    ctx.font = font;
    return ctx.measureText(text).width;
  };
  const layout = layoutCard(cardContent(result), measure, CARD_PALETTES[dark ? 'dark' : 'light']);
  // Resizing resets the context, so this comes after measuring and before drawing.
  canvas.width = Math.ceil(layout.width * SCALE);
  canvas.height = Math.ceil(layout.height * SCALE);
  drawCard(ctx, layout);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The image could not be made.'))), 'image/png');
  });
}

function drawCard(ctx: CanvasRenderingContext2D, layout: CardLayout): void {
  ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  ctx.fillStyle = layout.background;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 1;
  for (const op of layout.ops) {
    if (op.kind === 'box') {
      roundedRect(ctx, op.x, op.y, op.w, op.h, op.r);
      if (op.fill) {
        ctx.fillStyle = op.fill;
        ctx.fill();
      }
      if (op.stroke) {
        // Inset by half the line, so the border sits inside the box as a CSS border does.
        roundedRect(ctx, op.x + 0.5, op.y + 0.5, op.w - 1, op.h - 1, Math.max(0, op.r - 0.5));
        ctx.strokeStyle = op.stroke;
        ctx.stroke();
      }
    } else {
      ctx.font = op.font;
      ctx.fillStyle = op.color;
      ctx.textAlign = op.align ?? 'left';
      ctx.fillText(op.text, op.x, op.y);
    }
  }
}

/** A rounded rectangle path; `roundRect` itself is missing from Firefox before 112. */
function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** A file name from the verdict and what was checked, as the History HTML export names its files. */
export function resultCardFilename(result: CheckResult): string {
  const subject = cardContent(result).subject;
  return `${safeFilename(`${result.verdict.label} ${result.title || cardText(subject)}`)}.png`;
}

/** Can this page put a PNG on the clipboard? Chrome can; Firefox from version 127. */
export function canCopyImage(): boolean {
  if (typeof ClipboardItem !== 'function' || typeof navigator.clipboard?.write !== 'function') return false;
  return typeof ClipboardItem.supports === 'function' ? ClipboardItem.supports('image/png') : true;
}

export async function copyPng(png: Blob): Promise<void> {
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
}
