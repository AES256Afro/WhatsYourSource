import type { CheckInput } from '@/lib/messaging/protocol';

/** The largest image file read from the clipboard or a file picker (the same cap as a download). */
export const MAX_IMAGE_FILE_BYTES = 25 * 1024 * 1024;

/**
 * An image the user pasted or chose, as an image check. It is read on this device into a `data:`
 * address; the history row keeps no copy of a large one (see `forHistory` in history/db.ts). The file
 * name is not sent: it can name the person or their folders.
 */
export function readImageFile(file: File): Promise<CheckInput> {
  if (!file.type.startsWith('image/')) return Promise.reject(new Error('That file is not an image.'));
  if (file.size > MAX_IMAGE_FILE_BYTES) return Promise.reject(new Error(`That image is over ${MAX_IMAGE_FILE_BYTES / 1048576} MB.`));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve({ kind: 'image', srcUrl: reader.result, pageUrl: '', pageTitle: '' })
        : reject(new Error('The image could not be read.'));
    reader.onerror = () => reject(new Error('The image could not be read.'));
    reader.readAsDataURL(file);
  });
}

/** The first image in a paste, if any. */
export function pastedImage(data: DataTransfer | null): File | null {
  for (const f of Array.from(data?.files ?? [])) if (f.type.startsWith('image/')) return f;
  return null;
}
