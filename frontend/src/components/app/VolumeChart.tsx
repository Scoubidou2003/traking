'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { VolumeSeries } from '@/types/logistics';

/**
 * Daily created vs delivered bars, drawn as plain SVG (no chart dependency).
 * Days without activity are filled in so the time axis stays regular.
 */
export function VolumeChart({ data, days }: { data: VolumeSeries; days: number }) {
  const t = useTranslations('app.dashboard');
  const [now] = useState(() => Date.now());
  const byDay = new Map(data.series.map(p => [p.day, p]));
  const points: { day: string; created: number; delivered: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now - i * 86_400_000);
    const key = new Intl.DateTimeFormat('en-CA', { timeZone: data.timezone }).format(d);
    points.push(byDay.get(key) ?? { day: key, created: 0, delivered: 0 });
  }
  const max = Math.max(1, ...points.map(p => Math.max(p.created, p.delivered)));
  const W = 640;
  const H = 160;
  const slot = W / points.length;
  const bar = Math.max(1, slot / 2 - 1);
  const total = points.reduce((a, p) => a + p.created, 0);

  if (total === 0 && points.every(p => p.delivered === 0)) {
    return <p className="py-10 text-center text-sm text-muted-foreground">{t('noVolume')}</p>;
  }

  return (
    <figure>
      <svg
        viewBox={`0 0 ${W} ${H + 18}`}
        className="h-48 w-full"
        role="img"
        aria-label={t('volumeAria', { days })}
        preserveAspectRatio="none"
      >
        {[0.25, 0.5, 0.75, 1].map(f => (
          <line
            key={f}
            x1="0"
            x2={W}
            y1={H - H * f}
            y2={H - H * f}
            stroke="var(--border)"
            strokeWidth="1"
          />
        ))}
        {points.map((p, i) => {
          const x = i * slot + 1;
          const hc = (p.created / max) * H;
          const hd = (p.delivered / max) * H;
          return (
            <g key={p.day}>
              <title>{`${p.day} — ${t('created')}: ${p.created}, ${t('delivered')}: ${p.delivered}`}</title>
              <rect x={x} y={H - hc} width={bar} height={hc} fill="var(--chart-2)" rx="1" />
              <rect
                x={x + bar + 1}
                y={H - hd}
                width={bar}
                height={hd}
                fill="var(--chart-1)"
                rx="1"
              />
            </g>
          );
        })}
        <text x="0" y={H + 14} fontSize="11" fill="var(--muted-foreground)">
          {points[0]?.day}
        </text>
        <text x={W} y={H + 14} fontSize="11" textAnchor="end" fill="var(--muted-foreground)">
          {points[points.length - 1]?.day}
        </text>
      </svg>
      <figcaption className="mt-2 flex gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-chart-2" /> {t('created')}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-chart-1" /> {t('delivered')}
        </span>
        <span className="ml-auto">{t('maxPerDay', { max })}</span>
      </figcaption>
    </figure>
  );
}
