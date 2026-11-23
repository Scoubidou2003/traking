import type { Metadata } from 'next';

/** Tracking results concern individuals' parcels: never index them. */
export const metadata: Metadata = {
  robots: { index: false, follow: false, nocache: true },
  alternates: { canonical: null },
};

export default function TrackingResultLayout({ children }: { children: React.ReactNode }) {
  return children;
}
