import { seoFor } from '@/lib/seo';

export const generateMetadata = seoFor('login');

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
