import {
  ESTADO_CAMPO_INICIAL,
  EstadoCampo,
  Regla,
  correo,
  cuando,
  esVacio,
  evaluarReglas,
  largoMaximo,
  largoMinimo,
  numeroEntre,
  obligatorio,
  patron,
  planDeErrores,
  siguienteEstado,
  tieneObligatoria,
  tituloResumen,
  url,
} from './campo-errores.util';

const NOMBRE = [obligatorio('Ingrese el nombre.'), largoMinimo(3, 'Escriba al menos 3 letras.')];

describe('esVacio', () => {
  it('vacío es null, undefined, texto en blanco, NaN y lista vacía; 0 y false no', () => {
    for (const v of [null, undefined, '', '   ', Number.NaN, []]) expect(esVacio(v)).toBe(true);
    for (const v of [0, false, 'a', [1], {}]) expect(esVacio(v)).toBe(false);
  });
});

describe('evaluarReglas', () => {
  it('devuelve el primer error en el orden declarado', () => {
    expect(evaluarReglas('', NOMBRE)).toEqual({ mensaje: 'Ingrese el nombre.', aparte: false });
    expect(evaluarReglas('ab', NOMBRE)).toEqual({ mensaje: 'Escriba al menos 3 letras.', aparte: false });
    expect(evaluarReglas('abc', NOMBRE)).toBeNull();
  });

  it('acepta una sola regla, ninguna, y resultados falsos o vacíos', () => {
    expect(evaluarReglas('', obligatorio('x'))).not.toBeNull();
    expect(evaluarReglas('', null)).toBeNull();
    expect(evaluarReglas('', [() => false, () => '', () => undefined] as Regla[])).toBeNull();
  });

  it('un error «aparte» se conserva marcado', () => {
    const r: Regla = () => ({ mensaje: 'RUC no válido', aparte: true });
    expect(evaluarReglas('1', r)).toEqual({ mensaje: 'RUC no válido', aparte: true });
  });
});

describe('siguienteEstado · premiar pronto, castigar tarde', () => {
  const paso = (e: EstadoCampo, ev: Parameters<typeof siguienteEstado>[1], v: unknown) => siguienteEstado(e, ev, v, NOMBRE);

  it('escribir algo malo no muestra nada hasta salir del campo', () => {
    const e = paso(ESTADO_CAMPO_INICIAL, 'tecla', 'ab');
    expect(e.visible).toBeNull();
    expect(paso(e, 'salir', 'ab').visible?.mensaje).toBe('Escriba al menos 3 letras.');
  });

  it('salir de un campo vacío no castiga (aunque sea obligatorio)', () => {
    expect(paso(ESTADO_CAMPO_INICIAL, 'salir', '').visible).toBeNull();
  });

  it('el obligatorio vacío se marca al guardar', () => {
    expect(paso(ESTADO_CAMPO_INICIAL, 'guardar', '').visible?.mensaje).toBe('Ingrese el nombre.');
  });

  it('un campo en error se revalida con cada tecla y el error se va en cuanto se corrige', () => {
    let e = paso(ESTADO_CAMPO_INICIAL, 'guardar', '');
    e = paso(e, 'tecla', 'a');
    expect(e.visible?.mensaje).toBe('Escriba al menos 3 letras.'); // cambia de texto: ya no está vacío
    e = paso(e, 'tecla', 'abc');
    expect(e.visible).toBeNull();
    e = paso(e, 'tecla', 'ab'); // ya no estaba en error: no vuelve a castigar con la tecla
    expect(e.visible).toBeNull();
  });

  it('borrar todo un campo que ya estaba en error muestra el de obligatorio', () => {
    const e = paso(paso(ESTADO_CAMPO_INICIAL, 'salir', 'ab'), 'tecla', '');
    expect(e.visible?.mensaje).toBe('Ingrese el nombre.');
  });

  it('salir de un campo en error que se vació mantiene el error', () => {
    const e = paso(paso(ESTADO_CAMPO_INICIAL, 'guardar', ''), 'salir', '');
    expect(e.visible?.mensaje).toBe('Ingrese el nombre.');
  });

  it('reiniciar borra el error', () => {
    expect(paso(paso(ESTADO_CAMPO_INICIAL, 'guardar', ''), 'reiniciar', '').visible).toBeNull();
  });

  it('si nada cambia devuelve el mismo objeto', () => {
    const e = paso(ESTADO_CAMPO_INICIAL, 'guardar', '');
    expect(paso(e, 'tecla', '')).toBe(e);
    expect(paso(ESTADO_CAMPO_INICIAL, 'tecla', 'x')).toBe(ESTADO_CAMPO_INICIAL);
  });
});

describe('plan de errores al guardar', () => {
  it('sin errores', () => {
    expect(planDeErrores([])).toEqual({ total: 0, primero: null, resumen: false });
  });
  it('uno o dos: foco al primero, sin resumen', () => {
    expect(planDeErrores([{ id: 'a', mensaje: 'x' }, { id: 'b', mensaje: 'y' }])).toEqual({ total: 2, primero: 'a', resumen: false });
  });
  it('tres o más: resumen', () => {
    const p = planDeErrores(['a', 'b', 'c'].map((id) => ({ id, mensaje: id })));
    expect(p.resumen).toBe(true);
    expect(p.primero).toBe('a');
  });
  it('título del resumen en singular y plural', () => {
    expect(tituloResumen(1)).toBe('Hay 1 campo por revisar');
    expect(tituloResumen(3)).toBe('Hay 3 campos por revisar');
  });
});

describe('reglas comunes', () => {
  it('obligatorio lleva la marca', () => {
    expect(tieneObligatoria(NOMBRE)).toBe(true);
    expect(tieneObligatoria([correo()])).toBe(false);
    expect(tieneObligatoria(null)).toBe(false);
  });
  it('correo: vacío vale; mal formado no', () => {
    const r = correo();
    expect(r('')).toBeNull();
    expect(r('ventas@acero.pe')).toBeNull();
    expect(r('ventas@acero')).toBeTruthy();
    expect(r('ventas acero.pe')).toBeTruthy();
  });
  it('largo máximo cuenta sin espacios de los extremos', () => {
    expect(largoMaximo(3)('  abc ')).toBeNull();
    expect(largoMaximo(3)('abcd')).toMatch(/máximo 3/);
  });
  it('url opcional', () => {
    expect(url()('')).toBeNull();
    expect(url()('https://truper.com/logo.png')).toBeNull();
    expect(url()('truper.com')).toBeTruthy();
  });
  it('patron: vacío vale; si hay texto debe cumplir el formato', () => {
    const r = patron(/^[0-9]{11}$/, 'El RUC lleva 11 dígitos.');
    expect(r('')).toBeNull();
    expect(r('20370146994')).toBeNull();
    expect(r(' 20370146994 ')).toBeNull();
    expect(r('2037')).toBe('El RUC lleva 11 dígitos.');
  });
  it('numeroEntre: los extremos valen, fuera de rango o texto no', () => {
    const r = numeroEntre(1, 99999999, 'Use un número entre 1 y 99 999 999.');
    expect(r(null)).toBeNull();
    expect(r(1)).toBeNull();
    expect(r('99999999')).toBeNull();
    expect(r(0)).toBeTruthy();
    expect(r('abc')).toBeTruthy();
    expect(r(100000000)).toBeTruthy();
  });
  it('cuando: aplica la regla solo si se cumple la condición y conserva la marca de obligatoria', () => {
    let exigir = false;
    const r = cuando(() => exigir, obligatorio('Ingrese la clave.'));
    expect(r('')).toBeNull();
    exigir = true;
    expect(r('')).toBe('Ingrese la clave.');
    expect(tieneObligatoria(r)).toBe(true);
  });
});
