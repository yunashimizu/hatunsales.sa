import {
  ControlGuardado,
  DURACION_GUARDADO_MS,
  FotoGuardado,
  Temporizador,
  fraseCompleta,
  iconoBotonGuardar,
  textoBotonGuardar,
  tituloErrorGuardado,
} from './guardado.util';

/** Reloj falso: guarda las tareas y las dispara a mano. */
function relojFalso() {
  let siguiente = 1;
  const tareas = new Map<number, { fn: () => void; ms: number }>();
  const t: Temporizador = {
    poner: (fn, ms) => {
      const id = siguiente++;
      tareas.set(id, { fn, ms });
      return id;
    },
    quitar: (id) => tareas.delete(id as number),
  };
  const avanzar = () => {
    const pendientes = [...tareas.entries()];
    tareas.clear();
    pendientes.forEach(([, x]) => x.fn());
  };
  return { t, tareas, avanzar };
}

describe('textos del botón', () => {
  it('nombra lo que hace, y cambia al guardar y al terminar', () => {
    expect(textoBotonGuardar('listo', 'Crear marca')).toBe('Crear marca');
    expect(textoBotonGuardar('error', 'Crear marca')).toBe('Crear marca');
    expect(textoBotonGuardar('guardando', 'Crear marca')).toBe('Guardando…');
    expect(textoBotonGuardar('guardado', 'Crear marca')).toBe('Guardado');
  });
  it('icono girando solo mientras guarda', () => {
    expect(iconoBotonGuardar('guardando')).toContain('adm-girando');
    expect(iconoBotonGuardar('guardado')).toBe('bi-check-lg');
  });
  it('título de la banda', () => {
    expect(tituloErrorGuardado('la marca')).toBe('No se pudo guardar la marca');
    expect(tituloErrorGuardado('')).toBe('No se pudieron guardar los cambios');
  });
});

describe('fraseCompleta', () => {
  it('añade el punto solo si falta', () => {
    expect(fraseCompleta('Error interno del servidor')).toBe('Error interno del servidor.');
    expect(fraseCompleta('Sin conexión.')).toBe('Sin conexión.');
    expect(fraseCompleta('¿Reintentar?')).toBe('¿Reintentar?');
    expect(fraseCompleta('Error (simulado)')).toBe('Error (simulado).');
    expect(fraseCompleta('  ')).toBe('');
  });
  it('el motivo de la banda sale con punto', () => {
    const c = new ControlGuardado(undefined, relojFalso().t);
    c.empezar();
    c.fallo('RUC duplicado');
    expect(c.motivo).toBe('RUC duplicado.');
  });
});

describe('ControlGuardado', () => {
  it('ignora el segundo envío mientras guarda (doble clic = una petición)', () => {
    const c = new ControlGuardado(undefined, relojFalso().t);
    expect(c.empezar()).toBe(true);
    expect(c.empezar()).toBe(false);
    expect(c.estado).toBe('guardando');
  });

  it('al terminar bien enseña «Guardado» 1,5 s y vuelve a listo', () => {
    const r = relojFalso();
    const fotos: FotoGuardado[] = [];
    const c = new ControlGuardado((f) => fotos.push(f), r.t);
    c.empezar();
    c.exito();
    expect(c.estado).toBe('guardado');
    expect([...r.tareas.values()][0].ms).toBe(DURACION_GUARDADO_MS);
    r.avanzar();
    expect(c.estado).toBe('listo');
    expect(fotos.map((f) => f.estado)).toEqual(['guardando', 'guardado', 'listo']);
  });

  it('éxito sin «Guardado» (la ficha se cierra) vuelve directo a listo', () => {
    const r = relojFalso();
    const c = new ControlGuardado(undefined, r.t);
    c.empezar();
    c.exito(false);
    expect(c.estado).toBe('listo');
    expect(r.tareas.size).toBe(0);
  });

  it('al fallar queda en error con el motivo; un nuevo envío lo limpia', () => {
    const c = new ControlGuardado(undefined, relojFalso().t);
    c.empezar();
    c.fallo('No hay conexión con el servidor.');
    expect(c.estado).toBe('error');
    expect(c.motivo).toBe('No hay conexión con el servidor.');
    expect(c.empezar()).toBe(true);
    expect(c.motivo).toBe('');
  });

  it('un motivo vacío se reemplaza por uno útil', () => {
    const c = new ControlGuardado(undefined, relojFalso().t);
    c.empezar();
    c.fallo('  ');
    expect(c.motivo).toMatch(/Intente de nuevo/);
  });

  it('se puede volver a guardar mientras enseña «Guardado» (crear otro rápido)', () => {
    const r = relojFalso();
    const c = new ControlGuardado(undefined, r.t);
    c.empezar();
    c.exito();
    expect(c.empezar()).toBe(true);
    expect(r.tareas.size).toBe(0); // el reloj viejo se quitó: no pisa el «guardando» nuevo
  });

  it('reiniciar y destruir quitan el reloj', () => {
    const r = relojFalso();
    const c = new ControlGuardado(undefined, r.t);
    c.empezar();
    c.exito();
    c.reiniciar();
    expect(c.estado).toBe('listo');
    expect(r.tareas.size).toBe(0);
    c.empezar();
    c.exito();
    c.destruir();
    expect(r.tareas.size).toBe(0);
  });
});
