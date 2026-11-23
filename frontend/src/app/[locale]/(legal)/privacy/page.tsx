'use client';

import { LegalDocument } from '@/components/legal/LegalDocument';

const SECTIONS = [
  'controller',
  'data',
  'purposes',
  'recipients',
  'transfers',
  'tracking',
  'gps',
  'proofs',
  'cookies',
  'retention',
  'security',
  'rights',
] as const;

/**
 * Privacy notice. The company details come from config/brand.ts; the text
 * must be reviewed by counsel before launch (see docs/HEXATRACE.md, "Conformité").
 */
export default function PrivacyPage() {
  return <LegalDocument kind="privacy" sections={SECTIONS} />;
}
