'use client';

import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { useOrganization } from '@/hooks/logistics/queries';

function OrganizationShell({ children }: { children: React.ReactNode }) {
  const org = useOrganization();
  return (
    <AppShell space="organization" title={org.data?.name}>
      {children}
    </AppShell>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute space="organization">
      <OrganizationShell>{children}</OrganizationShell>
    </ProtectedRoute>
  );
}
