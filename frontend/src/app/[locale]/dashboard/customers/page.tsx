'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Pencil, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/form-controls';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import {
  EmptyState,
  ErrorState,
  LoadingRows,
  PageHeader,
  Pagination,
} from '@/components/app/states';
import { DirectoryTabs } from '@/components/app/DirectoryTabs';
import { FormError } from '@/components/auth/AuthCard';
import {
  useCountries,
  useCustomers,
  useInvalidatingMutation,
  useOrganization,
} from '@/hooks/logistics/queries';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { useAuthStore } from '@/stores/auth.store';
import { can, Perm } from '@/lib/logistics/access';
import { DEFAULT_COUNTRY, toE164 } from '@/lib/logistics/countries';
import { CountrySelect } from '@/components/app/CountrySelect';
import { apiError } from '@/lib/logistics/format';
import type { Customer } from '@/types/logistics';

export default function CustomersPage() {
  const t = useTranslations('app.customers');
  const tc = useTranslations('app.common');
  const { user } = useAuthStore();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const customers = useCustomers(search, page);
  const [editing, setEditing] = useState<Customer | 'new' | null>(null);
  const manage = can(user, Perm.CUSTOMERS_MANAGE);

  return (
    <div>
      <PageHeader
        title={t('title')}
        description={t('subtitle')}
        actions={
          manage && (
            <Button onClick={() => setEditing('new')}>
              <Plus /> {t('new')}
            </Button>
          )
        }
      />
      <DirectoryTabs />
      <div className="rounded-lg border bg-card">
        <div className="border-b p-3">
          <Input
            type="search"
            placeholder={tc('search')}
            aria-label={tc('search')}
            className="max-w-sm"
            value={search}
            onChange={e => (setSearch(e.target.value), setPage(1))}
          />
        </div>
        {customers.isLoading && <LoadingRows />}
        {customers.isError && (
          <ErrorState error={customers.error} onRetry={() => customers.refetch()} />
        )}
        {customers.data?.data.length === 0 && (
          <EmptyState title={t('empty')} description={t('emptyHint')} />
        )}
        {customers.data && customers.data.data.length > 0 && (
          <>
            <Table>
              <THead>
                <tr>
                  <TH>{t('name')}</TH>
                  <TH className="hidden md:table-cell">{t('contact')}</TH>
                  <TH>{t('city')}</TH>
                  <TH className="hidden sm:table-cell">{t('reference')}</TH>
                  {manage && <TH />}
                </tr>
              </THead>
              <TBody>
                {customers.data.data.map(c => (
                  <TR key={c.id}>
                    <TD>
                      <p className="font-medium">{c.companyName ?? c.name}</p>
                      {c.companyName && <p className="text-xs text-muted-foreground">{c.name}</p>}
                    </TD>
                    <TD className="hidden text-xs text-muted-foreground md:table-cell">
                      {[c.email, c.phone].filter(Boolean).join(' · ') || '—'}
                    </TD>
                    <TD>{c.city ? `${c.city} · ${c.countryCode}` : c.countryCode}</TD>
                    <TD className="hidden font-code text-xs sm:table-cell">{c.reference ?? '—'}</TD>
                    {manage && (
                      <TD className="text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={t('edit')}
                          onClick={() => setEditing(c)}
                        >
                          <Pencil />
                        </Button>
                      </TD>
                    )}
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pagination
              page={page}
              limit={customers.data.limit}
              total={customers.data.total}
              onPage={setPage}
            />
          </>
        )}
      </div>
      {editing && (
        <CustomerDialog
          customer={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function CustomerDialog({ customer, onClose }: { customer: Customer | null; onClose: () => void }) {
  const t = useTranslations('app.customers');
  const tc = useTranslations('app.common');
  const { find: findCountry } = useCountries();
  const org = useOrganization();
  const [f, setF] = useState({
    name: customer?.name ?? '',
    companyName: customer?.companyName ?? '',
    email: customer?.email ?? '',
    phone: customer?.phone ?? '',
    addressLine1: customer?.addressLine1 ?? '',
    city: customer?.city ?? '',
    postalCode: customer?.postalCode ?? '',
    countryCode: customer?.countryCode ?? org.data?.countryCode ?? DEFAULT_COUNTRY,
    reference: customer?.reference ?? '',
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF(x => ({ ...x, [k]: e.target.value }));
  const phone = f.phone ? toE164(f.phone, findCountry(f.countryCode)) : null;
  const trim = (v: string) => v.trim() || undefined;
  const body: Partial<Customer> = {
    name: f.name.trim(),
    companyName: trim(f.companyName),
    email: trim(f.email),
    phone: phone ?? undefined,
    addressLine1: trim(f.addressLine1),
    city: trim(f.city),
    postalCode: trim(f.postalCode),
    countryCode: f.countryCode,
    reference: trim(f.reference),
  } as Partial<Customer>;
  const m = useInvalidatingMutation(
    () =>
      customer ? logisticsApi.updateCustomer(customer.id, body) : logisticsApi.createCustomer(body),
    [['customers']],
    { silent: true }
  );
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent title={customer ? t('edit') : t('new')} closeLabel={tc('close')}>
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={e => {
            e.preventDefault();
            m.mutate(undefined, { onSuccess: onClose });
          }}
        >
          <Field label={t('contactName')} htmlFor="name" required>
            <Input id="name" value={f.name} onChange={set('name')} required />
          </Field>
          <Field label={t('company')} htmlFor="companyName">
            <Input id="companyName" value={f.companyName} onChange={set('companyName')} />
          </Field>
          <Field label={t('email')} htmlFor="email">
            <Input id="email" type="email" value={f.email} onChange={set('email')} />
          </Field>
          <Field
            label={t('phone')}
            htmlFor="phone"
            error={f.phone && !phone ? t('invalidPhone') : undefined}
          >
            <Input id="phone" type="tel" value={f.phone} onChange={set('phone')} />
          </Field>
          <Field label={t('address')} htmlFor="addressLine1" className="sm:col-span-2">
            <Input id="addressLine1" value={f.addressLine1} onChange={set('addressLine1')} />
          </Field>
          <Field label={t('city')} htmlFor="city">
            <Input id="city" value={f.city} onChange={set('city')} />
          </Field>
          <Field label={t('postalCode')} htmlFor="postalCode">
            <Input id="postalCode" value={f.postalCode} onChange={set('postalCode')} />
          </Field>
          <Field label={t('country')} htmlFor="countryCode">
            <CountrySelect
              id="countryCode"
              value={f.countryCode}
              onChange={code => setF(x => ({ ...x, countryCode: code }))}
            />
          </Field>
          <Field label={t('reference')} htmlFor="reference">
            <Input id="reference" value={f.reference} onChange={set('reference')} />
          </Field>
          <div className="sm:col-span-2">
            <FormError message={m.error ? apiError(m.error).message : null} />
          </div>
          <Button
            type="submit"
            className="sm:col-span-2"
            disabled={m.isPending || (!!f.phone && !phone)}
          >
            {tc('save')}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
