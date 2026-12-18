import { describe, expect, it } from 'vitest';
import { compact, normalize, slugify, stripArticle } from '@/lib/normalize';

describe('normalize', () => {
  it('pasa a minúsculas y saca tildes', () => {
    expect(normalize('Perú')).toBe('peru');
    expect(normalize('ÁFRICA')).toBe('africa');
    expect(normalize('Pingüino')).toBe('pinguino');
  });

  it('convierte ñ y ç en letras simples', () => {
    expect(normalize('Ñandú')).toBe('nandu');
    expect(normalize('España')).toBe('espana');
    expect(normalize('Curaçao')).toBe('curacao');
  });

  it('colapsa y recorta espacios', () => {
    expect(normalize('   Costa    de   Marfil  ')).toBe('costa de marfil');
    expect(normalize('\tNueva\nZelanda')).toBe('nueva zelanda');
  });

  it('saca apóstrofes y signos', () => {
    expect(normalize("McDonald's")).toBe('mcdonalds');
    expect(normalize('O’Higgins')).toBe('ohiggins');
    expect(normalize('Guinea-Bisáu')).toBe('guinea bisau');
    expect(normalize('¡¿Uruguay?!')).toBe('uruguay');
    expect(normalize('EE.UU.')).toBe('ee uu');
  });

  it('cambia & por y', () => {
    expect(normalize('Trinidad & Tobago')).toBe('trinidad y tobago');
  });

  it('distingue C, C++ y C#', () => {
    expect(normalize('C')).toBe('c');
    expect(normalize('C++')).toBe('c plus plus');
    expect(normalize('c#')).toBe('c sharp');
    expect(normalize('C')).not.toBe(normalize('C++'));
  });

  it('maneja letras especiales', () => {
    expect(normalize('Øresund')).toBe('oresund');
    expect(normalize('Straße')).toBe('strasse');
  });

  it('conserva números', () => {
    expect(normalize('Toy Story 2')).toBe('toy story 2');
    expect(normalize('4x4')).toBe('4x4');
  });

  it('devuelve vacío para texto sin letras', () => {
    expect(normalize('')).toBe('');
    expect(normalize('   ')).toBe('');
    expect(normalize('¿?¡!...')).toBe('');
  });
});

describe('stripArticle / compact / slugify', () => {
  it('saca el artículo inicial', () => {
    expect(stripArticle('la paz')).toBe('paz');
    expect(stripArticle('los angeles')).toBe('angeles');
    expect(stripArticle('the beatles')).toBe('beatles');
  });

  it('no deja palabras de menos de 3 letras', () => {
    expect(stripArticle('el oz')).toBe('el oz');
  });

  it('no toca palabras que empiezan como un artículo', () => {
    expect(stripArticle('lasaña')).toBe('lasaña');
    expect(stripArticle('elefante')).toBe('elefante');
  });

  it('compacta espacios', () => {
    expect(compact('nueva zelanda')).toBe('nuevazelanda');
  });

  it('genera slugs estables', () => {
    expect(slugify('Costa de Marfil')).toBe('costa-de-marfil');
    expect(slugify('Sudáfrica')).toBe('sudafrica');
  });
});
