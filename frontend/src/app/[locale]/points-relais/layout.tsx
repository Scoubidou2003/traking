import { seoFor } from '@/lib/seo';

export const generateMetadata = seoFor('points');

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
