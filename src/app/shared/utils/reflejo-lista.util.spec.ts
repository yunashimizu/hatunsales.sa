import { Temporizador } from './guardado.util';
import { DURACION_RESALTADO_MS, Resaltado, paginaDeIndice, quitarFila, reflejarFila, selectorFila } from './reflejo-lista.util';

interface Fila { id: number | string; nombre: string; productos?: number }
const id = (f: Fila) => f.id;

describe('reflejarFila', () => {
  const lista: Fila[] = [{ id: 1, nombre: 'Sol', productos: 9 }, { id: 2, nombre: 'Pavco', productos: 8 }];

  it('una fila nueva entra arriba sin mutar la lista original', () => {
    const r = reflejarFila(lista, { id: 3, nombre: 'Truper' }, id);
    expect(r).toMatchObject({ nueva: true, indice: 0 });
    expect(r.lista.map((f) => f.id)).toEqual([3, 1, 2]);
    expect(lista).toHaveLength(2);
    expect(r.lista).not.toBe(lista);
  });

  it('o al final si se pide', () => {
    const r = reflejarFila(lista, { id: 3, nombre: 'Truper' }, id, { posicion: 'final' });
    expect(r).toMatchObject({ nueva: true, indice: 2 });
  });

  it('una fila que ya estaba se actualiza en su sitio y conserva lo que no llegó', () => {
    const r = reflejarFila(lista, { id: 2, nombre: 'Pavco Perú' }, id);
    expect(r).toMatchObject({ nueva: false, indice: 1 });
    expect(r.lista[1]).toEqual({ id: 2, nombre: 'Pavco Perú', productos: 8 });
  });

  it('los ids se comparan como texto (7 y «7» son la misma fila)', () => {
    const r = reflejarFila(lista, { id: '1', nombre: 'Sol 2' }, id);
    expect(r.nueva).toBe(false);
    expect(r.lista).toHaveLength(2);
  });

  it('fusión propia', () => {
    const r = reflejarFila(lista, { id: 1, nombre: 'X' }, id, { fusionar: (a, b) => ({ ...b, productos: a.productos }) });
    expect(r.lista[0]).toEqual({ id: 1, nombre: 'X', productos: 9 });
  });

  it('lista nula', () => {
    expect(reflejarFila(null, { id: 1, nombre: 'a' }, id).lista).toHaveLength(1);
  });

  it('quitarFila', () => {
    expect(quitarFila(lista, '1', id).map((f) => f.id)).toEqual([2]);
    expect(quitarFila(undefined, 1, id)).toEqual([]);
  });
});

describe('paginaDeIndice y selectorFila', () => {
  it('página desde 1', () => {
    expect(paginaDeIndice(0, 25)).toBe(1);
    expect(paginaDeIndice(24, 25)).toBe(1);
    expect(paginaDeIndice(25, 25)).toBe(2);
    expect(paginaDeIndice(-1, 25)).toBe(1);
    expect(paginaDeIndice(3, 0)).toBe(1);
  });
  it('selector con comillas escapadas', () => {
    expect(selectorFila(7)).toBe('[data-fila="7"]');
    expect(selectorFila('a"b')).toBe('[data-fila="a\\"b"]');
  });
});

describe('Resaltado', () => {
  function reloj() {
    const tareas = new Map<number, { fn: () => void; ms: number }>();
    let n = 1;
    const t: Temporizador = { poner: (fn, ms) => (tareas.set(n, { fn, ms }), n++), quitar: (i) => tareas.delete(i as number) };
    return { t, tareas, correr: () => { const v = [...tareas.values()]; tareas.clear(); v.forEach((x) => x.fn()); } };
  }

  it('marca una fila, avisa y se apaga sola', () => {
    const r = reloj();
    let avisos = 0;
    const res = new Resaltado(() => avisos++, undefined, r.t);
    res.marcar(5);
    expect(res.es(5)).toBe(true);
    expect(res.es('5')).toBe(true);
    expect(res.es(6)).toBe(false);
    expect([...r.tareas.values()][0].ms).toBe(DURACION_RESALTADO_MS);
    r.correr();
    expect(res.es(5)).toBe(false);
    expect(avisos).toBe(2);
  });

  it('marcar otra reinicia el reloj (una sola tarea viva)', () => {
    const r = reloj();
    const res = new Resaltado(undefined, 1000, r.t);
    res.marcar(1);
    res.marcar(2);
    expect(r.tareas.size).toBe(1);
    expect(res.id).toBe('2');
  });

  it('destruir quita el reloj; null no resalta nada', () => {
    const r = reloj();
    const res = new Resaltado(undefined, 1000, r.t);
    res.marcar(1);
    res.destruir();
    expect(r.tareas.size).toBe(0);
    res.marcar(null);
    expect(res.id).toBeNull();
    expect(res.es(null)).toBe(false);
  });
});
