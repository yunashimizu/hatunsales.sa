import {
  FILTRO_VACIO, detalleDeRegistro, errorDeFiltro, fechaHoraLima, hayFiltro, leerPagina, parametrosActividad, textoSobre, textoValor, tonoAccion,
} from './actividad.util';

describe('actividad.util', () => {
  it('solo manda los filtros con valor y el cursor', () => {
    expect(parametrosActividad(FILTRO_VACIO)).toEqual({ limite: '50' });
    expect(parametrosActividad({ desde: '2026-11-01', hasta: '', id_usuario: 7, accion: 'venta.anulada' }, 90)).toEqual({
      limite: '50', desde: '2026-11-01', id_usuario: '7', accion: 'venta.anulada', antes_de: '90',
    });
    expect(hayFiltro(FILTRO_VACIO)).toBe(false);
    expect(hayFiltro({ ...FILTRO_VACIO, id_usuario: 2 })).toBe(true);
  });

  it('rechaza un rango al revés', () => {
    expect(errorDeFiltro({ ...FILTRO_VACIO, desde: '2026-11-02', hasta: '2026-11-01' })).toContain('posterior');
    expect(errorDeFiltro({ ...FILTRO_VACIO, desde: '2026-11-01', hasta: '2026-11-01' })).toBe('');
  });

  it('lee la respuesta sin romperse con formas raras', () => {
    expect(leerPagina(null)).toEqual({ registros: [], siguiente: null, disponible: true });
    expect(leerPagina({ registros: [], siguiente: null, disponible: false }).disponible).toBe(false);
  });

  it('muestra la hora de Lima (UTC−5) y no se rompe con una fecha mala', () => {
    expect(fechaHoraLima('2026-11-26T02:05:00.000Z')).toBe('25/11/2026 21:05');
    expect(fechaHoraLima('nada')).toBe('—');
  });

  it('un cambio de precio: nombre como contexto y solo lo que cambió', () => {
    expect(detalleDeRegistro({
      antes: { nombre: 'Martillo', precio_venta: 100, precio_compra: 50, descuento: 0 },
      despues: { nombre: 'Martillo', precio_venta: 90, precio_compra: 50, descuento: 0 },
    })).toEqual(['Producto: Martillo', 'Precio de venta: S/ 100.00 → S/ 90.00']);
  });

  it('una rebaja anotada: dinero, porcentaje y sin identificadores internos', () => {
    expect(detalleDeRegistro({
      antes: null,
      despues: { id_producto: 9, descripcion: 'Clavo', cantidad: 2, precio_referencia: 10, precio_cobrado: 7, rebaja_pct: 30, modo: 'registrar' },
    })).toEqual(['Producto: Clavo', 'Cantidad: 2', 'Precio de catálogo: S/ 10.00', 'Cobrado: S/ 7.00', 'Rebaja: 30 %', 'Modo: registrar']);
  });

  it('las líneas de una autorización salen una por una', () => {
    const l = detalleDeRegistro({ antes: null, despues: { lineas: [{ id_producto: 1, descripcion: 'Broca', cantidad: 3, precio_cobrado: 5, sobre_tope: true, bajo_costo: false }] } });
    expect(l).toEqual(['3 × Broca (Cobrado: S/ 5.00, Sobre el tope: Sí)']);
  });

  it('los locales asignados se leen por su nombre', () => {
    const sucursales = new Map([[1, 'Lurín'], [2, 'Pachacámac']]);
    expect(detalleDeRegistro({ antes: { id_sucursales: [] }, despues: { id_sucursales: [2, 9] } }, { sucursales }))
      .toEqual(['Locales: Sin restricción → Pachacámac, local 9']);
  });

  it('valores sueltos', () => {
    expect(textoValor('arqueo_ciego', false)).toBe('No');
    expect(textoValor('monto', null)).toBe('—');
    expect(textoValor('efecto', 'anular_venta')).toBe('anular venta');
    expect(textoSobre('apertura_caja', 4)).toBe('Turno de caja #4');
    expect(textoSobre('configuracion', null)).toBe('Configuración');
    expect(textoSobre(null, null)).toBe('—');
  });

  it('el rojo queda solo para eliminar y anular', () => {
    expect(tonoAccion('venta.anulada')).toBe('peligro');
    expect(tonoAccion('producto.eliminado')).toBe('peligro');
    expect(tonoAccion('venta.rebaja_sobre_tope')).toBe('aviso');
    expect(tonoAccion('configuracion.control_caja')).toBe('neutra');
  });
});
