import { BorradorTicket, EDAD_MAXIMA_BORRADOR_MS, borrarBorrador, guardarBorrador, leerBorrador } from './borrador-ticket';

describe('borrador del ticket', () => {
  const linea = (extra: Record<string, unknown> = {}) => ({
    id_producto: 1, descripcion: 'CEMENTO', sku: 'CEM', unidad_medida: 'NIU',
    cantidad: 2, precio_unitario: 10, descuento: 0, stock_disponible: 8, ...extra,
  });
  const borrador = (extra: Partial<BorradorTicket> = {}): BorradorTicket => ({
    v: 1,
    id_usuario: 5,
    guardado: new Date().toISOString(),
    id_almacen: 2,
    lineas: [linea() as any],
    receptor: null,
    tipo: 2,
    observaciones: 'entrega mañana',
    correo: '',
    cotizacion: null,
    clave: 'pos-abc',
    cobro_en_curso: false,
    ...extra,
  });
  const clave = (id: number) => `hs.pos.borrador.${id}`;

  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('guarda y lee el mismo ticket', () => {
    expect(guardarBorrador(borrador())).toBe(true);

    const leido = leerBorrador(5);

    expect(leido).not.toBeNull();
    expect(leido!.lineas).toHaveLength(1);
    expect(leido).toMatchObject({ id_almacen: 2, tipo: 2, observaciones: 'entrega mañana', clave: 'pos-abc', cobro_en_curso: false });
    expect(leido!.lineas[0]).toMatchObject({ id_producto: 1, cantidad: 2, precio_unitario: 10, stock_disponible: 8 });
  });

  it('otro usuario del mismo equipo no ve el ticket', () => {
    guardarBorrador(borrador());

    expect(leerBorrador(6)).toBeNull();
    // Y no se lo lleva por delante: el de su dueño sigue ahí.
    expect(localStorage.getItem(clave(5))).not.toBeNull();
    expect(leerBorrador(5)).not.toBeNull();
  });

  it('una entrada guardada a nombre de otro usuario se descarta', () => {
    localStorage.setItem(clave(5), JSON.stringify(borrador({ id_usuario: 9 })));

    expect(leerBorrador(5)).toBeNull();
    expect(localStorage.getItem(clave(5))).toBeNull();
  });

  it('un borrador vencido (más de 7 días) se borra', () => {
    const ahora = Date.now();
    guardarBorrador(borrador({ guardado: new Date(ahora - EDAD_MAXIMA_BORRADOR_MS - 60_000).toISOString() }));

    expect(leerBorrador(5, ahora)).toBeNull();
    expect(localStorage.getItem(clave(5))).toBeNull();
  });

  it('uno de ayer sigue vigente', () => {
    const ahora = Date.now();
    guardarBorrador(borrador({ guardado: new Date(ahora - 24 * 60 * 60 * 1000).toISOString() }));

    expect(leerBorrador(5, ahora)).not.toBeNull();
  });

  it('JSON corrupto o de otra forma da null y se limpia', () => {
    localStorage.setItem(clave(5), '{no es json');
    expect(leerBorrador(5)).toBeNull();
    expect(localStorage.getItem(clave(5))).toBeNull();

    localStorage.setItem(clave(5), JSON.stringify([1, 2, 3]));
    expect(leerBorrador(5)).toBeNull();

    localStorage.setItem(clave(5), JSON.stringify({ ...borrador(), v: 2 }));
    expect(leerBorrador(5)).toBeNull();

    localStorage.setItem(clave(5), JSON.stringify({ ...borrador(), clave: '' }));
    expect(leerBorrador(5)).toBeNull();
  });

  it('descarta las líneas inválidas y conserva las buenas', () => {
    localStorage.setItem(clave(5), JSON.stringify(borrador({
      lineas: [
        linea({ id_producto: 1 }),
        linea({ id_producto: 0 }),
        linea({ id_producto: 3, cantidad: 0 }),
        linea({ id_producto: 4, cantidad: 'dos' }),
        linea({ id_producto: 5, precio_unitario: -1 }),
        linea({ id_producto: 6, precio_unitario: null }),
        linea({ id_producto: 7, descripcion: 99 }),
        linea({ id_producto: 8, cantidad: Number.POSITIVE_INFINITY }),
        null as any,
        linea({ id_producto: 9, precio_unitario: 0, cantidad: 0.5 }),
      ] as any,
    })));

    const leido = leerBorrador(5);

    expect(leido!.lineas.map((l) => l.id_producto)).toEqual([1, 9]);
  });

  it('una línea guardada con permite_fraccion: true y decimales_cantidad: 2 los conserva al leerla', () => {
    guardarBorrador(borrador({ lineas: [linea({ cantidad: 2.5, permite_fraccion: true, decimales_cantidad: 2 }) as any] }));

    const leido = leerBorrador(5);

    expect(leido!.lineas[0]).toMatchObject({ cantidad: 2.5, permite_fraccion: true, decimales_cantidad: 2 });
  });

  it('sin esos campos, la línea leída no los trae', () => {
    guardarBorrador(borrador({
      lineas: [linea() as any, linea({ id_producto: 2, permite_fraccion: 'true', decimales_cantidad: 7 }) as any],
    }));

    const leido = leerBorrador(5);

    expect(leido!.lineas).toHaveLength(2);
    for (const l of leido!.lineas) {
      expect(l).not.toHaveProperty('permite_fraccion');
      expect(l).not.toHaveProperty('decimales_cantidad');
    }
  });

  it('si no queda ninguna línea válida, no hay borrador y se borra la entrada', () => {
    localStorage.setItem(clave(5), JSON.stringify(borrador({ lineas: [linea({ cantidad: -1 }) as any] })));

    expect(leerBorrador(5)).toBeNull();
    expect(localStorage.getItem(clave(5))).toBeNull();
  });

  it('borrarBorrador quita la entrada', () => {
    guardarBorrador(borrador());
    borrarBorrador(5);
    expect(localStorage.getItem(clave(5))).toBeNull();
  });

  it('sin usuario (id 0) no guarda ni lee', () => {
    expect(guardarBorrador(borrador({ id_usuario: 0 }))).toBe(false);
    expect(leerBorrador(0)).toBeNull();
  });

  it('sin almacenamiento disponible nunca lanza', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('bloqueado'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('lleno'); });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('bloqueado'); });

    expect(() => guardarBorrador(borrador())).not.toThrow();
    expect(guardarBorrador(borrador())).toBe(false);
    expect(() => leerBorrador(5)).not.toThrow();
    expect(leerBorrador(5)).toBeNull();
    expect(() => borrarBorrador(5)).not.toThrow();
  });
});
