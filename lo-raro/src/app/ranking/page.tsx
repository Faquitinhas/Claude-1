import type { Metadata } from 'next';
import { PageShell } from '@/components/PageShell';
import { RankingApp } from '@/components/RankingApp';
import { GAME } from '@/config';

export const metadata: Metadata = {
  title: 'Ranking',
  description: `Los mineros que más hondo cavaron en ${GAME.name}: del día, de la semana, histórico y rachas.`,
};

export default function RankingPage() {
  return (
    <PageShell depth={24000}>
      <RankingApp />
    </PageShell>
  );
}
