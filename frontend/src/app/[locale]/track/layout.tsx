import type { Metadata } from 'next';

/** Tracking results concern individuals' parcels: never index them. */
export const metadata: Metadata = {
  title: 'Suivi de colis',
  robots: { index: false, follow: false, nocache: true },
};

export default function TrackLayout({ children }: { children: React.ReactNode }) {
  return children;
}
