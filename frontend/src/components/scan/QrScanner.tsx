'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Camera, CameraOff, Keyboard } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type Detector = { detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]> };
declare global {
  interface Window {
    BarcodeDetector?: new (opts: { formats: string[] }) => Detector;
  }
}

/**
 * Camera scanner. Uses the native BarcodeDetector when the browser has it
 * (Chrome/Android) and falls back to jsQR on a canvas (iOS Safari, Firefox).
 * The camera is only requested when the user taps "Scan" — never on page load —
 * and always released when the component unmounts or scanning stops.
 * Manual entry is always available as a fallback.
 */
export function QrScanner({ onCode, busy }: { onCode: (code: string) => void; busy?: boolean }) {
  const t = useTranslations('app.scan');
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef<number | null>(null);
  const lastRef = useRef<{ code: string; at: number } | null>(null);
  const busyRef = useRef(busy);
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [manual, setManual] = useState('');

  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  const stop = useCallback(() => {
    if (frameRef.current) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    setActive(false);
  }, []);

  useEffect(() => stop, [stop]);

  const emit = useCallback(
    (code: string) => {
      // Ignore the same code re-read by consecutive frames for 3 s.
      const now = Date.now();
      if (lastRef.current && lastRef.current.code === code && now - lastRef.current.at < 3000)
        return;
      lastRef.current = { code, at: now };
      if (navigator.vibrate) navigator.vibrate(60);
      onCode(code);
    },
    [onCode]
  );

  const start = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(t('cameraUnsupported'));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current!;
      video.srcObject = stream;
      await video.play();
      setActive(true);

      const native = window.BarcodeDetector
        ? new window.BarcodeDetector({ formats: ['qr_code', 'code_128'] })
        : null;
      const jsQR = native ? null : (await import('jsqr')).default;
      const canvas = canvasRef.current!;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

      const tick = async () => {
        if (!streamRef.current) return;
        if (!busyRef.current && video.readyState === video.HAVE_ENOUGH_DATA) {
          try {
            if (native) {
              const found = await native.detect(video);
              if (found[0]?.rawValue) emit(found[0].rawValue);
            } else if (jsQR) {
              const w = (canvas.width = Math.min(640, video.videoWidth));
              const h = (canvas.height = Math.round((video.videoHeight / video.videoWidth) * w));
              ctx.drawImage(video, 0, 0, w, h);
              const result = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, {
                inversionAttempts: 'dontInvert',
              });
              if (result?.data) emit(result.data);
            }
          } catch {
            // A single bad frame is not an error worth surfacing.
          }
        }
        frameRef.current = requestAnimationFrame(tick);
      };
      frameRef.current = requestAnimationFrame(tick);
    } catch (err) {
      stop();
      const name = (err as DOMException)?.name;
      setError(
        name === 'NotAllowedError'
          ? t('cameraDenied')
          : name === 'NotFoundError'
            ? t('noCamera')
            : t('cameraFailed')
      );
    }
  };

  return (
    <div className="space-y-3">
      <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-black sm:aspect-video">
        <video
          ref={videoRef}
          className={active ? 'h-full w-full object-cover' : 'hidden'}
          playsInline
          muted
        />
        <canvas ref={canvasRef} className="hidden" />
        {active ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="h-3/5 w-3/5 rounded-2xl border-4 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-white">
            <Camera className="h-10 w-10 opacity-80" />
            <p className="text-sm opacity-90">{t('cameraIntro')}</p>
            <Button size="lg" onClick={start} className="bg-brand text-brand-foreground hover:bg-brand/90">
              {t('startCamera')}
            </Button>
          </div>
        )}
      </div>
      {active && (
        <Button variant="outline" className="w-full" onClick={stop}>
          <CameraOff /> {t('stopCamera')}
        </Button>
      )}
      {error && (
        <p role="alert" className="rounded-md bg-warning/10 p-3 text-sm text-warning">
          {error}
        </p>
      )}
      <form
        className="flex gap-2"
        onSubmit={e => {
          e.preventDefault();
          if (manual.trim()) {
            lastRef.current = null;
            onCode(manual.trim());
            setManual('');
          }
        }}
      >
        <label htmlFor="manual-code" className="sr-only">
          {t('manualLabel')}
        </label>
        <div className="relative flex-1">
          <Keyboard className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="manual-code"
            value={manual}
            onChange={e => setManual(e.target.value)}
            placeholder={t('manualPlaceholder')}
            className="font-code h-12 max-w-none pl-9 uppercase"
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <Button type="submit" className="h-12" disabled={busy || !manual.trim()}>
          {t('submitCode')}
        </Button>
      </form>
    </div>
  );
}
