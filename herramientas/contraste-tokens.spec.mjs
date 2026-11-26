// Spec del verificador de contraste. Se corre desde ferreteria/ (no entra en `ng test`):
//   npx vitest run --globals --environment node herramientas/contraste-tokens.spec.mjs
import {
  PARES,
  analizarColor,
  componer,
  construirContexto,
  evaluar,
  leerTextos,
  leerTokens,
  luminancia,
  principal,
  razonContraste,
  resolverColor,
  tablaTexto,
} from './contraste-tokens.mjs';

const BLANCO = analizarColor('#ffffff');
const NEGRO = analizarColor('#000000');

describe('matemática del contraste (WCAG 2.x)', () => {
  it('blanco contra negro es 21 : 1, en cualquier orden', () => {
    expect(razonContraste(BLANCO, NEGRO)).toBeCloseTo(21, 5);
    expect(razonContraste(NEGRO, BLANCO)).toBeCloseTo(21, 5);
  });

  it('el mismo color contra sí mismo es 1 : 1', () => {
    expect(razonContraste(analizarColor('#b8975a'), analizarColor('#b8975a'))).toBeCloseTo(1, 10);
  });

  it('#767676 sobre blanco es ≈ 4,54 : 1 (el gris más claro que aún pasa 4,5)', () => {
    expect(razonContraste(analizarColor('#767676'), BLANCO)).toBeCloseTo(4.54, 2);
  });

  it('#777777 sobre blanco ya no llega a 4,5', () => {
    expect(razonContraste(analizarColor('#777777'), BLANCO)).toBeLessThan(4.5);
  });

  it('luminancia: blanco 1, negro 0, gris medio entre ambos', () => {
    expect(luminancia(BLANCO)).toBeCloseTo(1, 10);
    expect(luminancia(NEGRO)).toBeCloseTo(0, 10);
    const gris = luminancia(analizarColor('#808080'));
    expect(gris).toBeGreaterThan(0.2);
    expect(gris).toBeLessThan(0.25);
  });

  it('valores del oro de marca (verificados a mano con la fórmula): #8a6f3c sobre blanco ≈ 4,75 y #b8975a ≈ 2,76', () => {
    expect(razonContraste(analizarColor('#8a6f3c'), BLANCO)).toBeCloseTo(4.75, 2);
    expect(razonContraste(analizarColor('#b8975a'), BLANCO)).toBeCloseTo(2.76, 2);
  });
});

describe('lectura de colores', () => {
  it('acepta #rgb, #rrggbb y mayúsculas', () => {
    expect(analizarColor('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(analizarColor('#1F201F')).toEqual({ r: 31, g: 32, b: 31, a: 1 });
  });

  it('acepta rgb() y rgba() con coma, con espacio y con barra', () => {
    expect(analizarColor('rgb(10, 20, 30)')).toEqual({ r: 10, g: 20, b: 30, a: 1 });
    expect(analizarColor('rgba(10, 20, 30, 0.5)')).toEqual({ r: 10, g: 20, b: 30, a: 0.5 });
    expect(analizarColor('rgb(10 20 30 / 25%)')).toEqual({ r: 10, g: 20, b: 30, a: 0.25 });
  });

  it('devuelve null con lo que no sabe leer (color-mix, nombres, basura)', () => {
    expect(analizarColor('color-mix(in srgb, red 50%, white)')).toBeNull();
    expect(analizarColor('red')).toBeNull();
    expect(analizarColor('')).toBeNull();
    expect(analizarColor(undefined)).toBeNull();
  });

  it('componer pone una transparencia sobre su fondo', () => {
    const c = componer({ r: 0, g: 0, b: 0, a: 0.5 }, BLANCO);
    expect(c.r).toBeCloseTo(127.5, 5);
    expect(c.a).toBe(1);
    expect(componer(analizarColor('#102030'), BLANCO)).toEqual({ r: 16, g: 32, b: 48, a: 1 });
  });
});

describe('lectura de tokens del CSS', () => {
  const CSS = `
    /* comentario con { llaves } y --falso: #000 */
    :root { --a: #111111; --b: var(--a); --url: url("data:image/svg+xml,%3Csvg;fill='red'%3E"); --c: #222; }
    @layer base { :root { --d: #333333; } }
    @media (min-width: 600px) { :root { --e: #444444; } }
    @keyframes x { 0% { --no: #fff; } 100% { --no: #000; } }
    :root[data-tema="oscuro"] { --a: #eeeeee; }
    .propuesta { --p: #abcdef; color: red; }
  `;
  const bloques = leerTokens(CSS);

  it('lee los tokens de :root, también dentro de @layer y @media', () => {
    const raiz = bloques.get(':root');
    expect(raiz.get('--a')).toBe('#111111');
    expect(raiz.get('--b')).toBe('var(--a)');
    expect(raiz.get('--c')).toBe('#222');
    expect(raiz.get('--d')).toBe('#333333');
    expect(raiz.get('--e')).toBe('#444444');
  });

  it('no se confunde con ; dentro de url(), comentarios ni @keyframes', () => {
    const raiz = bloques.get(':root');
    expect(raiz.get('--url')).toContain('data:image/svg+xml');
    expect(raiz.has('--falso')).toBe(false);
    expect(raiz.has('--no')).toBe(false);
  });

  it('normaliza las comillas del selector oscuro', () => {
    expect(bloques.get(":root[data-tema='oscuro']").get('--a')).toBe('#eeeeee');
  });

  it('ignora las propiedades que no son tokens', () => {
    expect([...bloques.get('.propuesta').keys()]).toEqual(['--p']);
  });
});

describe('resolución de var()', () => {
  const mapa = new Map([
    ['--a', '#111111'],
    ['--b', 'var(--a)'],
    ['--c', 'var(--b)'],
    ['--ciclo1', 'var(--ciclo2)'],
    ['--ciclo2', 'var(--ciclo1)'],
    ['--mezcla', 'color-mix(in srgb, red, blue)'],
  ]);

  it('sigue cadenas de var() y acepta el nombre del token a secas', () => {
    expect(resolverColor('--c', mapa)).toEqual({ r: 17, g: 17, b: 17, a: 1 });
    expect(resolverColor('var(--b)', mapa)).toEqual({ r: 17, g: 17, b: 17, a: 1 });
  });

  it('usa el respaldo si el token no existe', () => {
    expect(resolverColor('var(--no-existe, #ffffff)', mapa)).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(resolverColor('--no-existe', mapa)).toBeNull();
  });

  it('no se cuelga con ciclos y devuelve null con lo que no es color', () => {
    expect(resolverColor('--ciclo1', mapa)).toBeNull();
    expect(resolverColor('--mezcla', mapa)).toBeNull();
  });
});

describe('evaluación de pares sobre un CSS de muestra', () => {
  const textos = {
    tokens: ':root { --adm-superficie: #ffffff; --adm-texto-suave: #777777; --adm-texto: #1f201f; }',
    admin: ':root { --adm-borde-fuerte: #cfccc4; }',
    oscuro: ":root[data-tema='oscuro'] { --adm-superficie: #1f201f; --adm-texto-suave: #b5b2a9; --adm-texto: #eceae4; --adm-borde-fuerte: #3d3e38; }",
    propuesta: '.propuesta { --adm-texto-suave: #515862; --adm-borde-control: #858c96; }',
  };
  const pares = [
    { alcance: 'hoy', id: 'suave', fg: '--adm-texto-suave', bg: '--adm-superficie', minimo: 4.5, nota: '' },
    { alcance: 'hoy', id: 'borde', fg: '--adm-borde-fuerte', bg: '--adm-superficie', minimo: 3, nota: '' },
    { alcance: 'propuesta', id: 'suave', fg: '--adm-texto-suave', bg: '--adm-superficie', minimo: 4.5, nota: '' },
    { alcance: 'propuesta', id: 'borde', fg: '--adm-borde-control', bg: '--adm-superficie', minimo: 3, nota: '' },
    { alcance: 'propuesta', id: 'falta', fg: '--adm-no-existe', bg: '--adm-superficie', minimo: 3, nota: '' },
  ];
  const resultados = evaluar({ textos, pares });
  const buscar = (alcance, tema, id) => resultados.find((r) => r.alcance === alcance && r.tema === tema && r.id === id);

  it('el gris #777 sobre blanco no pasa y el de la propuesta sí', () => {
    expect(buscar('hoy', 'claro', 'suave').pasa).toBe(false);
    expect(buscar('propuesta', 'claro', 'suave').pasa).toBe(true);
  });

  it('el borde #cfccc4 sobre blanco no llega a 3 : 1 y el platino 4 sí', () => {
    expect(buscar('hoy', 'claro', 'borde').razon).toBeLessThan(3);
    expect(buscar('propuesta', 'claro', 'borde').pasa).toBe(true);
  });

  it('el tema oscuro usa sus propios tokens', () => {
    const claro = buscar('hoy', 'claro', 'suave').razon;
    const oscuro = buscar('hoy', 'oscuro', 'suave').razon;
    expect(oscuro).not.toBeCloseTo(claro, 1);
    expect(oscuro).toBeGreaterThan(4.5);
  });

  it('un token que no existe es un error, no un pase silencioso', () => {
    const r = buscar('propuesta', 'claro', 'falta');
    expect(r.pasa).toBe(false);
    expect(r.error).toMatch(/--adm-no-existe/);
    expect(r.razon).toBeNull();
  });

  it('el contexto de la propuesta se apoya en los tokens reales', () => {
    const mapa = construirContexto({ alcance: 'propuesta', tema: 'claro', textos });
    expect(mapa.get('--adm-texto')).toBe('#1f201f');
    expect(mapa.get('--adm-texto-suave')).toBe('#515862');
    expect(construirContexto({ alcance: 'hoy', tema: 'claro', textos }).get('--adm-texto-suave')).toBe('#777777');
  });

  it('un par informativo que no pasa se avisa pero no cuenta como fallo', () => {
    const informativos = evaluar({
      textos,
      pares: [{ alcance: 'hoy', id: 'deco', fg: '--adm-borde-fuerte', bg: '--adm-superficie', minimo: 3, informativo: true, nota: 'decorativo' }],
      alcances: ['hoy'],
      temas: ['claro'],
    });
    expect(informativos[0].pasa).toBe(false);
    expect(informativos[0].informativo).toBe(true);
    expect(tablaTexto(informativos)).toContain('aviso');
  });

  it('imprime una tabla con el resultado de cada par', () => {
    const tabla = tablaTexto(resultados);
    expect(tabla).toContain('NO PASA');
    expect(tabla).toContain('pasa');
    expect(tabla).toContain('ERROR');
    expect(tabla.split('\n').length).toBe(resultados.length + 2);
  });
});

describe('la lista declarada de pares contra los CSS reales', () => {
  const textos = leerTextos();
  const resultados = evaluar({ textos });

  it('cada par tiene datos completos y no se repite', () => {
    const claves = new Set();
    for (const p of PARES) {
      expect(['hoy', 'propuesta']).toContain(p.alcance);
      expect([3, 4.5]).toContain(p.minimo);
      expect(p.id).toBeTruthy();
      expect(p.nota).toBeTruthy();
      const clave = `${p.alcance}/${p.id}`;
      expect(claves.has(clave)).toBe(false);
      claves.add(clave);
    }
  });

  it('todos los tokens de la lista existen en los CSS reales (si alguien renombra uno, esto avisa)', () => {
    const rotos = resultados.filter((r) => r.error).map((r) => `${r.alcance}/${r.tema}/${r.id}: ${r.error}`);
    expect(rotos).toEqual([]);
  });

  it('se evalúa cada par en claro y en oscuro', () => {
    expect(resultados.length).toBe(PARES.length * 2);
  });

  it('el comando devuelve 0 con éxito, 1 con pares que no pasan y 2 con opciones mal escritas', () => {
    const mudo = { log: () => {}, error: () => {} };
    const hayFallos = resultados.some((r) => !r.pasa && !r.informativo);
    expect(principal(['--alcance=todos'], mudo)).toBe(hayFallos ? 1 : 0);
    expect(principal(['--alcance=nada'], mudo)).toBe(2);
  });
});
