import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { GAME, LEVELS, MAX_DEPTH, MAX_SCORE, RARITY, RULES, UNLIMITED } from '@/config';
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
    <PageShell at={495}>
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
        {RULES.metersPerPoint} metros. En la mina se nota la diferencia: lo común apenas mueve el taladro y un «
        {LEVELS[LEVELS.length - 1].name}» es una caída que no termina más.
      </p>
      <div className="overflow-hidden rounded-2xl border border-seam">
        <table className="w-full text-left text-[13px] sm:text-sm">
          <thead className="bg-black/40 text-[11px] uppercase tracking-wider text-dust">
            <tr>
              <th className="py-2.5 pl-2 pr-1 font-semibold sm:px-3">Nivel</th>
              <th className="px-2.5 py-2.5 font-semibold sm:px-3">La dio</th>
              <th className="px-2.5 py-2.5 text-right font-semibold sm:px-3">Suma</th>
            </tr>
          </thead>
          <tbody>
            {LEVELS.map((l, i) => (
              <tr key={l.key} className="border-t border-seam/70">
                <td className="py-2.5 pl-2 pr-1 sm:px-3">
                  <span className="flex items-center gap-2">
                    <LevelIcon level={l.id} size={22} className="shrink-0 sm:h-[26px] sm:w-[26px]" />
                    <span className="font-display text-[11px] leading-tight sm:text-[13px]" style={{ color: l.color }}>
                      {l.name}
                    </span>
                  </span>
                </td>
                <td className="px-2 py-2.5 text-bone tabular sm:px-3">{levelRange(i)}</td>
                <td className="px-2.5 py-2.5 text-right whitespace-nowrap sm:px-3">
                  <span className="block font-semibold text-bone tabular">{formatInt(l.points)} pts</span>
                  <span className="block text-xs text-dust tabular">{formatInt(pointsToMeters(l.points))} m</span>
                </td>
              </tr>
            ))}
            <tr className="border-t border-seam/70">
              <td className="py-2.5 pl-2 pr-1 sm:px-3">
                <span className="flex items-center gap-2">
                  <LevelIcon level={0} size={22} className="shrink-0 sm:h-[26px] sm:w-[26px]" />
                  <span className="font-display text-[11px] leading-tight text-dust sm:text-[13px]">Pozo seco</span>
                </span>
              </td>
              <td className="px-2.5 py-2.5 text-dust sm:px-3">pasaste o se apagó la mecha</td>
              <td className="px-2.5 py-2.5 text-right font-semibold text-bone tabular sm:px-3">0</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm text-dust">
        El máximo es {formatInt(MAX_SCORE)} puntos: {formatInt(MAX_DEPTH)} metros, siete «
        {LEVELS[LEVELS.length - 1].name}» seguidos. Los límites se cuentan así: si la dio exactamente el{' '}
        {LEVELS[2].minPct} %, es «{LEVELS[2].name}»; con {String(LEVELS[2].minPct - 0.1).replace('.', ',')} % ya es «{LEVELS[3].name}».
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
      <p className="mt-3 text-dust leading-relaxed">
        La estimación sale del lugar de cada respuesta en la lista: la más obvia arranca en{' '}
        <b className="text-bone">{LEVELS[0].name}</b>, la segunda en <b className="text-bone">{LEVELS[1].name}</b>, y
        así para abajo. Solo la punta más escondida de cada lista (más o menos una de cada siete) arranca en{' '}
        <b className="text-bone">{LEVELS[LEVELS.length - 1].name}</b>: no alcanza con no decir la obvia. O sea:
        aunque seas el primero del día, cada respuesta ya tiene su nivel.
      </p>

      <H2>Mientras cavás</H2>
      <ul className="list-disc space-y-2 pl-5 text-dust marker:text-lamp">
        <li>
          Si escribís algo que no está en la lista, te avisamos y <b className="text-bone">podés seguir probando</b>{' '}
          hasta que se apague la mecha, pero <b className="text-bone">cada error te quema {RULES.missPenaltySec}{' '}
          segundos</b>. Tirar cualquier cosa a ver si pega sale caro.
        </li>
        <li>
          Si le erraste por una letra o dos, te preguntamos <b className="text-bone">«¿Quisiste decir…?»</b> (eso no
          quema mecha). Si era esa, la confirmás y cavás; si no, seguís probando con otra.
        </li>
        <li>
          Si se apaga la mecha, se manda lo que tengas escrito. Ahí un error de tipeo sí vale sin preguntar; si lo que
          quedó no está en la lista, esa pregunta queda en 0.
        </li>
        <li>
          ¿No se te ocurre nada? Con <b className="text-bone">Pasar ⏭</b> vas a la siguiente (y te llevás 0 en esa).
        </li>
        <li>
          El juego tiene sonido. Se apaga y se prende con el parlante de arriba a la derecha, y se acuerda de tu
          elección.
        </li>
      </ul>

      <H2>¿Qué respuestas valen?</H2>
      <ul className="list-disc space-y-2 pl-5 text-dust marker:text-lamp">
        <li>Cada pregunta tiene una lista cerrada de respuestas válidas (con sinónimos y nombres alternativos).</li>
        <li>
          Además de la lista principal, muchas preguntas tienen un <b className="text-bone">fondo</b>: miles de
          respuestas correctas pero muy poco conocidas (un pueblo de Mendoza, un ave de Borneo, un jugador de la NBA de
          los años 60). Valen siempre, arrancan en <b className="text-bone">{LEVELS[LEVELS.length - 1].name}</b> y se
          corrigen con menos manga ancha: hasta 9 letras tienen que estar bien escritas, y desde 10 se perdona un solo
          error.
        </li>
        <li>No importan las mayúsculas, los tildes ni los espacios de más: «sudafrica» es «Sudáfrica».</li>
        <li>
          Los errores de tipeo chicos (una letra en palabras medianas, dos en las largas) se reconocen, siempre que no
          se confundan con otra respuesta: «Burkna Faso» te pregunta si quisiste decir Burkina Faso; «Austria» no es
          «Australia». Plurales y letras dobles se aceptan directo.
        </li>
        <li>Los números tienen que estar bien: «Apolo 13» no es «Apolo 11».</li>
        <li>
          Cualquier cosa no cuenta: lo que no está en la lista no suma. Y escribir otra palabra que existe no es un
          error de tipeo: «perro» no es «Cerro», ni «tierra» es «Sierra».
        </li>
        <li>Todo se corrige en el servidor y las respuestas válidas nunca llegan a tu navegador antes de jugar.</li>
      </ul>

      <H2>Reglas de la casa</H2>
      <ul className="list-disc space-y-2 pl-5 text-dust marker:text-lamp">
        <li>Una excavación por día y por persona. Todos tienen las mismas preguntas.</li>
        <li>El día cambia a las 00:00 de Montevideo.</li>
        <li>
          El reloj lo lleva el servidor: si cerrás la pestaña con una pregunta abierta, la mecha sigue corriendo.
        </li>
        <li>
          No hace falta cuenta para jugar: sin cuenta te identificamos con un código anónimo guardado en tu navegador.
        </li>
        <li>La racha de la pantalla de resultados se guarda en este dispositivo; la del ranking, en tu cuenta.</li>
      </ul>

      <H2>Cuentas y rankings</H2>
      <ul className="list-disc space-y-2 pl-5 text-dust marker:text-lamp">
        <li>
          Con una <b className="text-bone">cuenta</b> (solo nombre de minero y contraseña, sin mail) entrás en los
          rankings y jugás desde cualquier celular o compu.
        </li>
        <li>
          Hay cuatro rankings: <b className="text-bone">del día</b> (metros de la excavación de hoy),{' '}
          <b className="text-bone">de la semana</b> (suma de lunes a domingo), <b className="text-bone">histórico</b>{' '}
          (todos los metros desde el primer día) y <b className="text-bone">rachas</b> (días seguidos terminando la
          excavación; sigue viva si jugaste hoy o ayer).
        </li>
        <li>
          Si jugaste sin cuenta y después la creás (o entrás), esas partidas pasan a tu cuenta, salvo los días que la
          cuenta ya había jugado. Solo cuenta la excavación del día: la práctica y el modo ilimitado no suman.
        </li>
        <li>
          Al crear la cuenta te damos un <b className="text-bone">código de recuperación</b>. Guardalo: es la única forma
          de entrar si te olvidás la contraseña.
        </li>
        <li>Los nombres feos o los puntajes tramposos se ocultan del ranking.</li>
      </ul>

      <H2>Modo ilimitado</H2>
      <p className="text-dust leading-relaxed">
        Si una excavación por día te queda corta, en el <b className="text-bone">modo ilimitado</b> jugás todas las
        partidas que quieras: {RULES.questionsPerDay} preguntas al azar de todo el archivo (nunca las del día), con las
        mismas reglas. La rareza es la estimada y no cuenta para la racha. Se prueba gratis{' '}
        {UNLIMITED.trialHours / 24} días, sin tarjeta, y después se desbloquea para siempre con un pago único de US${' '}
        {UNLIMITED.priceUsd.replace(/\.00$/, '')} por PayPal.
      </p>

      <H2>De dónde salen las respuestas</H2>
      <p className="text-dust leading-relaxed">
        La lista principal la armamos a mano. El fondo sale de datos abiertos:{' '}
        <a className="underline decoration-lamp/60 hover:text-bone" href="https://www.geonames.org/">
          GeoNames
        </a>{' '}
        (ciudades, pueblos, ríos y arroyos; licencia CC BY 4.0),{' '}
        <a className="underline decoration-lamp/60 hover:text-bone" href="https://www.wikidata.org/">
          Wikidata
        </a>{' '}
        (personas, especies, obras y cosas; CC0).
      </p>

      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/" className="btn-lamp">
          Ir a cavar ⛏️
        </Link>
        <Link href="/practica" className="btn-ghost">
          Practicar con días anteriores
        </Link>
        <Link href="/ilimitado" className="btn-ghost">
          ∞ Modo ilimitado
        </Link>
        <Link href="/ranking" className="btn-ghost">
          🏆 Ranking
        </Link>
      </div>
    </PageShell>
  );
}
