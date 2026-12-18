import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PracticeGame } from '@/components/PracticeGame';

export const metadata: Metadata = {
  title: 'Práctica',
  robots: { index: false },
};

async function PracticeLoader({ params }: { params: PageProps<'/practica/[day]'>['params'] }) {
  const { day } = await params;
  return <PracticeGame day={day} />;
}

export default function PracticeDayPage({ params }: PageProps<'/practica/[day]'>) {
  return (
    <Suspense fallback={<p className="p-10 text-center text-dust">Buscando ese día en el archivo…</p>}>
      <PracticeLoader params={params} />
    </Suspense>
  );
}
