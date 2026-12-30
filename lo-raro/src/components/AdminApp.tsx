'use client';

import { type FormEvent, useEffect, useState } from 'react';
import { LEVELS, RULES } from '@/config';
import type { BankQuestion, DaySet } from '@/lib/bank-types';
import { api } from '@/lib/client/api';
import { estimatePops, parsePin, startLevel } from '@/lib/estimate';
import { formatDayShort } from '@/lib/time';

/* ───────────── tipos de la API admin ───────────── */

interface ScheduleRow {
  day: string;
  dayNumber: number;
  source: 'custom' | 'bank';
  bankIndex: number;
  started: number;
  finished: number;
  editable: boolean;
}
interface Schedule {
  today: string;
  bankSize: number;
  rows: ScheduleRow[];
}
interface DayStats {
  day: string;
  plays: { started: number; finished: number };
  questions: { prompt: string; players: number; top: { text: string; count: number }[]; rejected: { text: string; count: number }[] }[];
}

/* ───────────── formato de texto del editor ───────────── */

interface DraftQuestion {
  prompt: string;
  category: string;
  answers: string;
  decoys: string;
}

/**
 * Una respuesta por línea: `Texto | alias, alias | popularidad o nivel | fondo`
 * (lo último es opcional; «fondo» marca las rarezas de las listas grandes).
 */
function answersToText(q: BankQuestion): string {
  return q.answers
    .map((a) => {
      const cols = [a.text, (a.aliases ?? []).join(', '), String(Math.round(a.pop * 100) / 100)];
      if (a.fondo) cols.push('fondo');
      return cols.join(' | ');
    })
    .join('\n');
}

function toDraft(set: DaySet): DraftQuestion[] {
  return set.questions.map((q) => ({
    prompt: q.prompt,
    category: q.category,
    answers: answersToText(q),
    decoys: (q.decoys ?? []).join(', '),
  }));
}

interface DraftRow {
  text: string;
  aliases: string[];
  /** Popularidad fijada a mano (número o nivel); null = se estima por el puesto. */
  pin: number | null;
  /** Lo que se escribió y no se entendió. */
  bad?: string;
  fondo: boolean;
}

function parseRows(answers: string): DraftRow[] {
  return answers
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const [text = '', aliases = '', pop = '', mark = ''] = line.split('|').map((p) => p.trim());
      const pin = pop ? parsePin(pop) : null;
      return {
        text,
        aliases: aliases ? aliases.split(',').map((a) => a.trim()).filter(Boolean) : [],
        pin,
        bad: pop && pin === null ? pop : undefined,
        fondo: mark.toLowerCase() === 'fondo',
      };
    });
}

/**
 * Pasa el borrador a JSON. Si una respuesta no trae popularidad, se estima por el
 * puesto con la misma escalera de arranque que el banco (src/lib/estimate.ts).
 */
function fromDraft(drafts: DraftQuestion[]): DaySet {
  return {
    id: 'custom',
    questions: drafts.map((d, qi) => {
      const rows = parseRows(d.answers);
      const pops = estimatePops(rows.map((r) => r.pin));
      return {
        id: `p${qi + 1}`,
        prompt: d.prompt.trim(),
        category: d.category.trim() || 'General',
        decoys: d.decoys.split(',').map((s) => s.trim()).filter(Boolean),
        answers: rows.map((r, i) => ({
          id: '',
          text: r.text,
          aliases: r.aliases,
          pop: pops[i],
          ...(r.fondo ? { fondo: true } : {}),
        })),
      };
    }),
  };
}

/** Con qué nivel arranca cada respuesta antes de que juegue nadie. */
function StartPreview({ answers }: { answers: string }) {
  const rows = parseRows(answers);
  if (rows.length === 0) return null;
  const pops = estimatePops(rows.map((r) => r.pin));
  const groups = LEVELS.map((l) => ({ l, names: [] as string[] }));
  rows.forEach((r, i) => groups[startLevel(pops[i]).id - 1]?.names.push(r.text || '(vacía)'));
  const bad = rows.filter((r) => r.bad);
  return (
    <div className="mt-2 rounded-lg bg-black/30 p-2 text-xs">
      <p className="mb-1 font-semibold text-dust">Nivel de arranque (antes de que juegue nadie)</p>
      <ul className="space-y-0.5">
        {groups.map(({ l, names }) => (
          <li key={l.key} className="flex gap-2">
            <span className="w-28 shrink-0 font-semibold" style={{ color: l.color }}>
              {l.emoji} {l.name}
            </span>
            <span className="min-w-0 text-dust">
              {names.length === 0
                ? '—'
                : names.slice(0, 6).join(', ') + (names.length > 6 ? ` y ${names.length - 6} más` : '')}
            </span>
          </li>
        ))}
      </ul>
      {bad.length > 0 && (
        <p className="mt-1 text-[#ffc4b8]">
          No entiendo la popularidad de: {bad.map((b) => `${b.text} («${b.bad}»)`).join(', ')}. Poné un número o un nivel.
        </p>
      )}
    </div>
  );
}

const emptyDraft = (): DraftQuestion[] =>
  Array.from({ length: RULES.questionsPerDay }, () => ({ prompt: '', category: '', answers: '', decoys: '' }));

/* ───────────── componente ───────────── */

type Mode = { kind: 'list' } | { kind: 'edit'; day: string } | { kind: 'stats'; day: string } | { kind: 'accounts' };

export function AdminApp() {
  const [auth, setAuth] = useState<'checking' | 'disabled' | 'out' | 'in'>('checking');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: 'list' });

  useEffect(() => {
    api<{ enabled: boolean; loggedIn: boolean }>('/api/admin/session')
      .then((s) => setAuth(!s.enabled ? 'disabled' : s.loggedIn ? 'in' : 'out'))
      .catch((err: Error) => {
        setMsg(err.message);
        setAuth('out');
      });
  }, []);

  async function login(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      await api('/api/admin/session', { method: 'POST', body: { password } });
      setPassword('');
      setAuth('in');
    } catch (err) {
      setMsg((err as Error).message);
    }
  }

  async function logout() {
    await api('/api/admin/session', { method: 'DELETE' }).catch(() => null);
    setAuth('out');
    setMode({ kind: 'list' });
  }

  if (auth === 'checking') return <p className="text-dust">Revisando credenciales…</p>;
  if (auth === 'disabled') {
    return (
      <div>
        <h1 className="font-display text-2xl text-bone">Panel apagado</h1>
        <p className="mt-2 text-dust">
          Para prenderlo, definí la variable de entorno <code className="text-lamp">ADMIN_PASSWORD</code> (8 caracteres o
          más) y volvé a desplegar.
        </p>
      </div>
    );
  }
  if (auth === 'out') {
    return (
      <form onSubmit={login} className="mx-auto max-w-sm">
        <h1 className="font-display text-2xl text-bone">Capataz</h1>
        <p className="mt-1 text-sm text-dust">Panel para cargar preguntas.</p>
        <label className="mt-5 block text-sm font-semibold text-dust" htmlFor="pw">
          Contraseña
        </label>
        <input
          id="pw"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mt-1 w-full rounded-xl border-2 border-seam bg-black/40 px-3 py-2.5 text-bone focus:border-lamp focus:outline-none"
        />
        {msg && <p className="mt-2 text-sm text-fuse">{msg}</p>}
        <button type="submit" className="btn-lamp mt-4 w-full">
          Entrar
        </button>
      </form>
    );
  }

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl text-bone">Panel del capataz</h1>
        <div className="flex flex-wrap gap-2">
          {mode.kind === 'list' && (
            <button type="button" className="btn-ghost" onClick={() => setMode({ kind: 'accounts' })}>
              Cuentas
            </button>
          )}
          {mode.kind !== 'list' && (
            <button type="button" className="btn-ghost" onClick={() => setMode({ kind: 'list' })}>
              ← Calendario
            </button>
          )}
          <button type="button" className="btn-ghost" onClick={logout}>
            Salir
          </button>
        </div>
      </div>
      {mode.kind === 'list' && <ScheduleList onEdit={(day) => setMode({ kind: 'edit', day })} onStats={(day) => setMode({ kind: 'stats', day })} />}
      {mode.kind === 'edit' && <DayEditor key={mode.day} day={mode.day} onDone={() => setMode({ kind: 'list' })} />}
      {mode.kind === 'stats' && <StatsView key={mode.day} day={mode.day} />}
      {mode.kind === 'accounts' && <AccountsView />}
    </div>
  );
}

function ScheduleList({ onEdit, onStats }: { onEdit: (day: string) => void; onStats: (day: string) => void }) {
  const [data, setData] = useState<Schedule | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<Schedule>('/api/admin/schedule')
      .then(setData)
      .catch((err: Error) => setError(err.message));
  }, []);
  if (error) return <p className="text-fuse">{error}</p>;
  if (!data) return <p className="text-dust">Cargando calendario…</p>;
  return (
    <div>
      <p className="mb-3 text-sm text-dust">
        El banco tiene {data.bankSize} días y se repite en ciclo. Los días personalizados pisan al banco. No se pueden
        tocar días pasados ni el de hoy si ya alguien empezó a jugar.
      </p>
      <div className="overflow-x-auto rounded-2xl border border-seam">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="bg-black/40 text-xs uppercase tracking-wider text-dust">
            <tr>
              <th className="px-3 py-2">Día</th>
              <th className="px-3 py-2">#</th>
              <th className="px-3 py-2">Preguntas</th>
              <th className="px-3 py-2 text-right">Jugaron</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.day} className={`border-t border-seam/70 ${r.day === data.today ? 'bg-lamp/10' : ''}`}>
                <td className="px-3 py-2 text-bone">
                  {formatDayShort(r.day)}
                  {r.day === data.today && <span className="chip ml-2 bg-lamp/20 text-lamp">hoy</span>}
                </td>
                <td className="px-3 py-2 text-dust tabular">{r.dayNumber}</td>
                <td className="px-3 py-2">
                  {r.source === 'custom' ? (
                    <span className="chip bg-amatista/20 text-[#dcc4ff]">personalizado</span>
                  ) : (
                    <span className="text-dust">banco · set {r.bankIndex + 1}</span>
                  )}
                </td>
                <td className="px-3 py-2 text-right text-dust tabular">
                  {r.finished}/{r.started}
                </td>
                <td className="px-3 py-2 text-right whitespace-nowrap">
                  <button type="button" className="mr-3 text-dust underline underline-offset-2 hover:text-bone" onClick={() => onStats(r.day)}>
                    stats
                  </button>
                  <button
                    type="button"
                    className="font-semibold text-lamp underline underline-offset-2 disabled:text-ash disabled:no-underline"
                    disabled={!r.editable}
                    onClick={() => onEdit(r.day)}
                  >
                    {r.editable ? 'editar' : 'bloqueado'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DayEditor({ day, onDone }: { day: string; onDone: () => void }) {
  const [drafts, setDrafts] = useState<DraftQuestion[] | null>(null);
  const [source, setSource] = useState<string>('');
  const [bankIndex, setBankIndex] = useState(1);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [importText, setImportText] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api<{ source: string; set: DaySet }>(`/api/admin/days/${day}`).then(
      (r) => {
        setDrafts(toDraft(r.set));
        setSource(r.source);
      },
      (err: Error) => {
        setStatus({ ok: false, text: err.message });
        setDrafts(emptyDraft());
      },
    );
  }, [day]);

  function update(i: number, patch: Partial<DraftQuestion>) {
    setDrafts((d) => d && d.map((q, k) => (k === i ? { ...q, ...patch } : q)));
  }

  async function loadFromBank() {
    try {
      const r = await api<DaySet>(`/api/admin/bank/${bankIndex - 1}`);
      setDrafts(toDraft(r));
      setStatus({ ok: true, text: `Cargado el set ${bankIndex} del banco (todavía sin guardar).` });
    } catch (err) {
      setStatus({ ok: false, text: (err as Error).message });
    }
  }

  function exportJson() {
    if (!drafts) return;
    const blob = new Blob([JSON.stringify(fromDraft(drafts), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lo-raro-${day}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function importJson() {
    try {
      const parsed = JSON.parse(importText) as DaySet;
      if (!Array.isArray(parsed.questions)) throw new Error('Falta "questions".');
      setDrafts(toDraft(parsed));
      setImportText('');
      setStatus({ ok: true, text: 'JSON importado (todavía sin guardar).' });
    } catch (err) {
      setStatus({ ok: false, text: `No pude leer el JSON: ${(err as Error).message}` });
    }
  }

  async function save() {
    if (!drafts) return;
    setSaving(true);
    setStatus(null);
    try {
      await api(`/api/admin/days/${day}`, { method: 'PUT', body: fromDraft(drafts) });
      setStatus({ ok: true, text: 'Guardado. Ese día ya usa estas preguntas.' });
      setSource('custom');
    } catch (err) {
      setStatus({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  async function revert() {
    if (!confirm('¿Borrar las preguntas personalizadas y volver al banco?')) return;
    try {
      await api(`/api/admin/days/${day}`, { method: 'DELETE' });
      onDone();
    } catch (err) {
      setStatus({ ok: false, text: (err as Error).message });
    }
  }

  if (!drafts) return <p className="text-dust">Cargando el día…</p>;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-xl text-lamp">
          {formatDayShort(day)} · {source === 'custom' ? 'personalizado' : 'del banco'}
        </h2>
        <p className="mt-1 text-sm text-dust">
          Una respuesta por línea, de la más común a la más rara: <code className="text-bone">Texto | alias, alias | popularidad</code>.
          La popularidad es opcional: un número (% de jugadores que se espera que la digan) o un nivel (
          <code className="text-bone">{LEVELS.map((l) => l.key).join(', ')}</code>). Si falta, sale del puesto: la 1.ª
          arranca en {LEVELS[0].name}, la 2.ª en {LEVELS[1].name} y así. Mínimo 10 respuestas por pregunta (recomendado 30+).
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-seam bg-black/30 p-3">
        <label className="text-sm text-dust">
          Set del banco
          <input
            type="number"
            min={1}
            value={bankIndex}
            onChange={(e) => setBankIndex(Number(e.target.value))}
            className="ml-2 w-16 rounded-lg border border-seam bg-black/40 px-2 py-1 text-bone"
          />
        </label>
        <button type="button" className="btn-ghost" onClick={loadFromBank}>
          Usar de plantilla
        </button>
        <button type="button" className="btn-ghost" onClick={exportJson}>
          Exportar JSON
        </button>
      </div>

      <details className="rounded-2xl border border-seam bg-black/30 p-3">
        <summary className="cursor-pointer text-sm font-semibold text-dust">Importar JSON</summary>
        <textarea
          value={importText}
          onChange={(e) => setImportText(e.target.value)}
          rows={6}
          placeholder='{"questions":[{"prompt":"…","category":"…","answers":[{"text":"…","aliases":[],"pop":10}]}]}'
          className="mt-2 w-full rounded-lg border border-seam bg-black/40 p-2 font-mono text-xs text-bone"
        />
        <button type="button" className="btn-ghost mt-2" onClick={importJson} disabled={!importText.trim()}>
          Cargar en el editor
        </button>
      </details>

      {drafts.map((q, i) => (
        <fieldset key={i} className="rounded-2xl border border-seam bg-black/25 p-4">
          <legend className="px-1 font-display text-sm text-lamp">Pregunta {i + 1}</legend>
          <div className="grid gap-2 sm:grid-cols-[1fr_180px]">
            <input
              value={q.prompt}
              onChange={(e) => update(i, { prompt: e.target.value })}
              placeholder="Nombrá…"
              className="rounded-lg border border-seam bg-black/40 px-3 py-2 text-bone"
              aria-label={`Enunciado ${i + 1}`}
            />
            <input
              value={q.category}
              onChange={(e) => update(i, { category: e.target.value })}
              placeholder="Categoría"
              className="rounded-lg border border-seam bg-black/40 px-3 py-2 text-bone"
              aria-label={`Categoría ${i + 1}`}
            />
          </div>
          <textarea
            value={q.answers}
            onChange={(e) => update(i, { answers: e.target.value })}
            rows={8}
            className="mt-2 w-full rounded-lg border border-seam bg-black/40 p-2 font-mono text-xs leading-relaxed text-bone"
            aria-label={`Respuestas ${i + 1}`}
          />
          <p className="text-xs text-ash">{q.answers.split('\n').filter((l) => l.trim()).length} respuestas</p>
          <StartPreview answers={q.answers} />
          <input
            value={q.decoys}
            onChange={(e) => update(i, { decoys: e.target.value })}
            placeholder="Señuelos (inválidas parecidas a una válida), separados por coma"
            className="mt-2 w-full rounded-lg border border-seam bg-black/40 px-3 py-2 text-sm text-bone"
            aria-label={`Señuelos ${i + 1}`}
          />
        </fieldset>
      ))}

      {status && (
        <pre className={`whitespace-pre-wrap rounded-xl p-3 text-sm ${status.ok ? 'bg-[#1f3a1a] text-[#c9f0b8]' : 'bg-[#3a1410] text-[#ffc4b8]'}`}>
          {status.text}
        </pre>
      )}

      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn-lamp" onClick={save} disabled={saving}>
          {saving ? 'Guardando…' : 'Guardar día'}
        </button>
        {source === 'custom' && (
          <button type="button" className="btn-ghost" onClick={revert}>
            Volver al banco
          </button>
        )}
      </div>
    </div>
  );
}

function StatsView({ day }: { day: string }) {
  const [data, setData] = useState<DayStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<DayStats>(`/api/admin/stats/${day}`)
      .then(setData)
      .catch((err: Error) => setError(err.message));
  }, [day]);
  if (error) return <p className="text-fuse">{error}</p>;
  if (!data) return <p className="text-dust">Cargando estadísticas…</p>;
  return (
    <div className="space-y-4">
      <h2 className="font-display text-xl text-lamp">
        {formatDayShort(day)} · {data.plays.finished} terminaron de {data.plays.started}
      </h2>
      <p className="text-sm text-dust">
        Las «rechazadas» son respuestas que no estaban en la lista: si alguna es correcta, agregala como respuesta o alias
        (sirve para los próximos días que usen esa pregunta).
      </p>
      {data.questions.map((q, i) => (
        <div key={i} className="rounded-2xl border border-seam bg-black/25 p-4">
          <p className="font-semibold text-bone">
            {i + 1}. {q.prompt} <span className="text-sm font-normal text-dust">· {q.players} jugadores</span>
          </p>
          <div className="mt-2 grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-dust">Más dadas</p>
              <ul className="mt-1 text-sm text-bone">
                {q.top.length === 0 && <li className="text-ash">—</li>}
                {q.top.map((t) => (
                  <li key={t.text} className="flex justify-between gap-2">
                    <span>{t.text}</span>
                    <span className="text-dust tabular">{t.count}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-dust">Rechazadas</p>
              <ul className="mt-1 text-sm text-bone">
                {q.rejected.length === 0 && <li className="text-ash">—</li>}
                {q.rejected.map((t) => (
                  <li key={t.text} className="flex justify-between gap-2">
                    <span>{t.text}</span>
                    <span className="text-dust tabular">{t.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

interface AdminAccount {
  id: string;
  username: string;
  createdAt: number;
  hidden: boolean;
  paid: boolean;
  plays: number;
  totalScore: number;
  lastDay: string | null;
}

/** Moderación: buscar cuentas y ocultarlas del ranking (nombres feos, trampas). */
function AccountsView() {
  const [query, setQuery] = useState('');
  const [data, setData] = useState<{ enabled: boolean; accounts: AdminAccount[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      api<{ enabled: boolean; accounts: AdminAccount[] }>(`/api/admin/cuentas?q=${encodeURIComponent(query)}`)
        .then((d) => {
          setData(d);
          setError(null);
        })
        .catch((err: Error) => setError(err.message));
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  async function toggle(a: AdminAccount) {
    setBusy(a.id);
    try {
      const r = await api<{ hidden: boolean }>('/api/admin/cuentas', { method: 'POST', body: { id: a.id, hidden: !a.hidden } });
      setData((d) => d && { ...d, accounts: d.accounts.map((x) => (x.id === a.id ? { ...x, hidden: r.hidden } : x)) });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <h2 className="font-display text-xl text-lamp">Cuentas</h2>
      <p className="text-sm text-dust">
        Las cuentas ocultas siguen jugando, pero no aparecen en ningún ranking. Sirve para nombres feos o puntajes
        sospechosos.
      </p>
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Buscar por nombre…"
        aria-label="Buscar cuenta por nombre"
        className="w-full rounded-xl border-2 border-seam bg-black/40 px-3 py-2.5 text-bone focus:border-lamp focus:outline-none"
      />
      {error && <p className="text-sm text-fuse">{error}</p>}
      {!data && !error && <p className="text-dust">Cargando cuentas…</p>}
      {data && !data.enabled && <p className="text-dust">Las cuentas necesitan base de datos (ver README).</p>}
      {data?.enabled && data.accounts.length === 0 && <p className="text-dust">No hay cuentas con ese nombre.</p>}
      {data?.enabled && data.accounts.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-seam">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="bg-black/40 text-xs uppercase tracking-wider text-dust">
              <tr>
                <th className="px-3 py-2">Nombre</th>
                <th className="px-3 py-2">Creada</th>
                <th className="px-3 py-2 text-right">Partidas</th>
                <th className="px-3 py-2 text-right">Puntos</th>
                <th className="px-3 py-2">Última</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {data.accounts.map((a) => (
                <tr key={a.id} className="border-t border-seam/60">
                  <td className="px-3 py-2 font-semibold text-bone">
                    {a.username}
                    {a.paid && <span className="ml-1.5 text-xs text-[#dcc4ff]">∞</span>}
                    {a.hidden && <span className="ml-1.5 text-xs text-fuse">oculta</span>}
                  </td>
                  <td className="px-3 py-2 text-dust">{new Date(a.createdAt).toLocaleDateString('es-UY')}</td>
                  <td className="px-3 py-2 text-right text-dust tabular">{a.plays}</td>
                  <td className="px-3 py-2 text-right text-dust tabular">{a.totalScore}</td>
                  <td className="px-3 py-2 text-dust">{a.lastDay ? formatDayShort(a.lastDay) : '—'}</td>
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      className="btn-ghost px-3 py-1 text-xs"
                      disabled={busy === a.id}
                      onClick={() => toggle(a)}
                    >
                      {a.hidden ? 'Mostrar' : 'Ocultar'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
