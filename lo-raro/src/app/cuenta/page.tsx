import type { Metadata } from 'next';
import { AccountApp } from '@/components/AccountApp';
import { PageShell } from '@/components/PageShell';

export const metadata: Metadata = {
  title: 'Tu cuenta',
  description: 'Entrá o creá tu cuenta de minero para aparecer en los rankings.',
  robots: { index: false },
};

export default function AccountPage() {
  return (
    <PageShell depth={6000}>
      <AccountApp />
    </PageShell>
  );
}
