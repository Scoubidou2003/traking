import { notFound } from 'next/navigation';

/**
 * Any address that matches no page: show the site's own 404 (in the visitor's
 * language, with the site's header and footer) instead of Next's default one.
 */
export default function UnknownPage() {
  notFound();
}
