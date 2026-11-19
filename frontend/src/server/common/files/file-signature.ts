/**
 * Identify a file by its magic bytes. The browser-declared MIME type and the
 * file name are attacker-controlled: only the content decides what a file is.
 */
export const SNIFFABLE_MIME = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
] as const;
export type SniffableMime = (typeof SNIFFABLE_MIME)[number];

export function sniffMime(buf: Buffer): SniffableMime | null {
  if (buf.length < 12) return null;
  if (
    buf[0] === 0x89 &&
    buf.toString('ascii', 1, 4) === 'PNG' &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a
  )
    return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP')
    return 'image/webp';
  const gif = buf.toString('ascii', 0, 6);
  if (gif === 'GIF87a' || gif === 'GIF89a') return 'image/gif';
  if (buf.toString('ascii', 0, 5) === '%PDF-') return 'application/pdf';
  return null;
}
