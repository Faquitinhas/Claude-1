import { describe, expect, it } from 'vitest';
import { compileQuestion, matchAnswer, osaDistance, toleranceFor } from '@/lib/match';
import { buildKnownWords } from '@/lib/known-words';

const africa = compileQuestion(
  [
    { id: 'egipto', text: 'Egipto' },
    { id: 'sudafrica', text: 'Sudáfrica', aliases: ['África del Sur', 'RSA'] },
    { id: 'nigeria', text: 'Nigeria' },
    { id: 'niger', text: 'Níger' },
    { id: 'gambia', text: 'Gambia' },
    { id: 'zambia', text: 'Zambia' },
    { id: 'chad', text: 'Chad' },
    { id: 'mali', text: 'Malí' },
    { id: 'guinea', text: 'Guinea' },
    { id: 'guinea-bisau', text: 'Guinea-Bisáu', aliases: ['Guinea Bissau'] },
    { id: 'guinea-ecuatorial', text: 'Guinea Ecuatorial' },
    { id: 'costa-de-marfil', text: 'Costa de Marfil', aliases: ["Côte d'Ivoire"] },
    { id: 'burkina-faso', text: 'Burkina Faso' },
    { id: 'madagascar', text: 'Madagascar' },
    { id: 'mozambique', text: 'Mozambique' },
  ],
  ['Australia'],
);

const ok = (raw: string) => {
  const r = matchAnswer(africa, raw);
  return r.ok ? r.answerId : null;
};

describe('osaDistance', () => {
  it('calcula ediciones básicas', () => {
    expect(osaDistance('casa', 'casa')).toBe(0);
    expect(osaDistance('casa', 'caza')).toBe(1);
    expect(osaDistance('casa', 'casas')).toBe(1);
    expect(osaDistance('casa', 'asa')).toBe(1);
    expect(osaDistance('kitten', 'sitting')).toBe(3);
  });

  it('cuenta una trasposición como un solo error', () => {
    expect(osaDistance('uruguay', 'uruguya')).toBe(1);
    expect(osaDistance('argentina', 'argnetina')).toBe(1);
  });

  it('corta temprano al pasarse del máximo', () => {
    expect(osaDistance('abcdefgh', 'zyxwvuts', 2)).toBe(3);
    expect(osaDistance('a', 'abcdef', 1)).toBe(2);
  });

  it('maneja cadenas vacías', () => {
    expect(osaDistance('', 'abc')).toBe(3);
    expect(osaDistance('abc', '')).toBe(3);
  });
});

describe('toleranceFor', () => {
  it('depende del largo', () => {
    expect(toleranceFor(3)).toBe(0);
    expect(toleranceFor(4)).toBe(0);
    expect(toleranceFor(5)).toBe(1);
    expect(toleranceFor(9)).toBe(1);
    expect(toleranceFor(10)).toBe(2);
  });
});

describe('matchAnswer: coincidencias exactas', () => {
  it('acepta el texto con o sin tildes y mayúsculas', () => {
    expect(ok('egipto')).toBe('egipto');
    expect(ok('SUDAFRICA')).toBe('sudafrica');
    expect(ok('  sudáfrica  ')).toBe('sudafrica');
    expect(ok('Mali')).toBe('mali');
  });

  it('acepta alias', () => {
    expect(ok('rsa')).toBe('sudafrica');
    expect(ok('Africa del sur')).toBe('sudafrica');
    expect(ok("cote d'ivoire")).toBe('costa-de-marfil');
    expect(ok('Guinea Bissau')).toBe('guinea-bisau');
  });

  it('acepta sin espacios o con guiones', () => {
    expect(ok('burkinafaso')).toBe('burkina-faso');
    expect(ok('Burkina-Faso')).toBe('burkina-faso');
    expect(ok('costademarfil')).toBe('costa-de-marfil');
  });

  it('acepta con artículo adelante', () => {
    expect(ok('el chad')).toBe('chad');
    expect(ok('la guinea ecuatorial')).toBe('guinea-ecuatorial');
  });

  it('no confunde respuestas que comparten palabras', () => {
    expect(ok('Guinea')).toBe('guinea');
    expect(ok('Guinea Ecuatorial')).toBe('guinea-ecuatorial');
  });
});

describe('matchAnswer: errores de tipeo', () => {
  it('tolera un error en palabras medianas', () => {
    expect(ok('Egito')).toBe('egipto');
    expect(ok('Nigerai')).toBe('nigeria');
    expect(ok('Mosambique')).toBe('mozambique');
    expect(ok('Zambai')).toBe('zambia');
  });

  it('tolera dos errores en palabras largas', () => {
    expect(ok('Madagaskar')).toBe('madagascar');
    expect(ok('Mosanbike')).toBe(null); // 3 errores: demasiado
    expect(ok('Costa de Marfli')).toBe('costa-de-marfil');
    expect(ok('Burkina Fasso')).toBe('burkina-faso');
    expect(ok('Burkna Fasso')).toBe('burkina-faso');
    expect(ok('Burquina Fasso')).toBe(null); // 3 errores
  });

  it('no tolera errores en palabras cortas', () => {
    expect(ok('Chat')).toBe(null);
    expect(ok('Mal')).toBe(null);
  });

  it('rechaza si queda igual de cerca de dos respuestas distintas', () => {
    // nigera → Níger (1) y Nigeria (1)
    const r = matchAnswer(africa, 'nigera');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('ambiguous');
    // sambia → Gambia (1) y Zambia (1)
    expect(ok('Sambia')).toBe(null);
  });

  it('respeta los señuelos', () => {
    const r = matchAnswer(africa, 'Australia');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('decoy');
    // Un typo que queda más cerca del señuelo que de cualquier válida también se rechaza.
    expect(ok('Australa')).toBe(null);
  });

  it('marca la coincidencia como fuzzy', () => {
    const r = matchAnswer(africa, 'Egito');
    expect(r.ok && r.kind).toBe('fuzzy');
  });
});

describe('matchAnswer: números', () => {
  const movies = compileQuestion([
    { id: 'ts1', text: 'Toy Story' },
    { id: 'ts2', text: 'Toy Story 2' },
    { id: 'ts3', text: 'Toy Story 3' },
    { id: 'n1930', text: '1930' },
  ]);
  const ok2 = (raw: string) => {
    const r = matchAnswer(movies, raw);
    return r.ok ? r.answerId : null;
  };

  it('exige que los números coincidan', () => {
    expect(ok2('toy story 2')).toBe('ts2');
    expect(ok2('toy story 5')).toBe(null);
    expect(ok2('toi story 3')).toBe('ts3');
    expect(ok2('1931')).toBe(null);
    expect(ok2('1930')).toBe('n1930');
  });

  it('sin número va a la versión sin número', () => {
    expect(ok2('Toy Stroy')).toBe('ts1');
  });
});

describe('matchAnswer: entradas vacías o basura', () => {
  it('rechaza vacío', () => {
    const r = matchAnswer(africa, '   ');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('empty');
  });

  it('rechaza cosas que no se parecen a nada', () => {
    expect(ok('asdfgh')).toBe(null);
    expect(ok('Uruguay')).toBe(null);
  });
});

describe('compileQuestion: alias que chocan', () => {
  it('marca como ambigua una forma compartida por dos respuestas', () => {
    const q = compileQuestion([
      { id: 'a', text: 'Luis Suárez', aliases: ['Suárez'] },
      { id: 'b', text: 'Denis Suárez', aliases: ['Suárez'] },
    ]);
    const r = matchAnswer(q, 'suarez');
    expect(r.ok).toBe(false);
    expect(matchAnswer(q, 'luis suarez').ok).toBe(true);
  });
});

describe('formas sin artículo', () => {
  it('un señuelo explícito le gana a una forma sin artículo', () => {
    const q = compileQuestion(
      [
        { id: 'el-nacional', text: 'El Nacional' },
        { id: 'atletico-nacional', text: 'Atlético Nacional' },
        { id: 'olimpia', text: 'Olimpia' },
      ],
      ['Nacional'],
    );
    expect(matchAnswer(q, 'Nacional').ok).toBe(false);
    expect(matchAnswer(q, 'El Nacional')).toMatchObject({ ok: true, answerId: 'el-nacional' });
    expect(matchAnswer(q, 'atletico nacional')).toMatchObject({ ok: true, answerId: 'atletico-nacional' });
  });

  it('una respuesta completa le gana a otra que solo coincide sin artículo', () => {
    const q = compileQuestion([
      { id: 'la-paz', text: 'La Paz' },
      { id: 'paz', text: 'Paz' },
    ]);
    expect(matchAnswer(q, 'paz')).toMatchObject({ ok: true, answerId: 'paz' });
    expect(matchAnswer(q, 'La Paz')).toMatchObject({ ok: true, answerId: 'la-paz' });
  });

  it('sin choque, el artículo es opcional', () => {
    const q = compileQuestion([{ id: 'el-cairo', text: 'El Cairo' }]);
    expect(matchAnswer(q, 'Cairo')).toMatchObject({ ok: true, answerId: 'el-cairo' });
  });
});

describe('palabras reales no se "corrigen" a otra respuesta', () => {
  const known = new Set(['perro', 'tierra', 'maria', 'nada', 'pero', 'todos', 'tijeras', 'puerro', 'chile']);
  const q = compileQuestion(
    [
      { id: 'cerro', text: 'Cerro' },
      { id: 'sierra', text: 'Sierra' },
      { id: 'magia', text: 'Magia' },
      { id: 'nadal', text: 'Rafael Nadal', aliases: ['Nadal'] },
      { id: 'perro', text: 'Perro' },
      { id: 'tijera', text: 'Tijera' },
      { id: 'merino', text: 'Oveja merino', aliases: ['Merino'] },
      { id: 'vallarta', text: 'Puerto Vallarta' },
      { id: 'la', text: 'Los Ángeles', aliases: ['LA'] },
      { id: 'uno', text: '1', aliases: ['Uno', 'Un'] },
      { id: 'chicle', text: 'Chicle' },
      { id: 'guadalajara', text: 'Guadalajara' },
    ],
    [],
    known,
  );
  const m = (raw: string) => {
    const r = matchAnswer(q, raw);
    return r.ok ? r.answerId : null;
  };

  it('otra palabra real cerca de una respuesta: no vale', () => {
    expect(m('perro largo')).toBeNull();
    expect(m('tierra')).toBeNull(); // ≠ Sierra
    expect(m('maria')).toBeNull(); // ≠ Magia
    expect(m('nada')).toBeNull(); // ≠ Nadal
    expect(m('chile')).toBeNull(); // ≠ Chicle
  });

  it('una palabra que existe tal cual en la lista sí vale', () => {
    expect(m('perro')).toBe('perro');
    expect(m('Cerro')).toBe('cerro');
  });

  it('plural/singular y letra doble: se aceptan aunque sean palabras reales', () => {
    expect(m('tijeras')).toBe('tijera');
    expect(m('pero')).toBe('perro');
  });

  it('errores de tipeo que no forman otra palabra: se siguen aceptando', () => {
    expect(m('guadalajra')).toBe('guadalajara');
    expect(m('sierrra')).toBe('sierra');
    expect(m('magai')).toBe('magia');
  });

  it('si una palabra coincide, el error en la otra es de tipeo', () => {
    expect(m('puerro vallarta')).toBe('vallarta');
  });

  it('partir en más palabras no es un error de tipeo', () => {
    expect(m('me rindo')).toBeNull(); // ≠ Merino
  });

  it('los alias de relleno no valen solos', () => {
    expect(m('la')).toBeNull();
    expect(m('un')).toBeNull();
    expect(m('LA')).toBeNull();
    expect(m('uno')).toBe('uno');
    expect(m('Los Angeles')).toBe('la');
  });
});

describe('respuestas del fondo', () => {
  const espana = compileQuestion([
    { id: 'barcelona', text: 'Barcelona' },
    { id: 'madrid', text: 'Madrid' },
    { id: 'torremolinos', text: 'Torremolinos' },
    { id: 'villanueva-de-la-serena', text: 'Villanueva de la Serena', fondo: true },
    { id: 'barcena', text: 'Bárcena', fondo: true },
    { id: 'pinto', text: 'Pinto', fondo: true },
    { id: 'torrelodones', text: 'Torrelodones', fondo: true },
    { id: 'torremolinas', text: 'Torremolinas', fondo: true },
    { id: 'castellanos', text: 'Castellanos', fondo: true },
    { id: 'castellanas', text: 'Castellanas', fondo: true },
  ]);
  const m = (s: string) => {
    const r = matchAnswer(espana, s);
    return r.ok ? `${r.answerId}:${r.kind}` : r.reason;
  };

  it('valen escritas tal cual (sin tildes ni mayúsculas también)', () => {
    expect(m('Pinto')).toBe('pinto:exact');
    expect(m('barcena')).toBe('barcena:exact');
    expect(m('villanueva de la serena')).toBe('villanueva-de-la-serena:exact');
    expect(m('Torremolinas')).toBe('torremolinas:exact');
  });

  it('hasta 9 letras no se corrigen; desde 10, con un solo error', () => {
    expect(m('Pintoo')).toBe('nomatch');
    expect(m('Barcenna')).toBe('nomatch');
    expect(m('Villanueva de la Serna')).toBe('villanueva-de-la-serena:fuzzy');
    expect(m('Torrelodnes')).toBe('torrelodones:fuzzy');
    expect(m('Torrlodnes')).toBe('nomatch');
  });

  it('en un empate le gana la de la lista principal', () => {
    // "torremolinus" queda a un error de Torremolinos (principal) y de Torremolinas (fondo).
    expect(m('Torremolinus')).toBe('torremolinos:fuzzy');
    expect(m('Barcelna')).toBe('barcelona:fuzzy');
  });

  it('dos del fondo igual de cerca: no se elige ninguna', () => {
    expect(m('Castellanus')).toBe('ambiguous');
  });

  it('sin el artículo no valen si queda una palabra común sola', () => {
    const known = buildKnownWords([{ answers: [{ text: 'Cruz del Sur' }, { text: 'Bosque' }] }]);
    const q = compileQuestion(
      [
        { id: 'la-cruz', text: 'La Cruz', fondo: true },
        { id: 'el-bosque', text: 'El Bosque', fondo: true },
        { id: 'la-paloma', text: 'La Paloma', fondo: true },
      ],
      [],
      known,
    );
    const r = (s: string) => {
      const x = matchAnswer(q, s);
      return x.ok ? x.answerId : x.reason;
    };
    expect(r('cruz')).toBe('nomatch');
    expect(r('bosque')).toBe('nomatch');
    expect(r('La Cruz')).toBe('la-cruz');
    expect(r('el bosque')).toBe('el-bosque');
    // "paloma" no es una palabra de la lista principal: ahí el artículo sí puede faltar
    expect(r('Paloma')).toBe('la-paloma');
  });

  it('no cuentan como palabras conocidas', () => {
    const known = buildKnownWords([{ answers: [{ text: 'Barcelona' }, { text: 'Torrelodones', fondo: true }] }]);
    expect(known.has('barcelona')).toBe(true);
    expect(known.has('torrelodones')).toBe(false);
  });
});
