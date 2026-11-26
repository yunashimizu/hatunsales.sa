import { FilaVendedor, agruparVentas, leerReporteVendedor } from './ventas-vendedor.util';

const fila = (extra: Partial<FilaVendedor>): FilaVendedor => ({
  id_usuario: 1, vendedor: 'Ana', canal: 'mostrador', id_sucursal: 1, local: 'Lurín', ventas: 1, total: 10.1, descuentos: 0,
  rebajas_sobre_tope: 0, rebajas_monto: 0, anuladas: 0, total_anulado: 0, ticket_promedio: 10.1, ...extra,
});

const filas = [
  fila({}),
  fila({ id_sucursal: 2, local: 'Pachacámac', ventas: 2, total: 20.2, rebajas_monto: 0.1 }),
  fila({ id_usuario: 2, vendedor: 'Beto', ventas: 1, total: 50, anuladas: 1, total_anulado: 7 }),
  fila({ id_usuario: null, vendedor: 'Tienda web', canal: 'tienda', ventas: 0, total: 0, anuladas: 1 }),
];

describe('ventas-vendedor.util', () => {
  it('por local suma en céntimos (sin errores de coma flotante) y recalcula el ticket', () => {
    const r = agruparVentas(filas, 'local');
    expect(r.map((f) => [f.local, f.ventas, f.total])).toEqual([['Lurín', 2, 60.1], ['Pachacámac', 2, 20.2]]);
    expect(r[0].ticket_promedio).toBe(30.05);
    expect(r[0].anuladas).toBe(2);
  });

  it('por vendedor junta sus locales; la tienda web queda aparte', () => {
    const r = agruparVentas(filas, 'vendedor');
    expect(r.map((f) => f.vendedor)).toEqual(['Beto', 'Ana', 'Tienda web']);
    expect(r[1].total).toBe(30.3);
    expect(r[2].ticket_promedio).toBe(0);
  });

  it('el detalle conserva una fila por vendedor y local', () => {
    expect(agruparVentas(filas, 'detalle')).toHaveLength(4);
  });

  it('rechaza una respuesta que no es el reporte', () => {
    expect(leerReporteVendedor([])).toBeNull();
    expect(leerReporteVendedor({ filas: [], totales: {} })).not.toBeNull();
  });
});
