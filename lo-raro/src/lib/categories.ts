/** Emoji para cada categoría del banco (si falta, se usa el pico). */
const CATEGORY_EMOJI: Record<string, string> = {
  Geografía: '🌎',
  Uruguay: '🧉',
  Deportes: '⚽',
  Música: '🎸',
  'Cine y TV': '🎬',
  Comida: '🥟',
  Naturaleza: '🌿',
  Ciencia: '🔬',
  Historia: '📜',
  Cultura: '🎭',
  Cosas: '🧰',
};

export function categoryEmoji(category: string): string {
  return CATEGORY_EMOJI[category] ?? '⛏️';
}
