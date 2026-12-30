/**
 * Matching de respuestas contra la lista cerrada de una pregunta.
 *
 * Orden de búsqueda:
 *  1. Coincidencia exacta tras normalizar (texto o alias), también sin artículo
 *     inicial ("la paz" ↔ "paz") y sin espacios ("nueva zelanda" ↔ "nuevazelanda").
 *  2. Tolerancia a errores de tipeo con distancia de Damerau-Levenshtein (OSA):
 *       - largo ≤ 4 letras → 0 errores (tiene que ser exacta)
 *       - 5 a 9 letras     → 1 error
 *       - 10 o más         → 2 errores
 *     Solo se acepta si el candidato es el ÚNICO más cercano: si la entrada queda
 *     igual de cerca de dos respuestas distintas (o de un "señuelo"), se rechaza.
 *     Así "nigera" no se convierte ni en Níger ni en Nigeria.
 *  3. Los números tienen que coincidir exactamente ("Toy Story 2" ≠ "Toy Story 3").
 *  4. La tolerancia es para errores de tipeo, no para cambiar de palabra:
 *       - una palabra real distinta no se "corrige": "perro" no es "Cerro" mal
 *         escrito, "tierra" no es "Sierra" (ver known-words.ts). Sí se acepta
 *         plural/singular ("tijeras" → Tijera) y la letra doble ("pero" → Perro).
 *       - partir en más palabras tampoco: "me rindo" no es "Merino".
 *     Y los alias de relleno ("LA", "Un") no valen solos.
 *
 * Los señuelos (`decoys`) son respuestas incorrectas conocidas que se parecen a
 * una válida (ej.: "Austria" en una pregunta donde solo vale "Australia").
 *
 * Las respuestas «del fondo» (`fondo: true`, las miles de rarezas que salen de
 * GeoNames o Wikidata: pueblos chicos, especies, jugadores olvidados…) valen
 * igual, pero con menos tolerancia: hasta 9 letras tienen que estar bien
 * escritas y desde 10 se perdona un error. Y nunca le traban el paso a una de
 * la lista principal: si "barcelna" queda igual de cerca de Barcelona que de un
 * pueblito, gana Barcelona.
 */
import { isSameWordVariant, STOPWORDS } from './known-words';
import { compact, normalize, stripArticle } from './normalize';

export interface MatchableAnswer {
  id: string;
  text: string;
  aliases?: string[];
  /** Respuesta «del fondo»: vale, pero se perdona menos el tipeo (ver arriba). */
  fondo?: boolean;
}

const DECOY = '\u0000decoy';
const AMBIGUOUS = '\u0000ambiguous';

interface FuzzyEntry {
  owner: string; // answer id o DECOY
  key: string; // forma compacta
  words: string[]; // la forma palabra por palabra
  digits: string;
  tolerance: number;
  /** Viene de una respuesta del fondo: en un empate le gana la de la lista principal. */
  deep: boolean;
}

export interface CompiledQuestion {
  exact: Map<string, string>;
  fuzzy: FuzzyEntry[];
  /** Palabras reales conocidas: no se corrigen hacia otra respuesta (ver known-words.ts). */
  known?: ReadonlySet<string>;
}

export type MatchResult =
  | {
      ok: true;
      answerId: string;
      kind: 'exact' | 'fuzzy';
      distance: number;
      /**
       * Aproximada, pero solo por plural o letra repetida ("minas" → Mina,
       * "guittarra" → Guitarra): es la misma palabra, no hace falta preguntar.
       */
      variant?: boolean;
    }
  | { ok: false; reason: 'empty' | 'nomatch' | 'ambiguous' | 'decoy' };

export function toleranceFor(length: number): number {
  if (length <= 4) return 0;
  if (length <= 9) return 1;
  return 2;
}

const digitsOf = (s: string) => s.replace(/\D/g, '');

/** Las formas exactas con las que se indexa un texto. */
export function keysFor(text: string): string[] {
  const n = normalize(text);
  if (!n) return [];
  const s = stripArticle(n);
  return [...new Set([n, s, compact(n), compact(s)])];
}

export function compileQuestion(
  answers: MatchableAnswer[],
  decoys: string[] = [],
  known?: ReadonlySet<string>,
): CompiledQuestion {
  const exact = new Map<string, string>();
  const fuzzy: FuzzyEntry[] = [];
  const seenFuzzy = new Set<string>();

  // Claves "débiles": las que salen solo de sacarle el artículo a una forma ("El Nacional" → "nacional").
  const weak = new Set<string>();

  const addExact = (key: string, owner: string, isWeak = false) => {
    const prev = exact.get(key);
    if (prev === undefined) {
      exact.set(key, owner);
      if (isWeak) weak.add(key);
      return;
    }
    if (prev === owner) {
      if (!isWeak) weak.delete(key);
      return;
    }
    // Una forma sin artículo nunca pisa otra cosa.
    if (isWeak) return;
    // Una forma completa (respuesta o señuelo) le gana a una sin artículo.
    if (weak.has(key)) {
      exact.set(key, owner);
      weak.delete(key);
      return;
    }
    // Las respuestas válidas le ganan a los señuelos; dos respuestas distintas → ambigua.
    if (prev === DECOY) exact.set(key, owner);
    else if (owner !== DECOY) exact.set(key, AMBIGUOUS);
  };

  const addFuzzy = (form: string, owner: string, deep: boolean) => {
    const key = compact(form);
    const id = `${owner}|${key}`;
    // Las del fondo cortas solo valen exactas: ni siquiera entran al corrector.
    if (seenFuzzy.has(id) || key.length < (deep ? 10 : 3)) return;
    seenFuzzy.add(id);
    const tolerance = Math.max(0, toleranceFor(key.length) - (deep ? 1 : 0));
    fuzzy.push({ owner, key, words: form.split(' '), digits: digitsOf(key), tolerance, deep });
  };

  const register = (text: string, owner: string, isAlias = false, deep = false) => {
    const n = normalize(text);
    if (!n) return;
    // Un alias que es pura palabra de relleno ("LA", "Un") no vale solo.
    if (isAlias && (STOPWORDS.has(n) || STOPWORDS.has(compact(n)))) return;
    // Forma completa y sin espacios: siempre.
    addExact(n, owner);
    addExact(compact(n), owner);
    addFuzzy(n, owner, deep);
    // Sin artículo: solo si no pisa otra cosa. En las del fondo, tampoco si lo que queda es una
    // palabra común sola: «cruz» no es el pueblo La Cruz, «bosque» no es El Bosque.
    const s = stripArticle(n);
    if (s !== n && !(deep && !s.includes(' ') && known?.has(s))) {
      for (const k of [s, compact(s)]) addExact(k, owner, true);
      addFuzzy(s, owner, deep);
    }
  };

  for (const a of answers) {
    const deep = a.fondo === true;
    register(a.text, a.id, false, deep);
    for (const alias of a.aliases ?? []) register(alias, a.id, true, deep);
  }
  for (const d of decoys) register(d, DECOY);

  return { exact, fuzzy, known };
}

/**
 * Distancia de Damerau-Levenshtein restringida (OSA): inserción, borrado,
 * sustitución y trasposición de dos letras vecinas cuestan 1.
 * Corta temprano y devuelve `max + 1` si se pasa de `max`.
 */
export function osaDistance(a: string, b: string, max = Number.POSITIVE_INFINITY): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  if (la === 0) return lb;
  if (lb === 0) return la;

  let prev2 = new Array<number>(lb + 1).fill(0);
  let prev = new Array<number>(lb + 1);
  let cur = new Array<number>(lb + 1).fill(0);
  for (let j = 0; j <= lb; j++) prev[j] = j;

  for (let i = 1; i <= la; i++) {
    cur[0] = i;
    let rowMin = i;
    for (let j = 1; j <= lb; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (
        i > 1 &&
        j > 1 &&
        a.charCodeAt(i - 1) === b.charCodeAt(j - 2) &&
        a.charCodeAt(i - 2) === b.charCodeAt(j - 1)
      ) {
        v = Math.min(v, prev2[j - 2] + 1);
      }
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    const tmp = prev2;
    prev2 = prev;
    prev = cur;
    cur = tmp;
  }
  return prev[lb];
}

/**
 * ¿Lo escrito puede ser un error de tipeo de esa forma? No, si:
 *  - tiene más palabras ("me rindo" vs "merino"), o
 *  - alguna palabra distinta es una palabra real conocida que no es una variante
 *    de la que va en ese lugar ("perro" vs "cerro", "tierra" vs "sierra").
 */
function looksLikeTypo(inWords: string[], keyWords: string[], known?: ReadonlySet<string>): boolean {
  if (inWords.length > keyWords.length) return false;
  if (!known) return true;
  if (inWords.length === keyWords.length) {
    // Si alguna palabra coincide tal cual, el resto es un error de tipeo dentro de
    // la misma respuesta ("puerro vallarta" → Puerto Vallarta).
    if (inWords.length > 1 && inWords.some((w, i) => w === keyWords[i])) return true;
    return inWords.every((w, i) => w === keyWords[i] || !known.has(w) || isSameWordVariant(w, keyWords[i]));
  }
  // Juntó palabras ("cerrolargo"): vale mientras no sea, entera, otra palabra real.
  return !(inWords.length === 1 && known.has(inWords[0]));
}

export function matchAnswer(compiled: CompiledQuestion, raw: string): MatchResult {
  const n = normalize((raw ?? '').slice(0, 120));
  if (!n) return { ok: false, reason: 'empty' };

  // 1) Exacta
  for (const key of keysFor(n)) {
    const owner = compiled.exact.get(key);
    if (owner === undefined) continue;
    if (owner === DECOY) return { ok: false, reason: 'decoy' };
    if (owner === AMBIGUOUS) return { ok: false, reason: 'ambiguous' };
    return { ok: true, answerId: owner, kind: 'exact', distance: 0 };
  }

  // 2) Aproximada
  const inputs = [...new Set([n, stripArticle(n)])]
    .map((spaced) => ({ key: compact(spaced), words: spaced.split(' ') }))
    .filter((x) => x.key.length >= 4);
  if (inputs.length === 0) return { ok: false, reason: 'nomatch' };

  const MAX = 2;
  const bestByOwner = new Map<string, { d: number; ok: boolean; variant: boolean; deep: boolean }>();
  for (const input of inputs) {
    const inputDigits = digitsOf(input.key);
    for (const e of compiled.fuzzy) {
      if (e.digits !== inputDigits) continue;
      const d = osaDistance(input.key, e.key, MAX);
      if (d > MAX) continue;
      if (d > 0 && !looksLikeTypo(input.words, e.words, compiled.known)) continue;
      const accepted = d <= e.tolerance;
      const variant =
        input.words.length === e.words.length &&
        input.words.every((w, i) => w === e.words[i] || isSameWordVariant(w, e.words[i]));
      const prev = bestByOwner.get(e.owner);
      if (!prev || d < prev.d || (d === prev.d && ((accepted && !prev.ok) || (variant && !prev.variant)))) {
        bestByOwner.set(e.owner, { d, ok: accepted, variant, deep: e.deep });
      }
    }
  }
  if (bestByOwner.size === 0) return { ok: false, reason: 'nomatch' };

  // Más cerca primero; a igual distancia, la de la lista principal antes que la del fondo.
  const ranked = [...bestByOwner.entries()].sort((x, y) => x[1].d - y[1].d || Number(x[1].deep) - Number(y[1].deep));
  const [bestOwner, best] = ranked[0];
  const runnerUp = ranked[1];
  if (runnerUp && runnerUp[1].d <= best.d && runnerUp[1].deep === best.deep) {
    return { ok: false, reason: 'ambiguous' };
  }
  if (bestOwner === DECOY) return { ok: false, reason: 'decoy' };
  if (!best.ok) return { ok: false, reason: 'nomatch' };
  return { ok: true, answerId: bestOwner, kind: 'fuzzy', distance: best.d, variant: best.variant };
}
