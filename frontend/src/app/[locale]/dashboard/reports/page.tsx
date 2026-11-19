'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/form-controls';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { ErrorState, LoadingRows, PageHeader } from '@/components/app/states';
import { VolumeChart } from '@/components/app/VolumeChart';
import { usePerformance, useVolume } from '@/hooks/logistics/queries';
import { formatPercent } from '@/lib/logistics/format';

export default function ReportsPage() {
  const t = useTranslations('app.reports');
  const td = useTranslations('app.dashboard');
  const locale = useLocale();
  const [days, setDays] = useState(30);
  const perf = usePerformance(days);
  const volume = useVolume(days);
  const rate = (ok: number, ko: number) => formatPercent(ok + ko ? ok / (ok + ko) : null, locale);

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('title')}
        description={t('subtitle')}
        actions={
          <Select
            aria-label={td('period')}
            className="w-48"
            value={days}
            onChange={e => setDays(Number(e.target.value))}
          >
            {[7, 30, 90, 365].map(p => (
              <option key={p} value={p}>
                {td('lastDays', { days: p })}
              </option>
            ))}
          </Select>
        }
      />
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">{td('volumeTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          {volume.data ? <VolumeChart data={volume.data} days={days} /> : <LoadingRows rows={3} />}
        </CardContent>
      </Card>
      {perf.isLoading && <LoadingRows rows={4} />}
      {perf.isError && <ErrorState error={perf.error} onRetry={() => perf.refetch()} />}
      {perf.data && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">{t('couriers')}</CardTitle>
              <p className="text-xs text-muted-foreground">{t('couriersDef')}</p>
            </CardHeader>
            <CardContent className="p-0">
              {perf.data.couriers.length === 0 ? (
                <p className="p-6 text-center text-sm text-muted-foreground">{t('noData')}</p>
              ) : (
                <Table>
                  <THead>
                    <tr>
                      <TH>{t('courier')}</TH>
                      <TH className="text-right">{t('delivered')}</TH>
                      <TH className="text-right">{t('attempted')}</TH>
                      <TH className="text-right">{t('failed')}</TH>
                      <TH className="text-right">{t('rate')}</TH>
                    </tr>
                  </THead>
                  <TBody>
                    {perf.data.couriers.map(c => (
                      <TR key={c.courierId}>
                        <TD>{c.name}</TD>
                        <TD className="text-right tabular-nums">{c.delivered}</TD>
                        <TD className="text-right tabular-nums">{c.attempted}</TD>
                        <TD className="text-right tabular-nums">{c.failed}</TD>
                        <TD className="text-right tabular-nums">{rate(c.delivered, c.failed)}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">{t('agencies')}</CardTitle>
              <p className="text-xs text-muted-foreground">{t('agenciesDef')}</p>
            </CardHeader>
            <CardContent className="p-0">
              {perf.data.agencies.length === 0 ? (
                <p className="p-6 text-center text-sm text-muted-foreground">{t('noData')}</p>
              ) : (
                <Table>
                  <THead>
                    <tr>
                      <TH>{t('agency')}</TH>
                      <TH className="text-right">{t('delivered')}</TH>
                      <TH className="text-right">{t('failed')}</TH>
                      <TH className="text-right">{t('rate')}</TH>
                    </tr>
                  </THead>
                  <TBody>
                    {perf.data.agencies.map(a => (
                      <TR key={a.agencyId}>
                        <TD>
                          <span className="font-code">{a.code}</span> {a.name}
                        </TD>
                        <TD className="text-right tabular-nums">{a.delivered}</TD>
                        <TD className="text-right tabular-nums">{a.failed}</TD>
                        <TD className="text-right tabular-nums">{rate(a.delivered, a.failed)}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t('rateDef')}</p>
    </div>
  );
}
