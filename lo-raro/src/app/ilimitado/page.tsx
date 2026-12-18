import type { Metadata } from 'next';
import { UnlimitedGame } from '@/components/UnlimitedGame';
import { GAME, UNLIMITED } from '@/config';

export const metadata: Metadata = {
  title: 'Modo ilimitado',
  description: `Jugá ${GAME.name} todo lo que quieras, no solo una partida por día. Probalo ${UNLIMITED.trialHours / 24} días gratis.`,
};

export default function UnlimitedPage() {
  return <UnlimitedGame />;
}
