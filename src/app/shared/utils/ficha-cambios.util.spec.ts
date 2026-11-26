import { hayCambios, instantanea } from './ficha-cambios.util';

describe('ficha-cambios.util', () => {
  it('el mismo modelo no tiene cambios', () => {
    const m = { nombre: 'Truper', logo_url: '', activo: true };
    expect(hayCambios(instantanea(m), { ...m })).toBe(false);
  });

  it('escribir un carácter es un cambio; borrarlo lo deshace', () => {
    const h = instantanea({ nombre: '' });
    expect(hayCambios(h, { nombre: 'T' })).toBe(true);
    expect(hayCambios(h, { nombre: '' })).toBe(false);
  });

  it('espacios en los extremos, vacío, null y undefined no cuentan', () => {
    const h = instantanea({ nombre: 'Truper', ruc: '', telefono: null });
    expect(hayCambios(h, { nombre: '  Truper ', ruc: undefined, telefono: '' })).toBe(false);
    expect(hayCambios(h, { nombre: 'Truper' })).toBe(false); // clave ausente = vacía
  });

  it('el orden de las claves no importa', () => {
    expect(instantanea({ a: 1, b: 'x' })).toBe(instantanea({ b: 'x', a: 1 }));
  });

  it('números, booleanos y listas sí cuentan', () => {
    const h = instantanea({ id_sucursal: 1, activo: true, etiquetas: ['a'] });
    expect(hayCambios(h, { id_sucursal: 2, activo: true, etiquetas: ['a'] })).toBe(true);
    expect(hayCambios(h, { id_sucursal: 1, activo: false, etiquetas: ['a'] })).toBe(true);
    expect(hayCambios(h, { id_sucursal: 1, activo: true, etiquetas: ['a', 'b'] })).toBe(true);
    expect(hayCambios(h, { id_sucursal: 1, activo: true, etiquetas: ['a'] })).toBe(false);
  });

  it('el número 0 no es vacío (no se confunde con null)', () => {
    expect(hayCambios(instantanea({ stock: null }), { stock: 0 })).toBe(true);
  });

  it('objetos anidados y fechas', () => {
    const h = instantanea({ a: { b: 'x', c: '' }, f: new Date('2026-11-25T00:00:00Z') });
    expect(hayCambios(h, { a: { b: 'x' }, f: new Date('2026-11-25T00:00:00Z') })).toBe(false);
    expect(hayCambios(h, { a: { b: 'y' }, f: new Date('2026-11-25T00:00:00Z') })).toBe(true);
  });

  it('sin huella inicial nunca hay cambios', () => {
    expect(hayCambios(null, { nombre: 'x' })).toBe(false);
    expect(hayCambios(undefined, { nombre: 'x' })).toBe(false);
  });

  it('una referencia circular no revienta', () => {
    const a: any = { nombre: 'x' };
    a.yo = a;
    expect(() => instantanea(a)).not.toThrow();
  });
});
