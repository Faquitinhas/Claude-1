import type { Metadata } from 'next';
import { AdminApp } from '@/components/AdminApp';
import { PageShell } from '@/components/PageShell';

export const metadata: Metadata = {
  title: 'Capataz',
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return (
    <PageShell at={645} wide>
      <AdminApp />
    </PageShell>
  );
}
