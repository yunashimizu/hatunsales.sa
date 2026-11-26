import {
  limitarPosicion,
  posicionDePuntero,
  proporcionDeMarco,
  recorteDeOriginal,
  textoDePosicion,
} from './comparador-foto.util';

describe('comparador de fotos', () => {
  it('limita la posición a 0–100; lo que no es número queda al medio', () => {
    expect([-5, 0, 33.4, 100, 140].map(limitarPosicion)).toEqual([0, 0, 33, 100, 100]);
    expect(limitarPosicion('70')).toBe(70);
    expect(limitarPosicion('')).toBe(50);
    expect(limitarPosicion(undefined)).toBe(50);
    expect(limitarPosicion(NaN)).toBe(50);
  });

  it('convierte el puntero en porcentaje del marco, también fuera de él', () => {
    expect(posicionDePuntero(150, 100, 200)).toBe(25);
    expect(posicionDePuntero(50, 100, 200)).toBe(0);
    expect(posicionDePuntero(900, 100, 200)).toBe(100);
    expect(posicionDePuntero(10, 0, 0)).toBe(50);
  });

  it('recorta la original desde la derecha', () => {
    expect(recorteDeOriginal(30)).toBe('inset(0 70% 0 0)');
    expect(recorteDeOriginal(100)).toBe('inset(0 0% 0 0)');
  });

  it('lo dice en palabras', () => {
    expect(textoDePosicion(30)).toBe('30 % original, 70 % mejorada');
  });

  it('la forma del marco sigue a la foto, con topes', () => {
    expect(proporcionDeMarco(1200, 900)).toBeCloseTo(1.333, 3);
    expect(proporcionDeMarco(4000, 500)).toBe(1.6);
    expect(proporcionDeMarco(500, 4000)).toBe(0.8);
    expect(proporcionDeMarco(null, 10)).toBe(1);
  });
});
