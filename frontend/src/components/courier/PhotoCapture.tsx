'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Camera, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';

const MAX_SIDE = 1600;
const QUALITY = 0.78;

/** Downscale and re-encode to JPEG: a 12 MP phone photo becomes ~250 KB. */
async function compress(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/jpeg', QUALITY)
  );
}

/**
 * Hand-over photo. `capture="environment"` opens the rear camera on phones;
 * the photo is compressed on the device, previewed, and can be retaken before
 * anything is sent. Re-encoding also strips EXIF (including GPS tags).
 */
export function PhotoCapture({ onChange }: { onChange: (jpeg: Blob | null) => void }) {
  const t = useTranslations('app.proof');
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (!file.type.startsWith('image/')) {
      setError(t('notAnImage'));
      return;
    }
    setBusy(true);
    try {
      const blob = await compress(file);
      setPreview(URL.createObjectURL(blob));
      onChange(blob);
    } catch {
      setError(t('photoFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={e => void pick(e.target.files?.[0])}
      />
      {preview ? (
        <div className="space-y-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- local object URL preview */}
          <img
            src={preview}
            alt={t('photoPreview')}
            className="max-h-72 w-full rounded-lg border object-contain"
          />
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => {
              setPreview(null);
              onChange(null);
              inputRef.current!.value = '';
              inputRef.current?.click();
            }}
          >
            <RotateCcw /> {t('retake')}
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-14 w-full"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
        >
          <Camera /> {busy ? t('processing') : t('takePhoto')}
        </Button>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
