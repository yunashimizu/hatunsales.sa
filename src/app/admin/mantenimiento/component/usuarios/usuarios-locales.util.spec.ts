import { admiteLocales, alternarLocal, asignacionesPorUsuario, leerSucursales, textoLocales } from './usuarios-locales.util';

describe('usuarios-locales.util', () => {
  it('solo el personal se asigna a locales', () => {
    expect(['vendedor', 'Caja', 'consulta'].every(admiteLocales)).toBe(true);
    expect(admiteLocales('admin')).toBe(false);
    expect(admiteLocales('cliente')).toBe(false);
  });

  it('sin asignación el usuario conserva todos los locales', () => {
    expect(textoLocales('vendedor', undefined)).toBe('Todos');
    expect(textoLocales('admin', [{ id_sucursal: 1, nombre: 'Lurín' }])).toBe('Todos (administrador)');
    expect(textoLocales('caja', [{ id_sucursal: 1, nombre: 'Lurín' }, { id_sucursal: 2, nombre: 'Sur' }])).toBe('Lurín, Sur');
  });

  it('agrupa las asignaciones por usuario', () => {
    const m = asignacionesPorUsuario([{ id_usuario: 3, id_sucursal: 1, nombre: 'Lurín' }, { id_usuario: 3, id_sucursal: 2, nombre: '' }]);
    expect(m.get(3)).toEqual([{ id_sucursal: 1, nombre: 'Lurín' }, { id_sucursal: 2, nombre: 'Local 2' }]);
    expect(asignacionesPorUsuario(null).size).toBe(0);
  });

  it('marca y desmarca sin repetir', () => {
    expect(alternarLocal([2], 1, true)).toEqual([1, 2]);
    expect(alternarLocal([1, 2], 2, true)).toEqual([1, 2]);
    expect(alternarLocal([1, 2], 1, false)).toEqual([2]);
  });

  it('descarta sucursales sin id', () => {
    expect(leerSucursales([{ id_sucursal: '2', nombre: 'Sur' }, { nombre: 'x' }])).toEqual([{ id_sucursal: 2, nombre: 'Sur' }]);
    expect(leerSucursales({})).toEqual([]);
  });
});
