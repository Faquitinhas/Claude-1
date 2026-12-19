/**
 * Generador del banco de preguntas.
 *
 *   npm run bank:build
 *
 * Lee las fuentes en texto plano de `scripts/bank-src/*.txt` y escribe
 * `src/data/bank/set-XX.json` (un set de 7 preguntas por día) + `src/data/bank/index.ts`.
 *
 * Formato de las fuentes:
 *
 *   == Geografía                         ← categoría de las preguntas que siguen
 *   ? paises-africa | Nombrá un país de África | total=90 | day=1
 *   Egipto                               ← respuestas, de la MÁS COMÚN a la MÁS RARA
 *   Sudáfrica | Sudafrica, RSA           ← alias separados por coma
 *   Nigeria =9                           ← "=9" fija la popularidad estimada en 9 %
 *   Marruecos =piedra                    ← o fija directamente el nivel de arranque
 *   ~ Australia, Austria                 ← señuelos (no válidas, parecidas a una válida)
 *
 * Opciones de la pregunta:
 *   total=88     porcentaje de jugadores que se espera que respondan algo válido
 *   arranque=plana   escalera de arranque para preguntas sin una respuesta dominante
 *   arranque=dispersa   para preguntas de "cualquier cosa sirve" (nadie pasa del 10 %)
 *   day=N        fuerza la pregunta en el día N
 *   strip=Río ;Arroyo     agrega como alias el texto sin esos prefijos
 *   prefix=Río ;Volcán    agrega como alias el texto con esos prefijos adelante
 *
 * La popularidad estimada (`pop`) y con ella el NIVEL DE ARRANQUE de cada
 * respuesta salen del puesto en la lista, por proporción (START_LADDERS en
 * config.ts): el 1.º arranca en Puro barro, el 2.º en Piedra nomás… y solo el
 * 14 % del final de cada lista arranca en ¡Lo Raro!. Ver src/lib/estimate.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { RULES } from '../src/config';
import { START_LADDERS, type StartLadder } from '../src/config';
import { validateDaySet, type BankQuestion, type DaySet } from '../src/lib/bank-types';
import { estimatePops, parsePin } from '../src/lib/estimate';
import { compact, normalize, slugify } from '../src/lib/normalize';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'scripts', 'bank-src');
const OUT_DIR = path.join(ROOT, 'src', 'data', 'bank');
const DAYS = 30;
const PER_DAY = RULES.questionsPerDay;
const MIN_ANSWERS = 30;
const SEED = 20261218;

interface SrcAnswer {
  text: string;
  aliases: string[];
  pin?: number;
}
interface SrcQuestion {
  id: string;
  prompt: string;
  category: string;
  opts: Record<string, string>;
  answers: SrcAnswer[];
  decoys: string[];
  where: string;
}

const errors: string[] = [];

/* ───────────── parseo ───────────── */

function parseFile(file: string): SrcQuestion[] {
  const out: SrcQuestion[] = [];
  let category = 'General';
  let current: SrcQuestion | null = null;
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((rawLine, i) => {
    const where = `${path.basename(file)}:${i + 1}`;
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) return;
    if (line.startsWith('==')) {
      category = line.slice(2).trim();
      return;
    }
    if (line.startsWith('?')) {
      const parts = line.slice(1).split('|').map((p) => p.trim());
      const [id, prompt, ...rest] = parts;
      const opts: Record<string, string> = {};
      for (const r of rest) {
        const eq = r.indexOf('=');
        if (eq > 0) opts[r.slice(0, eq).trim()] = r.slice(eq + 1);
      }
      current = { id, prompt, category, opts, answers: [], decoys: [], where };
      out.push(current);
      return;
    }
    if (!current) {
      errors.push(`${where}: respuesta fuera de una pregunta`);
      return;
    }
    if (line.startsWith('~')) {
      current.decoys.push(...splitList(line.slice(1)));
      return;
    }
    let body = line;
    let pin: number | undefined;
    const pinMatch = body.match(/\s=([^\s=|][^=|]*)$/);
    if (pinMatch) {
      const p = parsePin(pinMatch[1]);
      if (p === null) errors.push(`${where}: no entiendo "=${pinMatch[1].trim()}" (poné un % o un nivel)`);
      else pin = p;
      body = body.slice(0, pinMatch.index).trim();
    }
    const bar = body.indexOf('|');
    const text = (bar >= 0 ? body.slice(0, bar) : body).trim();
    const aliases = bar >= 0 ? splitList(body.slice(bar + 1)) : [];
    current.answers.push({ text, aliases, pin });
  });
  return out;
}

function splitList(s: string): string[] {
  return s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
}

/* ───────────── alias automáticos ───────────── */

const ROMAN: Record<string, number> = {};
['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII',
 'XVIII', 'XIX', 'XX', 'XXI', 'XXII', 'XXIII'].forEach((r, i) => (ROMAN[r] = i + 1));

function romanAlias(text: string): string | null {
  const words = text.split(/\s+/);
  let changed = false;
  const out = words.map((w, i) => {
    if (i > 0 && ROMAN[w]) {
      changed = true;
      return String(ROMAN[w]);
    }
    return w;
  });
  return changed ? out.join(' ') : null;
}

function prefixList(v: string | undefined): string[] {
  return (v ?? '')
    .split(';')
    .map((p) => p.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
}

/** ¿`text` empieza con la palabra (o palabras) `p`? "Río Negro" sí con "Río"; "Mármara" no con "Mar". */
function startsWithWord(text: string, p: string): boolean {
  const t = text.toLowerCase();
  const q = p.toLowerCase();
  return t.startsWith(q) && (t.length === q.length || /[\s'’-]/.test(t[q.length]));
}

/* ───────────── construcción ───────────── */

function buildQuestion(q: SrcQuestion): BankQuestion {
  const total = Number(q.opts.total ?? 88);
  const ladder = (q.opts.arranque ?? 'normal').trim() as StartLadder;
  if (!(ladder in START_LADDERS)) errors.push(`${q.where}: arranque=${ladder} no existe (normal, plana o dispersa)`);
  if (q.opts.s !== undefined) errors.push(`${q.where}: la opción s= ya no existe, usá arranque=plana`);
  const strip = prefixList(q.opts.strip);
  const prefix = prefixList(q.opts.prefix);

  // Formas explícitas, para detectar choques.
  const owner = new Map<string, number>();
  const claim = (form: string, idx: number, explicit: boolean): boolean => {
    const n = normalize(form);
    if (!n) return false;
    for (const key of new Set([n, compact(n)])) {
      const prev = owner.get(key);
      if (prev !== undefined && prev !== idx) {
        if (explicit) errors.push(`${q.where}: «${form}» choca con «${q.answers[prev].text}»`);
        return false;
      }
    }
    owner.set(n, idx);
    owner.set(compact(n), idx);
    return true;
  };
  q.answers.forEach((a, idx) => {
    claim(a.text, idx, true);
    a.aliases.forEach((al) => claim(al, idx, true));
  });

  // Alias generados (se descartan si chocan).
  const extra: string[][] = q.answers.map(() => []);
  q.answers.forEach((a, idx) => {
    const candidates: string[] = [];
    const roman = romanAlias(a.text);
    if (roman) candidates.push(roman);
    for (const form of [a.text, ...a.aliases]) {
      for (const p of strip) {
        if (startsWithWord(form, p) && form.length - p.length >= 3) {
          candidates.push(form.slice(p.length).trim());
          break;
        }
      }
    }
    const bare = a.text;
    const alreadyPrefixed = [...strip, ...prefix].some((p) => startsWithWord(bare, p));
    if (!alreadyPrefixed) {
      for (const p of prefix) candidates.push(`${p} ${bare}`.replace(/\s+/g, ' '));
    }
    for (const c of candidates) {
      if (normalize(c).length < 3) continue;
      if (claim(c, idx, false)) extra[idx].push(c);
    }
  });

  // Popularidad estimada → nivel de arranque.
  const pops = estimatePops(
    q.answers.map((a) => a.pin ?? null),
    { total, ladder: ladder in START_LADDERS ? ladder : 'normal' },
  );

  const ids = new Set<string>();
  const answers = q.answers.map((a, i) => {
    let id = slugify(a.text).slice(0, 48);
    while (ids.has(id)) id = `${id}-b`;
    ids.add(id);
    const aliases = [...new Set([...a.aliases, ...extra[i]])].filter(
      (al) => normalize(al) !== normalize(a.text),
    );
    const pop = pops[i];
    return aliases.length ? { id, text: a.text, aliases, pop } : { id, text: a.text, pop };
  });

  const out: BankQuestion = { id: q.id, prompt: q.prompt, category: q.category, answers };
  if (q.decoys.length) out.decoys = q.decoys;
  return out;
}

/* ───────────── reparto en días ───────────── */

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rnd: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function schedule(questions: { src: SrcQuestion; built: BankQuestion }[]): BankQuestion[][] {
  const rnd = mulberry32(SEED);
  const days: { src: SrcQuestion; built: BankQuestion }[][] = Array.from({ length: DAYS }, () => []);
  const pool = new Map<string, { src: SrcQuestion; built: BankQuestion }[]>();
  for (const q of questions) {
    const pin = q.src.opts.day ? Number(q.src.opts.day) : 0;
    if (pin) {
      if (pin < 1 || pin > DAYS) errors.push(`${q.src.where}: day=${pin} fuera de rango`);
      else days[pin - 1].push(q);
      continue;
    }
    const list = pool.get(q.src.category) ?? [];
    list.push(q);
    pool.set(q.src.category, list);
  }
  for (const [cat, list] of pool) pool.set(cat, shuffle(list, rnd));

  for (let d = 0; d < DAYS; d++) {
    const taken = new Set(days[d].map((q) => q.src.category));
    const need = PER_DAY - days[d].length;
    const cats = shuffle([...pool.keys()], rnd)
      .filter((c) => !taken.has(c) && (pool.get(c)?.length ?? 0) > 0)
      .sort((a, b) => pool.get(b)!.length - pool.get(a)!.length);
    for (const c of cats.slice(0, need)) days[d].push(pool.get(c)!.shift()!);
    if (days[d].length !== PER_DAY) errors.push(`Día ${d + 1}: quedó con ${days[d].length} preguntas`);
  }
  const leftover = [...pool.values()].reduce((n, l) => n + l.length, 0);
  if (leftover) errors.push(`Sobraron ${leftover} preguntas sin día`);

  return days.map((day, d) => {
    const pinnedFirst = day.filter((q) => q.src.opts.day);
    const rest = shuffle(
      day.filter((q) => !q.src.opts.day),
      mulberry32(SEED + d),
    );
    return [...pinnedFirst, ...rest].map((q) => q.built);
  });
}

/* ───────────── salida ───────────── */

function formatSet(set: DaySet): string {
  const q = set.questions.map((question) => {
    const answers = question.answers.map((a) => `        ${JSON.stringify(a)}`).join(',\n');
    const decoys = question.decoys?.length ? `,\n      "decoys": ${JSON.stringify(question.decoys)}` : '';
    return [
      '    {',
      `      "id": ${JSON.stringify(question.id)},`,
      `      "prompt": ${JSON.stringify(question.prompt)},`,
      `      "category": ${JSON.stringify(question.category)},`,
      `      "answers": [\n${answers}\n      ]${decoys}`,
      '    }',
    ].join('\n');
  });
  return `{\n  "id": ${JSON.stringify(set.id)},\n  "questions": [\n${q.join(',\n')}\n  ]\n}\n`;
}

function main() {
  const files = fs
    .readdirSync(SRC_DIR)
    .filter((f) => f.endsWith('.txt'))
    .sort();
  const src = files.flatMap((f) => parseFile(path.join(SRC_DIR, f)));

  const seenIds = new Map<string, string>();
  const seenPrompts = new Map<string, string>();
  for (const q of src) {
    if (!/^[a-z0-9-]+$/.test(q.id)) errors.push(`${q.where}: id inválido "${q.id}"`);
    if (seenIds.has(q.id)) errors.push(`${q.where}: id repetido (también en ${seenIds.get(q.id)})`);
    seenIds.set(q.id, q.where);
    const np = normalize(q.prompt);
    if (seenPrompts.has(np)) errors.push(`${q.where}: enunciado repetido`);
    seenPrompts.set(np, q.where);
    if (q.answers.length < MIN_ANSWERS) {
      errors.push(`${q.where}: «${q.prompt}» tiene ${q.answers.length} respuestas (mínimo ${MIN_ANSWERS})`);
    }
  }

  const built = src.map((s) => ({ src: s, built: buildQuestion(s) }));
  const byCat = new Map<string, number>();
  for (const b of built) byCat.set(b.src.category, (byCat.get(b.src.category) ?? 0) + 1);

  const wanted = DAYS * PER_DAY;
  if (built.length !== wanted) errors.push(`Hay ${built.length} preguntas y se necesitan ${wanted}`);

  const stats = [...byCat.entries()].map(([c, n]) => `${c}: ${n}`).join(' · ');
  const totalAnswers = built.reduce((n, b) => n + b.built.answers.length, 0);
  console.log(`Preguntas: ${built.length} · Respuestas: ${totalAnswers}`);
  console.log(stats);

  if (errors.length === 0) {
    const days = schedule(built);
    const sets: DaySet[] = days.map((questions, i) => ({
      id: `set-${String(i + 1).padStart(2, '0')}`,
      questions,
    }));
    sets.forEach((set) => {
      for (const e of validateDaySet(set, { questionsPerDay: PER_DAY, minAnswers: MIN_ANSWERS })) {
        errors.push(`${set.id}: ${e}`);
      }
    });
    if (errors.length === 0) {
      fs.mkdirSync(OUT_DIR, { recursive: true });
      for (const f of fs.readdirSync(OUT_DIR)) if (/^set-\d+\.json$/.test(f)) fs.unlinkSync(path.join(OUT_DIR, f));
      for (const set of sets) fs.writeFileSync(path.join(OUT_DIR, `${set.id}.json`), formatSet(set));
      const imports = sets
        .map((s, i) => `import s${String(i + 1).padStart(2, '0')} from './${s.id}.json';`)
        .join('\n');
      const list = sets.map((_, i) => `s${String(i + 1).padStart(2, '0')}`).join(', ');
      fs.writeFileSync(
        path.join(OUT_DIR, 'index.ts'),
        `// Generado por scripts/build-bank.ts. Para cambiar preguntas editá los JSON\n` +
          `// (o las fuentes en scripts/bank-src y corré \`npm run bank:build\`).\n` +
          `import type { DaySet } from '@/lib/bank-types';\n${imports}\n\n` +
          `export const BANK = [${list}] as unknown as DaySet[];\n`,
      );
      console.log(`OK: ${sets.length} sets escritos en src/data/bank/`);
      return;
    }
  }
  console.error(`\n${errors.length} problema(s):`);
  for (const e of errors.slice(0, 200)) console.error(' - ' + e);
  process.exitCode = 1;
}

main();
