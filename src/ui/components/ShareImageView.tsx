import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { downloadBlob } from '@/lib/history/export';
import { replyText, SHARE_LAYOUTS, shareContent, shareLayoutsFor, type ShareLayoutId, type ShareOptions } from '@/lib/history/shareImage';
import type { CheckResult } from '@/lib/pipeline/schema';
import { canCopyImage, copyPng, shareImageFilename, shareImagePng } from '../resultCard';
import { ArrowLeft, Copy, Download, Image } from './Icons';
import { TextAction } from './common';

/** The longest text the box takes. A note or a verdict line is a few sentences; the picture's frame is fixed. */
export const SHARE_TEXT_MAX = 600;

type Include = { sources: boolean; date: boolean; brand: boolean };

/**
 * A result as a picture to share: pick a layout, adjust the words, then copy or save it. The picture
 * is drawn in this page from the result (lib/history/shareImage.ts); nothing leaves the browser.
 */
export function ShareImageView({ result, onBack, embedded }: { result: CheckResult; onBack: () => void; embedded?: boolean }) {
  const id = useId();
  const content = useMemo(() => shareContent(result), [result]);
  const layouts = useMemo(() => shareLayoutsFor(content), [content]);
  const [layout, setLayout] = useState<ShareLayoutId>('note');
  const [dark, setDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  const [include, setInclude] = useState<Include>({ sources: true, date: true, brand: true });
  // What was checked is on by default except in the note, which sits under the post it answers.
  const [subjectPick, setSubjectPick] = useState<boolean | null>(null);
  const subject = layout === 'sides' ? true : (subjectPick ?? layout !== 'note');
  // The note's words and the line beside the verdict are edited apart: they start out different.
  const [drafts, setDrafts] = useState<{ note?: string; summary?: string }>({});
  const textKey = layout === 'note' ? 'note' : 'summary';
  const original = layout === 'note' ? content.note : content.verdict.summary;
  const text = drafts[textKey] ?? original;

  const [preview, setPreview] = useState<{ url: string; truncated: boolean; width: number; height: number } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const png = useRef<Blob | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const options: ShareOptions = { layout, subject, ...include, text };
  const optionsKey = JSON.stringify([options, dark]);
  useEffect(() => {
    let live = true;
    // Typing redraws a moment after the last key, not on every one.
    const timer = setTimeout(() => {
      shareImagePng(result, options, dark).then(
        (made) => {
          if (!live) return;
          png.current = made.png;
          setFailed(null);
          setPreview((old) => {
            if (old) URL.revokeObjectURL(old.url);
            return { url: URL.createObjectURL(made.png), truncated: made.truncated, width: made.width, height: made.height };
          });
        },
        (e: unknown) => live && setFailed(e instanceof Error ? e.message : String(e)),
      );
    }, 150);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [result, optionsKey]); // eslint-disable-line react-hooks/exhaustive-deps -- `optionsKey` stands for the options and the colors
  useEffect(
    () => () => {
      setPreview((old) => {
        if (old) URL.revokeObjectURL(old.url);
        return null;
      });
    },
    [],
  );

  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  // Escape goes back to the result, before the panel's own handler takes it to Home.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const t = e.target as HTMLElement | null;
      if (t && (t.matches('input, textarea, select') || t.isContentEditable)) return;
      e.stopPropagation();
      onBack();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onBack]);

  const report = async (run: () => Promise<unknown>, done: string, problem: string) => {
    try {
      await run();
      setNote({ ok: true, text: done });
    } catch {
      setNote({ ok: false, text: problem });
    }
  };
  /** The picture as it is on screen now; drawn again only if the preview has not caught up. */
  const current = async () => png.current ?? (await shareImagePng(result, options, dark)).png;
  const copyImage = () =>
    report(async () => copyPng(await current()), 'Image copied. Paste it into your reply or post', 'Couldn’t copy the image. Use Save PNG instead');
  const save = () =>
    report(async () => downloadBlob(await current(), shareImageFilename(result, layout)), 'Image saved as a PNG download', 'Couldn’t save the image');
  const copyReply = () =>
    report(() => navigator.clipboard.writeText(replyText(result, text)), 'Reply text copied, with the source links', 'Couldn’t copy the text');
  const canCopy = canCopyImage();

  // The frame the last picture used; before the first one is drawn, the layout's shortest.
  const size = preview ?? { width: SHARE_LAYOUTS[layout].width, height: SHARE_LAYOUTS[layout].heights[0] ?? 0 };
  const sourceCount = layout === 'note' ? content.noteSources.length : content.sourceLine ? 1 : 0;
  const check = (label: string, checked: boolean, onChange: (v: boolean) => void, disabled = false) => (
    <label className={`flex items-center gap-2 text-[13px] ${disabled ? 'text-ink-2' : ''}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        style={{ accentColor: 'var(--color-accent)' }}
      />{' '}
      {label}
    </label>
  );

  return (
    <div className={embedded ? 'flex flex-col' : 'flex h-full flex-col'}>
      <div className={`flex grow flex-col gap-3.5 p-3.5 ${embedded ? '' : 'overflow-y-auto'}`}>
        <div className="flex items-center gap-1">
          <button type="button" className="wys-icon-btn" aria-label="Back to the result" onClick={onBack}>
            <ArrowLeft size={18} />
          </button>
          <h2 ref={heading} tabIndex={-1} className="m-0 text-[15px] font-semibold outline-none">
            Image to share
          </h2>
        </div>

        {failed ? (
          <p role="alert" className="m-0 rounded-lg border border-bad-line bg-bad-soft px-3 py-2 text-[12px] leading-4 text-bad-ink">
            Couldn’t draw the image: {failed}
          </p>
        ) : (
          // shrink-0: this box clips its picture, so a column short of room would squash it instead of scrolling.
          <div className="shrink-0 overflow-hidden rounded-lg border border-line bg-surface-2" style={{ aspectRatio: `${size.width} / ${size.height}` }}>
            {preview && (
              <img
                src={preview.url}
                alt={`Preview of the image. ${content.verdict.label}. ${text}`}
                className="block h-full w-full"
                width={size.width}
                height={size.height}
              />
            )}
          </div>
        )}
        {preview?.truncated && !failed && (
          <p className="m-0 -mt-2 text-[11px] leading-[15px] text-warn-ink">Some text was shortened to fit. Shorten the text below to show all of it.</p>
        )}

        <div className="flex gap-2">
          <div className="flex min-w-0 grow flex-col gap-1.5">
            <label htmlFor={`${id}-layout`} className="wys-label">
              Layout
            </label>
            <select id={`${id}-layout`} className="wys-input h-8 text-[13px]" value={layout} onChange={(e) => setLayout(e.target.value as ShareLayoutId)}>
              {layouts.map((l) => (
                <option key={l} value={l}>
                  {SHARE_LAYOUTS[l].label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex w-[104px] shrink-0 flex-col gap-1.5">
            <label htmlFor={`${id}-colors`} className="wys-label">
              Colors
            </label>
            <select
              id={`${id}-colors`}
              className="wys-input h-8 text-[13px]"
              value={dark ? 'dark' : 'light'}
              onChange={(e) => setDark(e.target.value === 'dark')}
            >
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-text`} className="wys-label">
            {layout === 'note' ? 'Note text' : 'Line beside the verdict'}
          </label>
          <textarea
            id={`${id}-text`}
            dir="auto"
            className="wys-input h-24 resize-y py-2 text-[12px] leading-[17px]"
            value={text}
            maxLength={SHARE_TEXT_MAX}
            onChange={(e) => setDrafts((d) => ({ ...d, [textKey]: e.target.value }))}
          />
          <span className="flex gap-2 text-[11px] leading-[15px] text-ink-2">
            <span className="grow">
              {text === original ? (
                'From the check. You can reword it; the sources stay as the check found them.'
              ) : (
                <>
                  Your wording. <TextAction onClick={() => setDrafts((d) => ({ ...d, [textKey]: undefined }))}>Use the check’s words</TextAction>
                </>
              )}
            </span>
            <span className="shrink-0 tabular-nums">
              {text.length}/{SHARE_TEXT_MAX}
            </span>
          </span>
        </div>

        <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
          <legend className="wys-label pb-1.5">Include</legend>
          {check(
            sourceCount ? (layout === 'note' ? `Sources (${sourceCount})` : 'Sources') : 'Sources (the check found none)',
            include.sources && sourceCount > 0,
            (v) => setInclude((i) => ({ ...i, sources: v })),
            !sourceCount,
          )}
          {check('Date checked', include.date, (v) => setInclude((i) => ({ ...i, date: v })))}
          {check('WhatsYourSource name', include.brand, (v) => setInclude((i) => ({ ...i, brand: v })))}
          {content.subject && check(result.input.kind === 'post' ? 'The post’s text' : 'What was checked', subject, setSubjectPick, layout === 'sides')}
        </fieldset>

        <p className="m-0 text-[11px] leading-[15px] text-ink-2">
          {layout === 'note'
            ? 'Paste the image into your reply. Links in an image can’t be clicked, so Reply text copies a short line with the source links. The note always says a reader shared it.'
            : `${size.width} × ${size.height} pixels. Links in an image can’t be clicked, so Reply text copies a short line with the source links.`}{' '}
          Drawn on this device; nothing is sent anywhere.
        </p>
        <span role="status" aria-live="polite" className="text-[12px] leading-4 empty:hidden">
          {note && <span className={note.ok ? 'font-medium' : 'font-semibold text-bad'}>{note.text}</span>}
        </span>
      </div>
      <div className={`flex shrink-0 gap-2 border-t border-line bg-paper px-3.5 py-2.5 ${embedded ? 'flex-wrap' : ''}`}>
        <button type="button" className="wys-btn wys-btn-narrow" onClick={() => void copyReply()} aria-label="Copy reply text" title="Copy reply text">
          <Copy size={15} /> <span className="wys-btn-label">Reply text</span>
        </button>
        <button
          type="button"
          className={`wys-btn wys-btn-narrow ${canCopy ? '' : 'wys-btn-primary grow'}`}
          onClick={() => void save()}
          disabled={!!failed}
          aria-label="Save PNG"
          title="Save as a PNG file"
        >
          <Download size={15} /> <span className="wys-btn-label">Save PNG</span>
        </button>
        {canCopy && (
          <button type="button" className="wys-btn wys-btn-primary grow" onClick={() => void copyImage()} disabled={!!failed}>
            <Image size={15} /> Copy image
          </button>
        )}
      </div>
    </div>
  );
}
