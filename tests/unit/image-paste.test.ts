import { describe, expect, it } from 'vitest';
import { fetchImageBytes } from '@/lib/image/bytes';
import { MAX_IMAGE_FILE_BYTES, pastedImage, readImageFile } from '@/ui/imageFile';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

describe('S1-F1: images pasted or chosen in the panel', () => {
  it('reads an image file into an image check with no page and no file name', async () => {
    const input = await readImageFile(new File([PNG], 'Screenshot of my bank.png', { type: 'image/png' }));
    expect(input).toMatchObject({ kind: 'image', pageUrl: '', pageTitle: '' });
    expect(input.kind === 'image' && input.srcUrl.startsWith('data:image/png;base64,')).toBe(true);
    expect(JSON.stringify(input)).not.toContain('bank');
  });

  it('refuses a file that is not an image, or one over the size cap', async () => {
    await expect(readImageFile(new File(['hi'], 'a.txt', { type: 'text/plain' }))).rejects.toThrow('not an image');
    const big = new File([PNG], 'big.png', { type: 'image/png' });
    Object.defineProperty(big, 'size', { value: MAX_IMAGE_FILE_BYTES + 1 });
    await expect(readImageFile(big)).rejects.toThrow('over 25 MB');
  });

  it('finds the first image in a paste and ignores text-only pastes', () => {
    const img = new File([PNG], 'p.png', { type: 'image/png' });
    expect(pastedImage({ files: [new File(['x'], 'a.txt', { type: 'text/plain' }), img] } as unknown as DataTransfer)).toBe(img);
    expect(pastedImage({ files: [] } as unknown as DataTransfer)).toBeNull();
    expect(pastedImage(null)).toBeNull();
  });

  it('reads data: images with the same checks as a download', async () => {
    const ok = await fetchImageBytes(`data:image/png;base64,${btoa(String.fromCharCode(...PNG))}`);
    expect(ok.mime).toBe('image/png');
    await expect(fetchImageBytes(`data:text/plain;base64,${btoa('hello')}`)).rejects.toThrow('Not an image');
  });
});
