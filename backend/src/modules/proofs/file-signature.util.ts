/**
 * Identify an image by its magic bytes. The browser-declared MIME type and the
 * file name are attacker-controlled and are ignored entirely.
 */
export type ImageKind = 'png' | 'jpeg' | 'webp';

export function sniffImage(buf: Buffer): ImageKind | null {
  if (buf.length < 12) return null;
  if (
    buf[0] === 0x89 &&
    buf.toString('ascii', 1, 4) === 'PNG' &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a
  )
    return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP')
    return 'webp';
  return null;
}

export const IMAGE_EXTENSION: Record<ImageKind, string> = { png: 'png', jpeg: 'jpg', webp: 'webp' };
export const IMAGE_MIME: Record<ImageKind, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};
