import type { Metadata } from 'next';
import { PageShell } from '@/components/PageShell';
import { PracticeList } from '@/components/PracticeGame';

export const metadata: Metadata = {
  title: 'Práctica',
  description: 'Jugá las excavaciones de días anteriores sin que cuente para nada.',
};

export default function PracticePage() {
  return (
    <PageShell depth={13500}>
      <p className="chip bg-cuarzo/15 text-cuarzo">Modo práctica</p>
      <h1 className="mt-3 font-display text-3xl text-bone sm:text-4xl">Excavaciones anteriores</h1>
      <p className="mt-2 mb-6 text-dust">
        Elegí un día y jugalo con la misma mecha. La rareza sale de lo que respondió la gente ese día. No suma a la
        racha ni se guarda nada.
      </p>
      <PracticeList />
    </PageShell>
  );
}
