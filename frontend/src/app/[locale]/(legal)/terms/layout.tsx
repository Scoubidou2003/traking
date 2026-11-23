import { seoFor } from '@/lib/seo';

export const generateMetadata = seoFor('terms');

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
