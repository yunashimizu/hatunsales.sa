import { almacenInicial, conflictoGuiaRepetida, decidirEnter, formatearGuia, guiaConFormato, leerGuiaRepetida, ordenarPorRecientes } from './recepcion-ayuda.util';

describe('formatearGuia', () => {
  it('serie-número en mayúsculas', () => {
    expect(formatearGuia(' t001 123 ')).toBe('T001-123');
    expect(formatearGuia('eg01/00045')).toBe('EG01-00045');
    expect(formatearGuia('T001000123')).toBe('T001-000123');
    expect(formatearGuia('0001-55')).toBe('0001-55');
    expect(formatearGuia('t001-000123')).toBe('T001-000123');
  });
  it('lo que no encaja se deja (en mayúsculas)', () => {
    expect(formatearGuia('gr-001-000123')).toBe('GR-001-000123');
    expect(formatearGuia('12345')).toBe('12345');
    expect(formatearGuia('')).toBe('');
  });
  it('guiaConFormato', () => {
    expect(guiaConFormato('t001 9')).toBe(true);
    expect(guiaConFormato('guía 9')).toBe(false);
  });
});

describe('ordenarPorRecientes y almacenInicial', () => {
  const provs = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
  it('recientes primero, en su orden; el resto igual', () => {
    expect(ordenarPorRecientes(provs, [3, '1'], (p) => p.id).map((p) => p.id)).toEqual([3, 1, 2, 4]);
    expect(ordenarPorRecientes(provs, [], (p) => p.id).map((p) => p.id)).toEqual([1, 2, 3, 4]);
    expect(ordenarPorRecientes(null, [1], (p: any) => p.id)).toEqual([]);
  });
  it('el último almacén usado si sigue existiendo', () => {
    expect(almacenInicial(provs, [9, 2], (p) => p.id)).toBe(2);
    expect(almacenInicial(provs, [9], (p) => p.id)).toBe(1);
    expect(almacenInicial([], [1], (p: any) => p.id)).toBeNull();
  });
});

describe('decidirEnter', () => {
  it('el escáner gana; un nombre elige el primero', () => {
    expect(decidirEnter('7750000001000', true, 1)).toBe('escaner');
    expect(decidirEnter('cemento', false, 3)).toBe('elegir-primero');
    expect(decidirEnter('qwerty', false, 0)).toBe('sin-resultados');
    expect(decidirEnter('  ', false, 3)).toBe('nada');
  });
});

describe('guía repetida', () => {
  it('lee la respuesta del aviso', () => {
    expect(leerGuiaRepetida({ repetida: true, modo: 'bloquear', mensaje: 'Ya', recepcion_previa: { id_recepcion: 7 } }))
      .toEqual({ repetida: true, modo: 'bloquear', mensaje: 'Ya', idPrevia: 7 });
    expect(leerGuiaRepetida({ repetida: false, modo: 'avisar', mensaje: null })?.repetida).toBe(false);
  });
  it('un back viejo (otra forma, HTML, nada) no avisa', () => {
    expect(leerGuiaRepetida(null)).toBeNull();
    expect(leerGuiaRepetida('<html>')).toBeNull();
    expect(leerGuiaRepetida({ id_recepcion: 1 })).toBeNull();
  });
  it('reconoce el 409 confirmable', () => {
    const e = { status: 409, error: { codigo: 'RECEPCION_GUIA_REPETIDA', confirmable: true, message: 'Ya se registró', recepcion_previa: { id_recepcion: 4, fecha: '2026-11-20T10:00:00Z', almacen: 'Principal' } } };
    expect(conflictoGuiaRepetida(e)).toEqual({ mensaje: 'Ya se registró', idPrevia: 4, fecha: '2026-11-20', almacen: 'Principal' });
  });
  it('no confirmable u otro error → null', () => {
    expect(conflictoGuiaRepetida({ status: 409, error: { codigo: 'RECEPCION_GUIA_REPETIDA', confirmable: false } })).toBeNull();
    expect(conflictoGuiaRepetida({ status: 500, error: {} })).toBeNull();
    expect(conflictoGuiaRepetida(null)).toBeNull();
  });
});
