'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useLocale } from 'next-intl';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { logisticsApi, type ShipmentFilters } from '@/services/logistics/logisticsApi';
import type { TourStatus } from '@/types/logistics';
import { guessCountry } from '@/lib/logistics/countries';

/**
 * React Query bindings for the logistics API. Queries are `silent` because the
 * pages render their own error states; mutations keep the global error toast.
 * Live views poll (refetchInterval) instead of holding a WebSocket — see
 * docs/HEXATRACE.md, "Temps réel".
 */
const silent = { meta: { silent: true } } as const;

export const lk = {
  org: ['org'] as const,
  members: ['org', 'members'] as const,
  agencies: (all: boolean) => ['agencies', all] as const,
  customers: (search: string, page: number) => ['customers', search, page] as const,
  recipients: (search: string, page: number) => ['recipients', search, page] as const,
  shipments: (f: ShipmentFilters) => ['shipments', f] as const,
  shipment: (id: string) => ['shipment', id] as const,
  proofs: (id: string) => ['shipment', id, 'proofs'] as const,
  couriers: ['couriers'] as const,
  courier: (id: string) => ['couriers', id] as const,
  tours: (p: object) => ['tours', p] as const,
  tour: (id: string) => ['tour', id] as const,
  live: ['live'] as const,
  dashboard: (kind: string, days: number) => ['dashboard', kind, days] as const,
  courierMe: ['courier', 'me'] as const,
  missions: ['courier', 'missions'] as const,
  mission: (id: string) => ['courier', 'missions', id] as const,
  myTours: ['courier', 'tours'] as const,
  myTour: (id: string) => ['courier', 'tours', id] as const,
  history: ['courier', 'history'] as const,
};

export const useOrganization = () =>
  useQuery({
    queryKey: lk.org,
    queryFn: logisticsApi.currentOrganization,
    staleTime: 5 * 60_000,
    ...silent,
  });
export const useMembers = () =>
  useQuery({ queryKey: lk.members, queryFn: logisticsApi.members, ...silent });
export const useAgencies = (includeInactive = false) =>
  useQuery({
    queryKey: lk.agencies(includeInactive),
    queryFn: () => logisticsApi.agencies(includeInactive),
    staleTime: 60_000,
    ...silent,
  });
export const useCustomers = (search: string, page: number) =>
  useQuery({
    queryKey: lk.customers(search, page),
    queryFn: () => logisticsApi.customers(search, page),
    placeholderData: keepPreviousData,
    ...silent,
  });
export const useRecipients = (search: string, page: number) =>
  useQuery({
    queryKey: lk.recipients(search, page),
    queryFn: () => logisticsApi.recipients(search, page),
    placeholderData: keepPreviousData,
    ...silent,
  });
export const useShipments = (filters: ShipmentFilters) =>
  useQuery({
    queryKey: lk.shipments(filters),
    queryFn: () => logisticsApi.shipments(filters),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
    ...silent,
  });
export const useShipment = (id: string) =>
  useQuery({
    queryKey: lk.shipment(id),
    queryFn: () => logisticsApi.shipment(id),
    refetchInterval: 30_000,
    ...silent,
  });
export const useProofs = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: lk.proofs(id),
    queryFn: () => logisticsApi.proofs(id),
    enabled,
    staleTime: 0,
    ...silent,
  });
export const useCouriers = () =>
  useQuery({
    queryKey: lk.couriers,
    queryFn: logisticsApi.couriers,
    refetchInterval: 60_000,
    ...silent,
  });
export const useCourier = (id: string) =>
  useQuery({ queryKey: lk.courier(id), queryFn: () => logisticsApi.courier(id), ...silent });
export const useTours = (params: {
  page?: number;
  status?: TourStatus;
  courierId?: string;
  date?: string;
}) =>
  useQuery({
    queryKey: lk.tours(params),
    queryFn: () => logisticsApi.tours(params),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
    ...silent,
  });
export const useTour = (id: string) =>
  useQuery({
    queryKey: lk.tour(id),
    queryFn: () => logisticsApi.tour(id),
    refetchInterval: 30_000,
    ...silent,
  });
export const useLiveCouriers = () =>
  useQuery({
    queryKey: lk.live,
    queryFn: logisticsApi.liveCouriers,
    refetchInterval: 20_000,
    ...silent,
  });
/** GPS simulator availability (demo environments only, see GPS_SIMULATOR_ENABLED). */
export const useSimulatorStatus = (enabled: boolean) =>
  useQuery({
    queryKey: ['simulator'],
    queryFn: logisticsApi.simulatorStatus,
    enabled,
    staleTime: Infinity,
    ...silent,
  });
export const useDashboard = (days: number) =>
  useQuery({
    queryKey: lk.dashboard('summary', days),
    queryFn: () => logisticsApi.dashboardSummary(days),
    refetchInterval: 60_000,
    ...silent,
  });
export const useVolume = (days: number) =>
  useQuery({
    queryKey: lk.dashboard('volume', days),
    queryFn: () => logisticsApi.dashboardVolume(days),
    ...silent,
  });
export const usePerformance = (days: number) =>
  useQuery({
    queryKey: lk.dashboard('performance', days),
    queryFn: () => logisticsApi.dashboardPerformance(days),
    ...silent,
  });

// --- Courier app -----------------------------------------------------------------

export const useCourierMe = () =>
  useQuery({
    queryKey: lk.courierMe,
    queryFn: logisticsApi.courierMe,
    staleTime: 10 * 60_000,
    ...silent,
  });
export const useMissions = () =>
  useQuery({
    queryKey: lk.missions,
    queryFn: logisticsApi.myMissions,
    refetchInterval: 60_000,
    ...silent,
  });
export const useMission = (id: string) =>
  useQuery({ queryKey: lk.mission(id), queryFn: () => logisticsApi.myMission(id), ...silent });
export const useMyTours = () =>
  useQuery({
    queryKey: lk.myTours,
    queryFn: logisticsApi.myTours,
    refetchInterval: 60_000,
    ...silent,
  });
export const useMyTour = (id: string | null) =>
  useQuery({
    queryKey: lk.myTour(id ?? 'none'),
    queryFn: () => logisticsApi.myTour(id as string),
    enabled: !!id,
    ...silent,
  });
export const useHistory = () =>
  useQuery({ queryKey: lk.history, queryFn: logisticsApi.myHistory, ...silent });

/** Mutation that refreshes the given query families on success. */
export function useInvalidatingMutation<TVars, TResult>(
  fn: (vars: TVars) => Promise<TResult>,
  invalidate: readonly (readonly unknown[])[],
  options: { silent?: boolean } = {}
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    meta: options.silent ? { silent: true } : undefined,
    onSuccess: () => Promise.all(invalidate.map(queryKey => qc.invalidateQueries({ queryKey }))),
  });
}

/**
 * Reference list of countries from the API, named in the UI language. It never
 * changes while the app runs, so it is fetched once per language.
 */
export function useCountries() {
  const locale = useLocale();
  const q = useQuery({
    queryKey: ['countries', locale],
    queryFn: () => logisticsApi.countries(locale),
    staleTime: Infinity,
    gcTime: Infinity,
    ...silent,
  });
  const countries = useMemo(() => q.data ?? [], [q.data]);
  const byCode = useMemo(() => new Map(countries.map(c => [c.code, c])), [countries]);
  const find = useCallback(
    (code: string | undefined) => (code ? byCode.get(code) : undefined),
    [byCode]
  );
  return { countries, find, isLoading: q.isLoading, isError: q.isError };
}

const noSubscription = () => () => {};
/** Time zone and languages of the browser; empty on the server. */
const browserHints = () =>
  `${Intl.DateTimeFormat().resolvedOptions().timeZone}|${navigator.languages?.join(',') || navigator.language}`;

/**
 * Country to preselect for this visitor, guessed from the browser (see
 * `guessCountry`), or '' when unknown — the form then asks to choose one.
 */
export function useVisitorCountry(): string {
  const { countries } = useCountries();
  const hints = useSyncExternalStore(noSubscription, browserHints, () => '');
  return useMemo(() => {
    if (!hints) return '';
    const [zone, langs] = hints.split('|');
    return guessCountry(countries, zone, langs ? langs.split(',') : []) ?? '';
  }, [countries, hints]);
}
