/**
 * PALABRAS CONOCIDAS
 *
 * La tolerancia de tipeo existe para perdonar errores ("guadalajra" → Guadalajara),
 * no para convertir una palabra real en otra: si alguien escribe "perro" en una
 * pregunta de barrios, eso no es un "Cerro" mal escrito, es otra cosa y no cuenta.
 *
 * Una palabra es "conocida" si aparece en cualquier respuesta, alias o señuelo
 * de la lista principal del banco (países, nombres, animales, objetos…) o en
 * la lista de abajo (palabras comunes, muletillas y nombres de pila). Las
 * respuestas «del fondo» no cuentan: son decenas de miles de nombres raros
 * (pueblitos, especies) y trabarían la corrección de tipeos comunes.
 * Las palabras conocidas solo valen si coinciden exacto, en plural/singular o con
 * una letra doble de más o de menos ("pero" → Perro).
 */
import { normalize } from './normalize';

/** Palabras de relleno que nunca valen solas como alias ("LA" → Los Ángeles, "Un" → 1). */
export const STOPWORDS = new Set(
  'a al de del el la las lo los un una y e o u en con por para que se me te le mi tu su es si ya'.split(' '),
);

const COMMON = `
algo alguien alguna alguno algunas algunos nada nadie ninguna ninguno ningun todo toda todos todas
otro otra otros otras mismo misma cualquier cualquiera cosa cosas coso cosita algo nada
si no nose ni idea paso pase dale bueno buena buenas malo mala bien mal mas menos muy mucho mucha
poco poca tanto tanta este esta esto ese esa eso aquel aquella aca aqui alla ahi donde cuando como
quien cual cuanto porque pero sino aunque entonces tambien tampoco siempre nunca ahora antes despues
hoy ayer manana tarde noche dia dias semana mes ano anos hora horas rato vez veces
hola chau chao gracias perdon ok okey listo joya genial capaz quiza quizas obvio claro
jaja jajaja jajajaja jeje jejeje jiji jsjs xd lol ah eh oh uh uy ay ufa epa che bo ta
nosé nose sepa vaya paso pasa pasar sigo sigue siguiente nueva nuevo ultima ultimo primera primero
prueba test testeo probando hola nombre nombres palabra palabras respuesta respuestas pregunta preguntas
mundo vida tiempo gente persona personas hombre mujer nino nina chico chica amigo amiga familia
casa calle ciudad pais pueblo barrio lugar parte partes lado cosa tema caso forma manera modo
agua fuego tierra aire sol luna mar rio cielo nube lluvia viento piedra arena barro
perro perra gato gata pato pata vaca toro pollo gallo pez pajaro bicho
auto coche moto bus tren avion barco bici
mesa silla cama puerta ventana pared piso techo plato vaso taza olla
comida pan leche carne queso fruta dulce sal
rojo azul verde amarillo negro blanco gris rosa naranja
uno dos tres cuatro cinco seis siete ocho nueve diez cien mil
grande chico chica alto alta bajo baja largo larga corto corta lindo linda feo fea
dice dijo digo decir hace hizo hago hacer tiene tengo tener puede puedo poder quiero quiere querer
voy vas va vamos van fue fui era eres soy somos son estoy esta estan sabe se saber creo cree
mama papa abuela abuelo tio tia hermano hermana hijo hija
juan jose maria pedro pablo ana luis carlos jorge diego martin lucia sofia laura marta pepe pepa
fulano mengano sutano zutano equis
`;

export const COMMON_WORDS: ReadonlySet<string> = new Set(
  COMMON.split(/\s+/)
    .map((w) => normalize(w))
    .filter((w) => w.length >= 2),
);

/** Arma el diccionario: palabras de todas las respuestas, alias y señuelos + las comunes. */
export function buildKnownWords(
  questions: { answers: { text: string; aliases?: string[]; fondo?: boolean }[]; decoys?: string[] }[],
): Set<string> {
  const known = new Set<string>(COMMON_WORDS);
  const add = (text: string) => {
    const n = normalize(text);
    for (const w of n.split(' ')) if (w.length >= 3) known.add(w);
  };
  for (const q of questions) {
    for (const a of q.answers) {
      if (a.fondo) continue;
      add(a.text);
      for (const al of a.aliases ?? []) add(al);
    }
    for (const d of q.decoys ?? []) add(d);
  }
  return known;
}

/** ¿Son la misma palabra en singular y plural? (tijera/tijeras, lapiz/lapices, flor/flores) */
export function isPluralPair(a: string, b: string): boolean {
  const pair = (x: string, y: string) =>
    x === `${y}s` || x === `${y}es` || (y.endsWith('z') && x === `${y.slice(0, -1)}ces`);
  return pair(a, b) || pair(b, a);
}

/** ¿Difieren solo en una letra doble? (pero/perro, cero/cerro, bela/bella) — el error de tipeo más común. */
export function isDoubleLetterSlip(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) !== 1) return false;
  const [long, short] = a.length > b.length ? [a, b] : [b, a];
  for (let i = 1; i < long.length; i++) {
    if (long[i] === long[i - 1] && long.slice(0, i) + long.slice(i + 1) === short) return true;
  }
  return false;
}

/** Una palabra real escrita en vez de otra cuenta como "la misma" solo en estos casos. */
export function isSameWordVariant(a: string, b: string): boolean {
  return isPluralPair(a, b) || isDoubleLetterSlip(a, b);
}
