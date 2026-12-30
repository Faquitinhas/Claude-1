import { compact, normalize } from './normalize';

/**
 * Formato del banco de preguntas (src/data/bank/set-XX.json y días personalizados del admin).
 *
 * {
 *   "id": "set-01",
 *   "questions": [
 *     {
 *       "id": "paises-africa",
 *       "prompt": "Nombrá un país de África",
 *       "category": "Geografía",
 *       "answers": [
 *         { "id": "egipto", "text": "Egipto", "pop": 21.5 },
 *         { "id": "sudafrica", "text": "Sudáfrica", "aliases": ["Sud África", "RSA"], "pop": 9.8 }
 *       ],
 *       "decoys": ["Australia"]
 *     }
 *   ]
 * }
 *
 * - `pop`: popularidad estimada = % de jugadores que se espera que den esa respuesta (0–100).
 *   Se usa para el arranque en frío (ver RARITY en src/config.ts). Es una estimación
 *   por respuesta, no un reparto: en las listas largas la suma pasa del 100 %.
 * - `aliases`: otras formas aceptadas (sinónimos, siglas, nombres en otro idioma).
 * - `decoys` (opcional): respuestas incorrectas parecidas a una válida, para que el
 *   corrector de tipeo no las acepte por error.
 * - `fondo` (opcional): ver BankAnswer.
 */
export interface BankAnswer {
  id: string;
  text: string;
  aliases?: string[];
  pop: number;
  /**
   * Respuesta «del fondo»: una rareza de las miles que salen de listas grandes
   * (GeoNames, Wikidata…). Vale igual, arranca en ¡Lo Raro! y se le perdona
   * menos el tipeo (ver src/lib/match.ts).
   */
  fondo?: boolean;
}

export interface BankQuestion {
  id: string;
  prompt: string;
  category: string;
  answers: BankAnswer[];
  decoys?: string[];
}

export interface DaySet {
  id: string;
  questions: BankQuestion[];
}

export interface ValidationOptions {
  questionsPerDay: number;
  minAnswers: number;
}

/** Devuelve una lista de errores (vacía si el set es válido). */
export function validateDaySet(set: DaySet, opts: ValidationOptions): string[] {
  const errors: string[] = [];
  if (!set || typeof set !== 'object') return ['El set no es un objeto.'];
  if (!Array.isArray(set.questions)) return ['Falta "questions".'];
  if (set.questions.length !== opts.questionsPerDay) {
    errors.push(`Tiene que haber ${opts.questionsPerDay} preguntas (hay ${set.questions.length}).`);
  }
  const qIds = new Set<string>();
  set.questions.forEach((q, qi) => {
    const where = `Pregunta ${qi + 1}${q?.prompt ? ` («${q.prompt}»)` : ''}`;
    if (!q || typeof q !== 'object') {
      errors.push(`${where}: no es un objeto.`);
      return;
    }
    if (!q.id || !/^[a-z0-9-]+$/.test(q.id)) errors.push(`${where}: id inválido.`);
    if (qIds.has(q.id)) errors.push(`${where}: id repetido "${q.id}".`);
    qIds.add(q.id);
    if (!q.prompt || q.prompt.trim().length < 5 || q.prompt.length > 140) {
      errors.push(`${where}: el enunciado tiene que tener entre 5 y 140 caracteres.`);
    }
    if (!q.category || q.category.length > 40) errors.push(`${where}: falta la categoría.`);
    if (!Array.isArray(q.answers)) {
      errors.push(`${where}: falta la lista de respuestas.`);
      return;
    }
    if (q.answers.length < opts.minAnswers) {
      errors.push(`${where}: tiene ${q.answers.length} respuestas (mínimo ${opts.minAnswers}).`);
    }
    const aIds = new Set<string>();
    const owners = new Map<string, string>();
    for (const a of q.answers) {
      if (!a || typeof a.text !== 'string' || !a.text.trim()) {
        errors.push(`${where}: hay una respuesta sin texto.`);
        continue;
      }
      if (!a.id || !/^[a-z0-9-]+$/.test(a.id)) errors.push(`${where}: id inválido en «${a.text}».`);
      if (aIds.has(a.id)) errors.push(`${where}: id de respuesta repetido "${a.id}".`);
      aIds.add(a.id);
      if (typeof a.pop !== 'number' || !Number.isFinite(a.pop) || a.pop < 0 || a.pop > 100) {
        errors.push(`${where}: «${a.text}» tiene una popularidad inválida (0–100).`);
      }
      if (a.aliases !== undefined && !Array.isArray(a.aliases)) {
        errors.push(`${where}: los alias de «${a.text}» tienen que ser una lista.`);
      }
      for (const form of [a.text, ...(a.aliases ?? [])]) {
        if (typeof form !== 'string') continue;
        const n = normalize(form);
        if (!n) {
          errors.push(`${where}: «${form}» queda vacío al normalizar.`);
          continue;
        }
        for (const key of new Set([n, compact(n)])) {
          const prev = owners.get(key);
          if (prev && prev !== a.id) {
            errors.push(`${where}: «${form}» choca con otra respuesta (${prev}).`);
          }
          owners.set(key, a.id);
        }
      }
    }
    for (const d of q.decoys ?? []) {
      const n = normalize(d);
      if (n && owners.has(n)) errors.push(`${where}: el señuelo «${d}» es una respuesta válida.`);
    }
  });
  return errors;
}
