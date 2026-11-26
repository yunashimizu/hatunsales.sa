import {
  aCentimos, leerNumero, margenDe, margenValido, porcentaje, precioParaMargen, precioSugeridoRecepcion,
  recalcularPrecio, redondearADiez, redondearSoles, soles,
} from './precio-margen.util';

describe('números y céntimos', () => {
  it('lee lo que deja un input', () => {
    expect(leerNumero(12.5)).toBe(12.5);
    expect(leerNumero('12,5')).toBe(12.5);
    expect(leerNumero('')).toBeNaN();
    expect(leerNumero(null)).toBeNaN();
  });

  it('redondea sin el error de coma flotante', () => {
    expect(aCentimos(0.1 + 0.2)).toBe(30);
    expect(redondearSoles(1.005)).toBe(1.01);
    expect(redondearSoles(28.904999)).toBe(28.9);
    expect(redondearSoles(2.675)).toBe(2.68);
  });

  it('redondeo a S/ 0,10 siempre hacia arriba', () => {
    expect(redondearADiez(28.91)).toBe(29);
    expect(redondearADiez(28.9)).toBe(28.9);
    expect(redondearADiez(28.900000001)).toBe(28.9);
    expect(redondearADiez(0.01)).toBe(0.1);
  });
});

describe('margenDe', () => {
  it('margen sobre el precio final', () => {
    expect(margenDe(24.5, 28.9)).toBe(15.2);
    expect(margenDe(80, 100)).toBe(20);
  });

  it('descuenta el descuento de la ficha', () => {
    expect(margenDe(80, 110, 10)).toBe(20);
  });

  it('null sin costo o sin precio final', () => {
    expect(margenDe(0, 100)).toBeNull();
    expect(margenDe(80, '')).toBeNull();
    expect(margenDe(80, 10, 10)).toBeNull();
  });

  it('negativo si se vende con pérdida', () => {
    expect(margenDe(100, 80)).toBe(-25);
  });
});

describe('precioParaMargen', () => {
  it('saca el precio que deja ese margen', () => {
    expect(precioParaMargen(80, 20)).toBe(100);
    expect(precioParaMargen(24.5, 15)).toBe(28.82);
  });

  it('suma el descuento (que se resta al vender)', () => {
    expect(precioParaMargen(80, 20, 10)).toBe(110);
  });

  it('con redondeo a S/ 0,10', () => {
    expect(precioParaMargen(24.5, 15, 0, true)).toBe(28.9);
    expect(margenDe(24.5, precioParaMargen(24.5, 15, 0, true))!).toBeGreaterThanOrEqual(15);
  });

  it('null sin costo o con un margen imposible', () => {
    expect(precioParaMargen(0, 20)).toBeNull();
    expect(precioParaMargen(80, 100)).toBeNull();
    expect(precioParaMargen(80, '')).toBeNull();
    expect(margenValido(99.9)).toBe(true);
    expect(margenValido(-100)).toBe(false);
  });

  it('ida y vuelta: el margen del precio calculado es el pedido (al décimo)', () => {
    for (const [c, m] of [[3.3, 33.3], [12.75, 18], [0.45, 40], [199.99, 7.5]] as const) {
      expect(Math.abs(margenDe(c, precioParaMargen(c, m))! - m)).toBeLessThanOrEqual(0.1);
    }
  });
});

describe('recalcularPrecio (campos ligados, sin bucles)', () => {
  const base = { costo: 80, margen: null, precio: null, descuento: 0 };

  it('cambiar el margen recalcula el precio', () => {
    expect(recalcularPrecio('margen', { ...base, margen: 20 })).toEqual({ costo: 80, margen: 20, precio: 100, descuento: 0 });
  });

  it('cambiar el precio recalcula el margen', () => {
    expect(recalcularPrecio('precio', { ...base, precio: 100 }).margen).toBe(20);
  });

  it('cambiar el costo con margen escrito mueve el precio; sin margen, mueve el margen', () => {
    expect(recalcularPrecio('costo', { costo: 90, margen: 10, precio: 100, descuento: 0 }).precio).toBe(100);
    expect(recalcularPrecio('costo', { costo: 90, margen: 25, precio: 100, descuento: 0 }).precio).toBe(120);
    expect(recalcularPrecio('costo', { costo: 90, margen: null, precio: 100, descuento: 0 }).margen).toBe(10);
  });

  it('el descuento deja el precio y recalcula el margen', () => {
    const r = recalcularPrecio('descuento', { costo: 80, margen: 20, precio: 100, descuento: 10 });
    expect(r.precio).toBe(100);
    expect(r.margen).toBe(11.1);
  });

  it('el redondeo vuelve a sacar el precio desde el margen', () => {
    expect(recalcularPrecio('redondeo', { costo: 24.5, margen: 15, precio: 28.82, descuento: 0 }, true).precio).toBe(28.9);
  });

  it('si no se puede calcular, no borra nada', () => {
    const sinCosto = { costo: null, margen: 20, precio: 50, descuento: 0 };
    expect(recalcularPrecio('margen', sinCosto)).toEqual(sinCosto);
    expect(recalcularPrecio('precio', { costo: 0, margen: 20, precio: 50, descuento: 0 }).margen).toBe(20);
  });

  it('acepta textos con coma (lo que deja el input)', () => {
    expect(recalcularPrecio('margen', { costo: '80' as any, margen: '20' as any, precio: null, descuento: '' as any }).precio).toBe(100);
  });
});

describe('precioSugeridoRecepcion (D9: margen vigente)', () => {
  it('con el margen de hoy y el costo nuevo', () => {
    const s = precioSugeridoRecepcion(80, 90, 100);
    expect(s).toEqual({ margenActual: 20, precioSugerido: 112.5, precioActual: 100 });
  });

  it('respeta el descuento vigente', () => {
    const s = precioSugeridoRecepcion(80, 90, 110, 10);
    expect(s?.margenActual).toBe(20);
    expect(s?.precioSugerido).toBe(122.5);
  });

  it('nada si el costo no cambió o falta un dato', () => {
    expect(precioSugeridoRecepcion(80, 80, 100)).toBeNull();
    expect(precioSugeridoRecepcion(80, '80.00', 100)).toBeNull();
    expect(precioSugeridoRecepcion(0, 90, 100)).toBeNull();
    expect(precioSugeridoRecepcion(80, '', 100)).toBeNull();
    expect(precioSugeridoRecepcion(80, 90, 0)).toBeNull();
  });
});

describe('textos', () => {
  it('soles y porcentaje', () => {
    expect(soles(1234.5)).toBe('S/ 1,234.50');
    expect(soles(-2)).toBe('-S/ 2.00');
    expect(porcentaje(18)).toBe('18 %');
    expect(porcentaje(18.46)).toBe('18.5 %');
  });
});
