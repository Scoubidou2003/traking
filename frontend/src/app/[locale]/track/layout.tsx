import { seoFor } from '@/lib/seo';

/**
 * The search page is public; a tracking result concerns someone's parcel and
 * is never indexed (see track/[trackingNumber]/layout.tsx).
 */
export const generateMetadata = seoFor('track');

export default function TrackLayout({ children }: { children: React.ReactNode }) {
  return children;
}
