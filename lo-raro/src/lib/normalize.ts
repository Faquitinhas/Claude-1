/**
 * Normalización de texto para comparar respuestas.
 *
 * - minúsculas
 * - sin tildes ni diéresis (también ñ → n, ç → c)
 * - sin apóstrofes ("McDonald's" → "mcdonalds")
 * - "&" → "y", "+" → "plus", "#" → "sharp" (para que C, C++ y C# no sean lo mismo)
 * - cualquier otro signo pasa a ser un espacio
 * - espacios repetidos colapsados y recortados
 */

const SPECIAL_CHARS: Record<string, string> = {
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ø: 'o',
  đ: 'd',
  ł: 'l',
  þ: 'th',
  ð: 'd',
  ı: 'i',
};

export function normalize(input: string): string {
  if (!input) return '';
  let s = input.normalize('NFKD').toLowerCase();
  s = s.replace(/[\u0300-\u036f]/g, '');
  s = s.replace(/[ßæœøđłþðı]/g, (c) => SPECIAL_CHARS[c] ?? c);
  s = s.replace(/['’‘`´]/g, '');
  s = s.replace(/&/g, ' y ');
  s = s.replace(/\+/g, ' plus ');
  s = s.replace(/#/g, ' sharp ');
  s = s.replace(/[^a-z0-9]+/g, ' ');
  return s.trim();
}

const LEADING_ARTICLE = /^(el|la|los|las|lo|un|una|unos|unas|the)\s+/;

/** "la paz" → "paz". Devuelve el mismo texto si no empieza con artículo. */
export function stripArticle(normalized: string): string {
  const stripped = normalized.replace(LEADING_ARTICLE, '');
  return stripped.length >= 3 ? stripped : normalized;
}

/** Sin espacios: "nueva zelanda" → "nuevazelanda". */
export function compact(normalized: string): string {
  return normalized.replace(/ /g, '');
}

/** Slug estable para ids: "Sudáfrica" → "sudafrica", "Costa de Marfil" → "costa-de-marfil". */
export function slugify(input: string): string {
  return normalize(input).replace(/ /g, '-') || 'x';
}
