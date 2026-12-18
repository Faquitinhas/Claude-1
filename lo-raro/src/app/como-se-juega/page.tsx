import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { GAME, LEVELS, MAX_DEPTH, MAX_SCORE, RARITY, RULES } from '@/config';
import { LevelIcon } from '@/components/LevelIcon';
import { levelRange } from '@/components/LevelLegend';
import { PageShell } from '@/components/PageShell';
import { formatInt } from '@/lib/format';
import { pointsToMeters } from '@/lib/levels';

export const metadata: Metadata = {
  title: 'Cómo se juega',
  description: `Las reglas de ${GAME.name}: siete preguntas, respuestas raras y una mina bien honda.`,
};

function H2({ children }: { children: ReactNode }) {
  return <h2 className="mt-8 mb-3 font-display text-xl text-lamp">{children}</h2>;
}

export default function HowToPage() {
  return (
    <PageShell depth={3300}>
      <h1 className="font-display text-3xl text-bone sm:text-4xl">Cómo se juega</h1>
      <p className="mt-3 text-[17px] leading-relaxed text-dust">
        Todos los días hay una excavación nueva: <b className="text-bone">{RULES.questionsPerDay} preguntas</b> con
        muchísimas respuestas posibles (&quot;Nombrá un país de África&quot;, &quot;Nombrá una golosina&quot;…). Tenés{' '}
        <b className="text-bone">{RULES.secondsPerQuestion} segundos</b> para cada una. Si tu respuesta vale, cavás.
        Y acá viene la gracia: <b className="text-bone">cuanta menos gente haya dicho lo mismo, más hondo bajás</b>.
      </p>

      <H2>Los niveles</H2>
      <p className="mb-4 text-dust">
        El porcentaje es la proporción de jugadores del día que dieron esa misma respuesta. Cada punto son{' '}
        {RULES.metersPerPoint} metros.
      </p>
      <div className="overflow-hidden rounded-2xl border border-seam">
        <table className="w-full text-left text-[13px] sm:text-sm">
          <thead className="bg-black/40 text-[11px] uppercase tracking-wider text-dust">
            <tr>
              <th className="px-2.5 py-2.5 font-semibold sm:px-3">Nivel</th>
              <th className="px-2.5 py-2.5 font-semibold sm:px-3">La dio</th>
              <th className="px-2.5 py-2.5 text-right font-semibold sm:px-3">Suma</th>
            </tr>
          </thead>
          <tbody>
            {LEVELS.map((l, i) => (
              <tr key={l.key} className="border-t border-seam/70">
                <td className="px-2.5 py-2.5 sm:px-3">
                  <span className="flex items-center gap-2">
                    <LevelIcon level={l.id} size={26} className="shrink-0" />
                    <span className="font-display text-[12px] sm:text-[13px]" style={{ color: l.color }}>
                      {l.name}
                    </span>
                  </span>
                </td>
                <td className="px-2.5 py-2.5 whitespace-nowrap text-bone tabular sm:px-3">{levelRange(i)}</td>
                <td className="px-2.5 py-2.5 text-right whitespace-nowrap sm:px-3">
                  <span className="block font-semibold text-bone tabular">{l.points} pts</span>
                  <span className="block text-xs text-dust tabular">{formatInt(pointsToMeters(l.points))} m</span>
                </td>
              </tr>
            ))}
            <tr className="border-t border-seam/70">
              <td className="px-2.5 py-2.5 sm:px-3">
                <span className="flex items-center gap-2">
                  <LevelIcon level={0} size={26} className="shrink-0" />
                  <span className="font-display text-[12px] text-dust sm:text-[13px]">Pozo seco</span>
                </span>
              </td>
              <td className="px-2.5 py-2.5 text-dust sm:px-3">no vale o tarde</td>
              <td className="px-2.5 py-2.5 text-right font-semibold text-bone tabular sm:px-3">0</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm text-dust">
        El máximo es {MAX_SCORE} puntos: {formatInt(MAX_DEPTH)} metros, el centro de la Tierra. Los límites se cuentan
        así: si la dio exactamente el 12 %, es Pedregullo; con 11,9 % ya es Cobre.
      </p>

      <H2>¿Cómo se sabe qué tan rara es?</H2>
      <p className="text-dust leading-relaxed">
        El servidor cuenta cuántas veces se dio cada respuesta en el día. Cuando mandás la tuya, se mira cuántos de
        los que ya respondieron esa pregunta dijeron lo mismo. Tu puntaje queda fijo en ese momento: aunque más tarde
        mucha gente diga lo mismo, no te lo cambian.
      </p>
      <p className="mt-3 text-dust leading-relaxed">
        A primera hora todavía hay muy pocos jugadores, así que cada respuesta trae una{' '}
        <b className="text-bone">popularidad estimada</b> que se mezcla con los datos reales:
      </p>
      <pre className="mt-3 overflow-x-auto rounded-xl bg-black/45 p-3 text-[13px] text-bone">
        rareza = (veces_dada + {RARITY.priorWeight} × estimada) / (jugadores + {RARITY.priorWeight})
      </pre>
      <p className="mt-3 text-dust leading-relaxed">
        Con pocos jugadores manda la estimación; con cientos, mandan los datos de verdad. En los resultados ves las
        dos cosas: la rareza con la que se calculó tu puntaje y cuántos la dieron hasta ahora.
      </p>

      <H2>¿Qué respuestas valen?</H2>
      <ul className="list-disc space-y-2 pl-5 text-dust marker:text-lamp">
        <li>Cada pregunta tiene una lista cerrada de respuestas válidas (con sinónimos y nombres alternativos).</li>
        <li>No importan las mayúsculas, los tildes ni los espacios de más: «sudafrica» es «Sudáfrica».</li>
        <li>
          Se perdonan errores de tipeo chicos (una letra en palabras medianas, dos en las largas), siempre que no se
          confunda con otra respuesta. «Burkna Faso» pasa; «Austria» no es «Australia».
        </li>
        <li>Los números tienen que estar bien: «Apolo 13» no es «Apolo 11».</li>
        <li>Todo se corrige en el servidor y las respuestas válidas nunca llegan a tu navegador antes de jugar.</li>
      </ul>

      <H2>Reglas de la casa</H2>
      <ul className="list-disc space-y-2 pl-5 text-dust marker:text-lamp">
        <li>Una excavación por día y por persona. Todos tienen las mismas preguntas.</li>
        <li>El día cambia a las 00:00 de Montevideo.</li>
        <li>
          El reloj lo lleva el servidor: si cerrás la pestaña con una pregunta abierta, la mecha sigue corriendo.
        </li>
        <li>No hay cuentas ni login: te identificamos con un código anónimo guardado en tu navegador.</li>
        <li>Tu racha de días seguidos se guarda en este dispositivo.</li>
      </ul>

      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/" className="btn-lamp">
          Ir a cavar ⛏️
        </Link>
        <Link href="/practica" className="btn-ghost">
          Practicar con días anteriores
        </Link>
      </div>
    </PageShell>
  );
}
