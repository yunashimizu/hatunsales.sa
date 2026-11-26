import { accionTecla, filtrarOpciones, moverActivo, ofrecerCrear, partesResaltadas, textoEstadoCombo, textoParaCrear } from './combo-busqueda.util';

const marcas = ['Sol', 'Pavco', 'Stanley', 'Sol Peruana', 'Cementos Pacasmayo', 'Truper', 'Solkraft'];
const id = (x: string) => x;

describe('filtrarOpciones', () => {
  it('sin texto devuelve los primeros, en su orden', () => {
    expect(filtrarOpciones(marcas, '', id, 3)).toEqual(['Sol', 'Pavco', 'Stanley']);
    expect(filtrarOpciones(marcas, '   ', id, 2)).toEqual(['Sol', 'Pavco']);
  });

  it('primero los que empiezan, luego los que contienen', () => {
    expect(filtrarOpciones(['Pintura sol', 'Sol', 'Solkraft'], 'sol', id)).toEqual(['Sol', 'Solkraft', 'Pintura sol']);
  });

  it('perdona tildes, mayúsculas y el orden de las palabras', () => {
    expect(filtrarOpciones(['Tubería de PVC', 'Tubo de cobre'], 'pvc TUBERIA', id)).toEqual(['Tubería de PVC']);
    expect(filtrarOpciones(['Cañería'], 'caneria', id)).toEqual(['Cañería']);
  });

  it('respeta el límite y tolera listas vacías o nulas', () => {
    expect(filtrarOpciones(marcas, 's', id, 2).length).toBe(2);
    expect(filtrarOpciones(null, 'x', id)).toEqual([]);
    expect(filtrarOpciones(undefined, '', id)).toEqual([]);
  });

  it('funciona con objetos', () => {
    const cats = [{ id: 1, nombre: 'Cemento y agregados' }, { id: 2, nombre: 'Herramientas' }];
    expect(filtrarOpciones(cats, 'herra', (c) => c.nombre).map((c) => c.id)).toEqual([2]);
  });
});

describe('ofrecerCrear', () => {
  it('ofrece crear un texto nuevo', () => {
    expect(ofrecerCrear(true, 'Sol Andina', marcas, id)).toBe(true);
  });

  it('no ofrece si ya existe con el mismo nombre (sin tildes ni mayúsculas)', () => {
    expect(ofrecerCrear(true, '  sol ', marcas, id)).toBe(false);
    expect(ofrecerCrear(true, 'TRUPER', marcas, id)).toBe(false);
    expect(ofrecerCrear(true, 'Tuberia', ['Tubería'], id)).toBe(false);
  });

  it('no ofrece sin permiso, vacío o demasiado corto', () => {
    expect(ofrecerCrear(false, 'Nueva', marcas, id)).toBe(false);
    expect(ofrecerCrear(true, '', marcas, id)).toBe(false);
    expect(ofrecerCrear(true, 'a', marcas, id)).toBe(false);
    expect(ofrecerCrear(true, 'a', marcas, id, 1)).toBe(true);
  });

  it('limpia los espacios del texto a crear', () => {
    expect(textoParaCrear('  Sol   Andina  ')).toBe('Sol Andina');
    expect(textoParaCrear(null)).toBe('');
  });
});

describe('moverActivo', () => {
  it('baja, sube y da la vuelta', () => {
    expect(moverActivo(-1, 3, 1)).toBe(0);
    expect(moverActivo(-1, 3, -1)).toBe(2);
    expect(moverActivo(0, 3, 1)).toBe(1);
    expect(moverActivo(2, 3, 1)).toBe(0);
    expect(moverActivo(0, 3, -1)).toBe(2);
  });

  it('sin opciones no hay activa', () => {
    expect(moverActivo(0, 0, 1)).toBe(-1);
  });

  it('un índice fuera de rango vuelve al borde', () => {
    expect(moverActivo(7, 3, 1)).toBe(0);
  });
});

describe('accionTecla', () => {
  it('flecha abajo abre la lista cerrada en la primera', () => {
    expect(accionTecla('ArrowDown', false, -1, 4)).toEqual({ tipo: 'abrir', activo: 0 });
    expect(accionTecla('ArrowUp', false, -1, 4)).toEqual({ tipo: 'abrir', activo: 3 });
  });

  it('con la lista abierta, las flechas mueven', () => {
    expect(accionTecla('ArrowDown', true, 0, 4)).toEqual({ tipo: 'mover', activo: 1 });
    expect(accionTecla('ArrowUp', true, 0, 4)).toEqual({ tipo: 'mover', activo: 3 });
    expect(accionTecla('Home', true, 2, 4)).toEqual({ tipo: 'mover', activo: 0 });
    expect(accionTecla('End', true, 0, 4)).toEqual({ tipo: 'mover', activo: 3 });
  });

  it('Enter con una opción activa la elige', () => {
    expect(accionTecla('Enter', true, 1, 4)).toEqual({ tipo: 'elegir', activo: 1 });
  });

  it('Enter sin opción activa (o con la lista cerrada) queda libre para quien usa el combo', () => {
    expect(accionTecla('Enter', true, -1, 4)).toEqual({ tipo: 'enter-libre' });
    expect(accionTecla('Enter', false, 0, 4)).toEqual({ tipo: 'enter-libre' });
    expect(accionTecla('Enter', true, 9, 4)).toEqual({ tipo: 'enter-libre' });
  });

  it('Esc cierra solo si está abierta (cerrada, no hace nada: la ficha la usa para cerrarse)', () => {
    expect(accionTecla('Escape', true, 0, 4)).toEqual({ tipo: 'cerrar' });
    expect(accionTecla('Escape', false, -1, 4)).toEqual({ tipo: 'nada' });
  });

  it('las demás teclas no hacen nada', () => {
    expect(accionTecla('a', true, 0, 4)).toEqual({ tipo: 'nada' });
    expect(accionTecla('Tab', true, 0, 4)).toEqual({ tipo: 'nada' });
    expect(accionTecla('Home', false, 0, 4)).toEqual({ tipo: 'nada' });
  });
});

describe('partesResaltadas', () => {
  it('marca cada palabra escrita y conserva el texto original', () => {
    const t = partesResaltadas('Tubería de PVC', 'tuberia pvc');
    expect(t.map((x) => x.texto).join('')).toBe('Tubería de PVC');
    expect(t.filter((x) => x.marca).map((x) => x.texto)).toEqual(['Tubería', 'PVC']);
  });

  it('sin texto o sin coincidencias, un solo trozo sin marca', () => {
    expect(partesResaltadas('Sol', '')).toEqual([{ texto: 'Sol', marca: false }]);
    expect(partesResaltadas('Sol', 'xyz')).toEqual([{ texto: 'Sol', marca: false }]);
  });

  it('marca todas las apariciones', () => {
    const t = partesResaltadas('Sol y sol', 'sol');
    expect(t.filter((x) => x.marca).length).toBe(2);
  });
});

describe('textoEstadoCombo', () => {
  it('dice si busca, si no hay resultados o cuántos hay', () => {
    expect(textoEstadoCombo('buscando', 0, 2, 'ce')).toBe('Buscando…');
    expect(textoEstadoCombo('vacio', 0, 2, 'cemento')).toBe('Sin resultados.');
    expect(textoEstadoCombo('vacio', 0, 2, 'c')).toBe('Escriba al menos 2 letras.');
    expect(textoEstadoCombo('listo', 1, 2, 'ce')).toBe('1 resultado.');
    expect(textoEstadoCombo('listo', 3, 2, 'ce')).toBe('3 resultados.');
  });
});
