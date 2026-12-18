/**
 * Reglas de nombres y contraseñas. Las usan el formulario (para avisar antes de
 * mandar) y el servidor (que es el que decide).
 */
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 16;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

/** Letras (con tildes y ñ), números, guion bajo, punto y guion. Empieza con letra o número. */
const USERNAME_RE = /^[a-z0-9áéíóúüñ][a-z0-9áéíóúüñ_.-]*$/i;

/** Clave única del nombre: minúsculas y sin tildes («Pérez» y «perez» son el mismo). */
export function usernameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Para comparar contra las listas: deshace el «1337» más común. */
function deLeet(key: string): string {
  return key
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/[_.-]/g, '');
}

/** Nombres que podrían hacerse pasar por el juego. */
const RESERVED = [
  'admin',
  'administrador',
  'moderador',
  'moderadora',
  'loraro',
  'capataz',
  'soporte',
  'sistema',
  'oficial',
  'staff',
  'root',
  'null',
  'undefined',
  'anonimo',
  'anonima',
  'invitado',
  'yo',
];

/** Insultos y cosas feas que no van en un ranking público (en cualquier parte del nombre). */
const BLOCKED_ANYWHERE = [
  'pelotud',
  'conchud',
  'conchetumadre',
  'conchatumadre',
  'conchasumadre',
  'conchesumadre',
  'hijodeputa',
  'hijueputa',
  'putamadre',
  'mierda',
  'chupala',
  'chupame',
  'chupamela',
  'mogolic',
  'retrasad',
  'maricon',
  'tortiller',
  'trolo',
  'putit',
  'violador',
  'violacion',
  'pedofil',
  'nazi',
  'hitler',
  'sudaca',
  'garcha',
  'cagon',
  'cojud',
  'boludo',
  'boluda',
  'forra',
  'forro',
  'imbecil',
  'idiota',
  'estupid',
  'fuck',
  'shit',
  'bitch',
  'nigg',
  'porn',
];

/**
 * Palabras cortas que aparecen dentro de palabras inocentes («computadora»,
 * «pijama», «Vergara»): estas se bloquean solo al principio de una palabra del
 * nombre, y las de BLOCKED_EXACT solo si son la palabra entera.
 */
const BLOCKED_PREFIX = ['puta', 'puto', 'culo', 'poronga', 'ojete', 'hdp', 'ctm'];
const BLOCKED_EXACT = ['pija', 'pito', 'orto', 'teta', 'tetas', 'sexo', 'verga', 'vergas'];

export type UsernameCheck = { ok: true; username: string; key: string } | { ok: false; message: string };

export function checkUsername(raw: unknown): UsernameCheck {
  const username = typeof raw === 'string' ? raw.trim().normalize('NFC') : '';
  if (username.length < USERNAME_MIN) {
    return { ok: false, message: `El nombre tiene que tener al menos ${USERNAME_MIN} letras.` };
  }
  if (username.length > USERNAME_MAX) {
    return { ok: false, message: `El nombre puede tener hasta ${USERNAME_MAX} caracteres.` };
  }
  if (!USERNAME_RE.test(username)) {
    return {
      ok: false,
      message: 'Usá letras, números, guion bajo, punto o guion (sin espacios), y que empiece con letra o número.',
    };
  }
  if (!/[a-záéíóúüñ]/i.test(username)) {
    return { ok: false, message: 'El nombre tiene que tener al menos una letra.' };
  }
  const key = usernameKey(username);
  const plain = deLeet(key);
  if (RESERVED.includes(plain) || plain.startsWith('loraro') || plain.startsWith('admin')) {
    return { ok: false, message: 'Ese nombre está reservado. Elegí otro.' };
  }
  // Palabras del nombre: separadas por _ . - o por números («el_puto», «culo99»).
  const words = [plain, ...key.split(/[_.\-]+|\d+/).filter(Boolean).map(deLeet)];
  const blocked =
    BLOCKED_ANYWHERE.some((w) => plain.includes(w)) ||
    words.some((x) => BLOCKED_PREFIX.some((w) => x.startsWith(w)) || BLOCKED_EXACT.includes(x));
  if (blocked) {
    return { ok: false, message: 'Ese nombre no va en el ranking. Elegí otro.' };
  }
  return { ok: true, username, key };
}

const COMMON_PASSWORDS = new Set([
  '12345678',
  '123456789',
  '1234567890',
  '87654321',
  '11111111',
  '00000000',
  'password',
  'password1',
  'contraseña',
  'contrasena',
  'qwertyui',
  'qwerty123',
  'asdfghjk',
  'iloveyou',
  'loraro123',
  'uruguay1',
  'peñarol1',
  'nacional',
  'nacional1',
]);

export function checkPassword(raw: unknown, username?: string): { ok: true } | { ok: false; message: string } {
  if (typeof raw !== 'string' || raw.length < PASSWORD_MIN) {
    return { ok: false, message: `La contraseña tiene que tener al menos ${PASSWORD_MIN} caracteres.` };
  }
  if (raw.length > PASSWORD_MAX) {
    return { ok: false, message: `La contraseña puede tener hasta ${PASSWORD_MAX} caracteres.` };
  }
  const lower = raw.toLowerCase();
  if (username && usernameKey(raw) === usernameKey(username)) {
    return { ok: false, message: 'La contraseña no puede ser igual al nombre.' };
  }
  if (COMMON_PASSWORDS.has(lower) || /^(.)\1+$/.test(raw)) {
    return { ok: false, message: 'Esa contraseña es muy fácil de adivinar. Probá con otra.' };
  }
  return { ok: true };
}

/** Código de recuperación: 12 caracteres sin los que se confunden (I, O, 0, 1). */
export const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** «abcd efgh-jkmn» → «ABCDEFGHJKMN» (lo que se compara). */
export function cleanRecoveryCode(raw: unknown): string {
  return typeof raw === 'string' ? raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24) : '';
}

/** «ABCDEFGHJKMN» → «ABCD-EFGH-JKMN». */
export function formatRecoveryCode(code: string): string {
  return code.match(/.{1,4}/g)?.join('-') ?? code;
}
