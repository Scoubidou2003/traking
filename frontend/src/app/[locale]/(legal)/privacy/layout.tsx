import { seoFor } from '@/lib/seo';

export const generateMetadata = seoFor('privacy');

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
