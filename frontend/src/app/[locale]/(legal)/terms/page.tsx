'use client';

import { LegalDocument } from '@/components/legal/LegalDocument';

const SECTIONS = [
  'publisher',
  'object',
  'services',
  'accounts',
  'prices',
  'obligations',
  'ip',
  'data',
  'availability',
  'liability',
  'termination',
  'changes',
  'law',
] as const;

/** Terms of use and legal notice (publisher, host), from config/brand.ts. */
export default function TermsPage() {
  return <LegalDocument kind="terms" sections={SECTIONS} />;
}
