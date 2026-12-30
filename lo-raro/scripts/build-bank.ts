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
 *
 * RESPUESTAS DEL FONDO (`scripts/bank-src/fondo/*.txt`)
 *
 * Además de la lista principal, cada pregunta puede tener miles de rarezas que
 * también valen (pueblos chicos, especies, jugadores olvidados…), sacadas de
 * fuentes grandes como GeoNames o Wikidata. Van en archivos aparte:
 *
 *   @ ciudades-francia                   ← a qué pregunta se suman
 *   Fécamp                               ← de la más conocida a la más oscura
 *   Saint-Jean-de-Luz | San Juan de Luz  ← alias, igual que arriba
 *   = Ratisbona | Regensburg             ← "=": alias nuevos para una de la lista principal
 *
 * Se agregan al final de la lista con `fondo: true`: arrancan en ¡Lo Raro!,
 * nunca le pisan una forma a la lista principal (si chocan, se descartan solas)
 * y se les perdona menos el tipeo (ver src/lib/match.ts). Tampoco entran si
 * quedan a un error de tipeo de una de la lista principal, salvo que el archivo
 * diga `% nombres-oficiales` (GeoNames, NBA: ahí "Tustin" es un pueblo de verdad y
 * no «Austin» mal escrito).
 */
import fs from 'node:fs';
import path from 'node:path';
import { RULES } from '../src/config';
import { START_LADDERS, type StartLadder } from '../src/config';
import { validateDaySet, type BankAnswer, type BankQuestion, type DaySet } from '../src/lib/bank-types';
import { estimatePops, parsePin } from '../src/lib/estimate';
import { buildKnownWords, COMMON_WORDS, STOPWORDS } from '../src/lib/known-words';
import { osaDistance, toleranceFor } from '../src/lib/match';
import { compact, normalize, slugify } from '../src/lib/normalize';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'scripts', 'bank-src');
const OUT_DIR = path.join(ROOT, 'src', 'data', 'bank');
const DAYS = 30;
const PER_DAY = RULES.questionsPerDay;
const MIN_ANSWERS = 30;
const SEED = 20261218;
const FONDO_DIR = path.join(SRC_DIR, 'fondo');
/** Popularidad de arranque de las del fondo: de 0,08 % (la primera) a 0,02 % (la última). */
const FONDO_POP = [0.08, 0.02] as const;

interface SrcAnswer {
  text: string;
  aliases: string[];
  pin?: number;
  /** Del fondo, de una fuente con nombres oficiales ("% nombres-oficiales"): ver nearMain. */
  official?: boolean;
}
interface SrcQuestion {
  id: string;
  prompt: string;
  category: string;
  opts: Record<string, string>;
  answers: SrcAnswer[];
  decoys: string[];
  where: string;
  fondo: SrcAnswer[];
  /** Alias que el fondo le suma a respuestas de la lista principal ("= Texto | alias"). */
  moreAliases: { target: string; aliases: string[] }[];
}

const errors: string[] = [];
let fondoDropped = 0;
/** Del fondo, descartadas por quedar a un error de tipeo de una de la lista principal (ver nearMain). */
let fondoNear = 0;
const nearSamples: string[] = [];
/** Palabras reales de la lista principal (como en el juego): un alias del fondo no puede ser una de ellas sola. */
let knownMain: ReadonlySet<string> = new Set();
/** Los nombres de lugares de la lista principal (países, capitales, ciudades, barrios…), normalizados. */
let placeForms: ReadonlySet<string> = new Set();
const PLACE_QUESTION =
  /^(paises|sin-salida|capitales|estados|ciudades|oceanos|montanas|lagos|rios|barrios|balnearios|lugares)-?/;
/** Del fondo (no oficiales), descartadas por ser una palabra común o una respuesta de otra pregunta. */
let fondoCommon = 0;
let aliasAdded = 0;
let aliasMissing = 0;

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
      current = { id, prompt, category, opts, answers: [], decoys: [], where, fondo: [], moreAliases: [] };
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

/** Lee las respuestas del fondo: `@ id-de-pregunta` y debajo una respuesta por línea. */
interface FondoEntry {
  answers: SrcAnswer[];
  moreAliases: { target: string; aliases: string[] }[];
  where: string;
}

function parseFondo(dir: string): Map<string, FondoEntry> {
  const out = new Map<string, FondoEntry>();
  if (!fs.existsSync(dir)) return out;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.txt')).sort()) {
    let current: FondoEntry | null = null;
    let official = false;
    fs.readFileSync(path.join(dir, f), 'utf8')
      .split(/\r?\n/)
      .forEach((rawLine, i) => {
        const where = `fondo/${f}:${i + 1}`;
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) return;
        if (line.startsWith('%')) {
          if (line.slice(1).trim() === 'nombres-oficiales') official = true;
          else errors.push(`${where}: opción desconocida «${line}» (la única es «% nombres-oficiales»)`);
          return;
        }
        if (line.startsWith('@')) {
          const id = line.slice(1).trim();
          const entry = out.get(id) ?? { answers: [], moreAliases: [], where };
          out.set(id, entry);
          current = entry;
          return;
        }
        if (!current) {
          errors.push(`${where}: respuesta fuera de un «@ pregunta»`);
          return;
        }
        const isMore = line.startsWith('=');
        const body = isMore ? line.slice(1) : line;
        const bar = body.indexOf('|');
        const text = (bar >= 0 ? body.slice(0, bar) : body).trim();
        const aliases = bar >= 0 ? splitList(body.slice(bar + 1)) : [];
        if (!text) return;
        if (isMore) current.moreAliases.push({ target: text, aliases });
        else current.answers.push(official ? { text, aliases, official } : { text, aliases });
      });
  }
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
  const generated = (a: SrcAnswer): string[] => {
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
    return candidates.filter((c) => normalize(c).length >= 3);
  };
  const extra: string[][] = q.answers.map(() => []);
  q.answers.forEach((a, idx) => {
    for (const c of generated(a)) if (claim(c, idx, false)) extra[idx].push(c);
  });

  // Decoys: nada de lo que viene del fondo puede ser un señuelo de la pregunta.
  const decoyKeys = new Set(q.decoys.flatMap((d) => [normalize(d), compact(normalize(d))]));
  const isDecoy = (form: string) => decoyKeys.has(normalize(form)) || decoyKeys.has(compact(normalize(form)));

  // Alias que el fondo le suma a la lista principal (si no chocan con nada).
  for (const m of q.moreAliases) {
    const idx = owner.get(normalize(m.target));
    if (idx === undefined || idx >= q.answers.length) {
      aliasMissing++;
      continue;
    }
    for (const al of m.aliases) {
      if (normalize(al).length >= 3 && !isDecoy(al) && claim(al, idx, false)) {
        extra[idx].push(al);
        aliasAdded++;
      }
    }
  }

  // Una del fondo tampoco puede quedar a un error de tipeo de una forma de la lista principal (o de
  // un señuelo): si no, "Billie Eillish" (así, mal escrito, en algún dato abierto) le ganaría por
  // coincidencia exacta a Billie Eilish mal tipeado y se llevaría ¡Lo Raro!. Las palabras reales
  // sueltas se salvan, porque esas el juego nunca las corrige hacia otra respuesta.
  const mainByLen = new Map<number, string[]>();
  const addMain = (key: string) => {
    const list = mainByLen.get(key.length);
    if (list) list.push(key);
    else mainByLen.set(key.length, [key]);
  };
  for (const [key, idx] of owner) if (idx < q.answers.length) addMain(key);
  for (const key of decoyKeys) addMain(key);
  // "Ramsés I" no es "Ramsés II" mal escrito: si los números (romanos o no) difieren, son otra cosa.
  const numerals = (x: string) =>
    x
      .split(' ')
      .filter((w) => /^\d+$/.test(w) || /^[ivxlc]+$/.test(w))
      .join(' ');
  const nearMain = (form: string): string | null => {
    const n = normalize(form);
    if (!n.includes(' ') && knownMain.has(n)) return null;
    const num = numerals(n);
    for (let len = n.length - 2; len <= n.length + 2; len++) {
      for (const key of mainByLen.get(len) ?? []) {
        const tol = toleranceFor(key.length);
        if (tol === 0 || Math.abs(len - n.length) > tol) continue;
        if (!key.includes(' ') && /\d|[ivxlc]$/.test(key) && num) continue; // "ramsesii": la compacta
        if (numerals(key) !== num) continue;
        const d = osaDistance(n, key, tol);
        if (d > 0 && d <= tol) return key;
      }
    }
    return null;
  };

  // Las del fondo: solo entran si no pisan nada (ni respuesta, ni alias, ni señuelo).
  const deep: { text: string; aliases: string[] }[] = [];
  q.fondo.forEach((a, j) => {
    const idx = q.answers.length + j;
    const n = normalize(a.text);
    // Nunca lo que escribe el que tantea: un artículo solo («El», el dios semítico), un número solo,
    // una letra repetida («XXXX») o una sigla de tres letras o menos sin vocales («RM», «XS»).
    const c = compact(n);
    const tanteo = STOPWORDS.has(n) || /^[\d ]+$/.test(n) || /^(.)\1+$/.test(c) || (!/[aeiouyı]/.test(n) && c.length <= 3);
    if (!n || isDecoy(a.text) || owner.has(n) || owner.has(c) || tanteo) {
      fondoDropped++;
      return;
    }
    // Lo que no viene de una fuente de nombres oficiales tampoco puede ser una palabra común sola
    // ni el nombre de un lugar conocido (en otra pregunta): una banda llamada «Buenos Aires» o un
    // artista llamado «Árbol» no tienen que dar ¡Lo Raro! al que escribe eso.
    if (!a.official && ((!n.includes(' ') && COMMON_WORDS.has(n)) || (placeForms.has(n) && !PLACE_QUESTION.test(q.id)))) {
      fondoCommon++;
      if (nearSamples.length < 2000) nearSamples.push(`${q.id}: ${a.text} (palabra común o lugar)`);
      return;
    }
    const near = a.official ? null : nearMain(a.text);
    if (near) {
      fondoNear++;
      if (nearSamples.length < 400) nearSamples.push(`${q.id}: ${a.text} ≈ ${near}`);
      return;
    }
    claim(a.text, idx, false);
    // Sin prefijo, "Arroyo del Zorro" quedaría "del Zorro": eso no es un nombre. Y "Arroyo Chico"
    // tampoco se vuelve "Chico": un alias del fondo no puede ser una palabra común sola.
    const auto = generated(a).filter((al) => !/^(de|del|do|da|dos|das|des|di|du) /.test(normalize(al)));
    const commonWord = (al: string) => {
      const n = normalize(al);
      return !n.includes(' ') && knownMain.has(n);
    };
    const aliases = [...a.aliases, ...auto].filter(
      (al) => !isDecoy(al) && !commonWord(al) && (a.official || !nearMain(al)) && claim(al, idx, false),
    );
    deep.push({ text: a.text, aliases });
  });

  // Popularidad estimada → nivel de arranque.
  const pops = estimatePops(
    q.answers.map((a) => a.pin ?? null),
    { total, ladder: ladder in START_LADDERS ? ladder : 'normal' },
  );

  const ids = new Set<string>();
  const answers: BankAnswer[] = q.answers.map((a, i) => {
    let id = slugify(a.text).slice(0, 48);
    while (ids.has(id)) id = `${id}-b`;
    ids.add(id);
    const aliases = [...new Set([...a.aliases, ...extra[i]])].filter(
      (al) => normalize(al) !== normalize(a.text),
    );
    const pop = pops[i];
    return aliases.length ? { id, text: a.text, aliases, pop } : { id, text: a.text, pop };
  });

  const start = Math.min(FONDO_POP[0], ...pops);
  deep.forEach((a, j) => {
    const t = deep.length > 1 ? j / (deep.length - 1) : 0;
    const pop = Math.max(FONDO_POP[1], Math.round(start * (FONDO_POP[1] / start) ** t * 100) / 100);
    let id = slugify(a.text).slice(0, 48) || 'r';
    for (let n = 2; ids.has(id); n++) id = `${slugify(a.text).slice(0, 44) || 'r'}-${n}`;
    ids.add(id);
    const aliases = [...new Set(a.aliases)].filter((al) => normalize(al) !== normalize(a.text));
    answers.push(
      aliases.length ? { id, text: a.text, aliases, pop, fondo: true } : { id, text: a.text, pop, fondo: true },
    );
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
  knownMain = buildKnownWords(src.map((q) => ({ answers: q.answers, decoys: q.decoys })));
  placeForms = new Set(
    src
      .filter((q) => PLACE_QUESTION.test(q.id))
      .flatMap((q) => q.answers.flatMap((a) => [a.text, ...a.aliases].map(normalize))),
  );
  const fondo = parseFondo(FONDO_DIR);
  for (const [id, entry] of fondo) {
    const q = src.find((x) => x.id === id);
    if (q) {
      q.fondo = entry.answers;
      q.moreAliases = entry.moreAliases;
    } else errors.push(`${entry.where}: no hay ninguna pregunta «${id}»`);
  }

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
  const deepAnswers = built.reduce((n, b) => n + b.built.answers.filter((a) => a.fondo).length, 0);
  console.log(
    `Preguntas: ${built.length} · Respuestas: ${totalAnswers} ` +
      `(lista principal: ${totalAnswers - deepAnswers} · del fondo: ${deepAnswers}, descartadas por repetidas: ${fondoDropped})`,
  );
  if (aliasAdded || aliasMissing) {
    console.log(`Alias sumados desde el fondo: ${aliasAdded} (sin respuesta a la que pegarse: ${aliasMissing})`);
    console.log(
      `Del fondo, descartadas por quedar a un error de tipeo de la lista principal: ${fondoNear}` +
        ` · por ser una palabra común o un lugar conocido: ${fondoCommon}`,
    );
    if (process.env.BANK_NEAR_LOG) fs.writeFileSync(process.env.BANK_NEAR_LOG, nearSamples.join('\n') + '\n');
  }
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
