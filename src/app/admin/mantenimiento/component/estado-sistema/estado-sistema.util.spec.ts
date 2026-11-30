import { faltanObligatorias, filasCapacidades, filasProtecciones, leerEstado, nombreCapacidad, scriptsPendientes } from './estado-sistema.util';

const crudo = {
  fecha: '2026-11-25T10:00:00Z',
  completo: false,
  capacidades: [
    { capacidad: 'arqueo', presente: true, faltan: [], efecto_si_falta: 'no hay arqueo', script: 'sql/fase11.sql' },
    { capacidad: 'bitacora', presente: false, faltan: ['bitacora_acciones'], efecto_si_falta: 'la bitácora no guarda nada', script: 'sql/fase19.sql' },
    { capacidad: 'ventaCosto', presente: false, faltan: ['detalle_venta.costo_unitario'], efecto_si_falta: 'sin costo', script: 'sql/fase19.sql' },
    { capacidad: 'nueva', presente: false, faltan: [], efecto_si_falta: 'x', script: 'sql/fase2.sql' },
  ],
  restricciones: [{ nombre: 'ck_stock', tabla: 'inventario', presente: false, efecto_si_falta: 'stock negativo', script: 'doc/a.sql' }],
  indices_unicos: [{ nombre: 'uq_productos_sku', tabla: 'productos', presente: false, invalido: false, obligatorio: false, efecto_si_falta: 'sku repetido', script: 'sql/b.sql' }],
};

describe('estado-sistema.util', () => {
  const estado = leerEstado(crudo)!;

  it('rechaza una respuesta que no es el estado', () => {
    expect(leerEstado([])).toBeNull();
    expect(leerEstado(null)).toBeNull();
  });

  it('T02: lee los pedidos cobrados sin venta; si el servidor no los envía, quedan en null', () => {
    expect(estado.operacion).toEqual({ pedidos_pagados_sin_venta: null, pedidos_pagados_sin_venta_antiguos: null });
    expect(leerEstado({ ...crudo, operacion: { pedidos_pagados_sin_venta: 4, pedidos_pagados_sin_venta_antiguos: 1 } })!.operacion)
      .toEqual({ pedidos_pagados_sin_venta: 4, pedidos_pagados_sin_venta_antiguos: 1 });
    expect(leerEstado({ ...crudo, operacion: { pedidos_pagados_sin_venta: null, pedidos_pagados_sin_venta_antiguos: 'x' } })!.operacion)
      .toEqual({ pedidos_pagados_sin_venta: null, pedidos_pagados_sin_venta_antiguos: null });
  });

  it('pone lo que falta primero, con su nombre legible y lo que se degrada', () => {
    const filas = filasCapacidades(estado);
    expect(filas.map((f) => f.presente)).toEqual([false, false, false, true]);
    expect(filas[0]).toMatchObject({ nombre: 'Actividad (bitácora)', efecto: 'La bitácora no guarda nada', detalle: 'Falta: bitacora_acciones' });
    expect(nombreCapacidad('desconocida')).toBe('desconocida');
    expect(faltanObligatorias(filas)).toBe(3);
  });

  it('lo opcional que falta no cuenta como pendiente', () => {
    const filas = filasProtecciones(estado);
    expect(filas.map((f) => f.obligatorio)).toEqual([true, false]);
    expect(faltanObligatorias(filas)).toBe(1);
    expect(scriptsPendientes(filas)).toEqual([{ script: 'doc/a.sql', cuantas: 1 }]);
  });

  it('agrupa los scripts pendientes en orden de fase', () => {
    expect(scriptsPendientes(filasCapacidades(estado))).toEqual([
      { script: 'sql/fase2.sql', cuantas: 1 },
      { script: 'sql/fase19.sql', cuantas: 2 },
    ]);
  });
});
