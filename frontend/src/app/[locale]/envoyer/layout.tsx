import { seoFor } from '@/lib/seo';

export const generateMetadata = seoFor('send');

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
