import { avisoCreado, claveCrearOtro, leerCrearOtro, modeloParaOtro } from './crear-otro.util';

describe('modeloParaOtro', () => {
  const VACIO = { nombre: '', descripcion: '', id_sucursal: null as number | null, etiquetas: [] as string[] };

  it('limpia lo propio y conserva lo que se repite', () => {
    const actual = { nombre: 'Trastienda', descripcion: 'Piso 2', id_sucursal: 3, etiquetas: ['a'] };
    expect(modeloParaOtro(actual, VACIO, ['id_sucursal'])).toEqual({ nombre: '', descripcion: '', id_sucursal: 3, etiquetas: [] });
  });

  it('sin nada que conservar devuelve el vacío', () => {
    expect(modeloParaOtro({ ...VACIO, nombre: 'x' }, VACIO)).toEqual(VACIO);
  });

  it('devuelve objetos nuevos: ni el vacío ni las listas conservadas se comparten', () => {
    const actual = { ...VACIO, etiquetas: ['a'] };
    const otro = modeloParaOtro(actual, VACIO, ['etiquetas']);
    expect(otro).not.toBe(VACIO);
    expect(otro.etiquetas).not.toBe(actual.etiquetas);
    otro.etiquetas.push('b');
    expect(actual.etiquetas).toEqual(['a']);
  });
});

describe('casilla recordada', () => {
  it('clave por ficha', () => {
    expect(claveCrearOtro('marcas')).toBe('ficha_crear_otro:marcas');
    expect(claveCrearOtro('  ')).toBe('ficha_crear_otro:ficha');
  });
  it('apagada por defecto; solo true la enciende', () => {
    expect(leerCrearOtro(undefined)).toBe(false);
    expect(leerCrearOtro([])).toBe(false);
    expect(leerCrearOtro([false])).toBe(false);
    expect(leerCrearOtro(['true'])).toBe(false);
    expect(leerCrearOtro([true])).toBe(true);
  });
  it('aviso breve', () => {
    expect(avisoCreado('Truper', 'la siguiente marca')).toBe('Se creó «Truper». Puede registrar la siguiente marca.');
    expect(avisoCreado('')).toBe('Registro creado. Puede registrar el siguiente.');
  });
});
