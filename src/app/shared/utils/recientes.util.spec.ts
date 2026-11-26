import { AlmacenTexto, MAX_RECIENTES, PREFIJO_RECIENTES, agregarReciente, crearRecientes } from './recientes.util';

describe('agregarReciente', () => {
  it('el más reciente va primero', () => {
    expect(agregarReciente(['a', 'b'], 'c')).toEqual(['c', 'a', 'b']);
  });

  it('sobre una lista vacía, nula o indefinida', () => {
    expect(agregarReciente([], 'a')).toEqual(['a']);
    expect(agregarReciente(null, 'a')).toEqual(['a']);
    expect(agregarReciente(undefined, 'a')).toEqual(['a']);
  });

  it('sin duplicados: lo que ya estaba pasa al frente', () => {
    expect(agregarReciente(['a', 'b', 'c'], 'c')).toEqual(['c', 'a', 'b']);
    expect(agregarReciente(['a', 'b', 'c'], 'a')).toEqual(['a', 'b', 'c']);
  });

  it('los textos se comparan sin mayúsculas ni espacios de los extremos, y se guarda la nueva escritura', () => {
    expect(agregarReciente(['abc-123', 'XYZ-987'], '  ABC-123 ')).toEqual(['ABC-123', 'XYZ-987']);
  });

  it('el máximo por defecto es 8 y descarta los más viejos', () => {
    let lista: string[] = [];
    for (let i = 1; i <= 12; i++) lista = agregarReciente(lista, `p${i}`);
    expect(MAX_RECIENTES).toBe(8);
    expect(lista).toHaveLength(8);
    expect(lista[0]).toBe('p12');
    expect(lista[7]).toBe('p5');
  });

  it('respeta el máximo que se le pase', () => {
    expect(agregarReciente(['a', 'b', 'c'], 'd', 2)).toEqual(['d', 'a']);
    expect(agregarReciente(['a', 'b'], 'c', 0)).toEqual([]);
    expect(agregarReciente(['a', 'b'], 'c', 2.9)).toEqual(['c', 'a']);
  });

  it('repetir uno que ya estaba en el último lugar no pierde ningún otro', () => {
    const ocho = ['1', '2', '3', '4', '5', '6', '7', '8'];
    expect(agregarReciente(ocho, '8')).toEqual(['8', '1', '2', '3', '4', '5', '6', '7']);
  });

  it('no recuerda vacíos: null, undefined, texto vacío o en blanco', () => {
    expect(agregarReciente(['a'], '')).toEqual(['a']);
    expect(agregarReciente(['a'], '   ')).toEqual(['a']);
    expect(agregarReciente(['a'], null as unknown as string)).toEqual(['a']);
    expect(agregarReciente(['a'], undefined as unknown as string)).toEqual(['a']);
  });

  it('con objetos, la clave decide quién es el mismo', () => {
    const lista = [{ id: 1, nombre: 'Aceros' }, { id: 2, nombre: 'Tubos' }];
    const resultado = agregarReciente(lista, { id: 2, nombre: 'Tubos SAC' }, 8, (p) => p.id);
    expect(resultado).toEqual([{ id: 2, nombre: 'Tubos SAC' }, { id: 1, nombre: 'Aceros' }]);
  });

  it('no modifica la lista original', () => {
    const original = ['a', 'b'];
    agregarReciente(original, 'c');
    expect(original).toEqual(['a', 'b']);
  });
});

/** Almacenamiento falso con la misma forma de `Storage`. */
function almacenFalso(): AlmacenTexto & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return {
    datos,
    getItem: (k) => (datos.has(k) ? datos.get(k)! : null),
    setItem: (k, v) => { datos.set(k, v); },
    removeItem: (k) => { datos.delete(k); },
  };
}

describe('crearRecientes · con almacenamiento que funciona', () => {
  it('guarda por tipo con el prefijo y devuelve el más reciente primero', () => {
    const almacen = almacenFalso();
    const recientes = crearRecientes(() => almacen);

    recientes.agregar('placa', 'ABC-123');
    recientes.agregar('placa', 'XYZ-987');
    recientes.agregar('almacen', 'Principal');

    expect(recientes.listar('placa')).toEqual(['XYZ-987', 'ABC-123']);
    expect(recientes.listar('almacen')).toEqual(['Principal']);
    expect(recientes.listar('conductor')).toEqual([]);
    expect(JSON.parse(almacen.datos.get(`${PREFIJO_RECIENTES}placa`)!)).toEqual(['XYZ-987', 'ABC-123']);
  });

  it('sobrevive a «recargar»: otra instancia sobre el mismo almacenamiento ve lo guardado', () => {
    const almacen = almacenFalso();
    crearRecientes(() => almacen).agregar('proveedor', 'Aceros SAC');

    expect(crearRecientes(() => almacen).listar('proveedor')).toEqual(['Aceros SAC']);
  });

  it('mantiene el máximo de 8 y no duplica', () => {
    const recientes = crearRecientes(() => almacenFalso());
    for (let i = 1; i <= 10; i++) recientes.agregar('conductor', `Conductor ${i}`);
    recientes.agregar('conductor', 'conductor 5');

    const lista = recientes.listar('conductor');
    expect(lista).toHaveLength(8);
    expect(lista[0]).toBe('conductor 5');
    expect(lista.filter((c) => c.toLowerCase() === 'conductor 5')).toHaveLength(1);
  });

  it('con objetos y clave', () => {
    const recientes = crearRecientes(() => almacenFalso());
    recientes.agregar('proveedor', { id: 1, nombre: 'A' }, (p) => p.id);
    recientes.agregar('proveedor', { id: 2, nombre: 'B' }, (p) => p.id);
    recientes.agregar('proveedor', { id: 1, nombre: 'A2' }, (p) => p.id);

    expect(recientes.listar<{ id: number; nombre: string }>('proveedor')).toEqual([{ id: 1, nombre: 'A2' }, { id: 2, nombre: 'B' }]);
  });

  it('limpiar olvida la lista de ese tipo', () => {
    const almacen = almacenFalso();
    const recientes = crearRecientes(() => almacen);
    recientes.agregar('placa', 'ABC-123');
    recientes.limpiar('placa');

    expect(recientes.listar('placa')).toEqual([]);
    expect(almacen.datos.has(`${PREFIJO_RECIENTES}placa`)).toBe(false);
  });

  it('un valor guardado dañado (JSON roto o que no es lista) se ignora sin lanzar', () => {
    const almacen = almacenFalso();
    almacen.datos.set(`${PREFIJO_RECIENTES}placa`, '{no es json');
    almacen.datos.set(`${PREFIJO_RECIENTES}almacen`, '{"a":1}');
    const recientes = crearRecientes(() => almacen);

    expect(recientes.listar('placa')).toEqual([]);
    expect(recientes.listar('almacen')).toEqual([]);
    expect(recientes.agregar('placa', 'ABC-123')).toEqual(['ABC-123']);
  });

  it('descarta los vacíos que hubiera en lo guardado', () => {
    const almacen = almacenFalso();
    almacen.datos.set(`${PREFIJO_RECIENTES}placa`, JSON.stringify(['ABC-123', null, '', '  ', 'XYZ-987']));

    expect(crearRecientes(() => almacen).listar('placa')).toEqual(['ABC-123', 'XYZ-987']);
  });
});

describe('crearRecientes · cuando el almacenamiento falla', () => {
  it('sin almacenamiento (null) funciona igual, en memoria', () => {
    const recientes = crearRecientes(() => null);
    recientes.agregar('placa', 'ABC-123');
    recientes.agregar('placa', 'XYZ-987');

    expect(recientes.listar('placa')).toEqual(['XYZ-987', 'ABC-123']);
    recientes.limpiar('placa');
    expect(recientes.listar('placa')).toEqual([]);
  });

  it('si obtener el almacenamiento lanza (acceso bloqueado), no lanza y funciona en memoria', () => {
    const recientes = crearRecientes(() => { throw new Error('SecurityError'); });

    expect(() => recientes.agregar('placa', 'ABC-123')).not.toThrow();
    expect(recientes.listar('placa')).toEqual(['ABC-123']);
  });

  it('si getItem y setItem lanzan, no lanza y la lista sigue en memoria', () => {
    const roto: AlmacenTexto = {
      getItem: () => { throw new Error('boom'); },
      setItem: () => { throw new Error('QuotaExceededError'); },
    };
    const recientes = crearRecientes(() => roto);

    expect(recientes.agregar('medio_pago', 'Yape')).toEqual(['Yape']);
    expect(recientes.agregar('medio_pago', 'Efectivo')).toEqual(['Efectivo', 'Yape']);
    expect(recientes.listar('medio_pago')).toEqual(['Efectivo', 'Yape']);
    expect(() => recientes.limpiar('medio_pago')).not.toThrow();
  });

  it('si solo falla la escritura, lo que se agregó se sigue viendo', () => {
    const datos = new Map<string, string>();
    const soloLectura: AlmacenTexto = {
      getItem: (k) => (datos.has(k) ? datos.get(k)! : null),
      setItem: () => { throw new Error('QuotaExceededError'); },
    };
    const recientes = crearRecientes(() => soloLectura);

    recientes.agregar('almacen', 'Principal');

    expect(recientes.listar('almacen')).toEqual(['Principal']);
  });

  it('la casilla «Crear otro» de cada ficha se recuerda como lista de un booleano, por separado', () => {
    const datos = new Map<string, string>();
    const mem: AlmacenTexto = { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v) };
    const recientes = crearRecientes(() => mem);

    recientes.agregar('ficha_crear_otro:marcas', true, undefined, 1);
    recientes.agregar('ficha_crear_otro:marcas', false, undefined, 1);
    recientes.agregar('ficha_crear_otro:almacen', true, undefined, 1);

    expect(recientes.listar('ficha_crear_otro:marcas')).toEqual([false]);
    expect(recientes.listar('ficha_crear_otro:almacen')).toEqual([true]);
    expect(datos.get(PREFIJO_RECIENTES + 'ficha_crear_otro:almacen')).toBe('[true]');
  });
});
