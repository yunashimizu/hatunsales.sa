#!/usr/bin/env node
// Verificador de contraste de los tokens del panel (Node puro, sin dependencias).
//
//   node herramientas/contraste-tokens.mjs [--alcance=hoy|propuesta|todos] [--tema=claro|oscuro|todos] [--solo-fallos] [--json]
//
// Lee los colores de los tokens reales (src/app/shared/styles/tokens.css, src/app/admin/styles/admin-ui.css,
// src/app/shared/styles/tema-oscuro.css) y de la propuesta (catalogo-visual/propuesta.css, si existe), comprueba una
// lista DECLARADA de pares con la fórmula WCAG 2.x y sale con código 1 si algún par no llega a su mínimo:
//   · texto sobre fondo ............................ 4,5 : 1  (WCAG 1.4.3)
//   · borde de un control e icono con significado .. 3 : 1    (WCAG 1.4.11)
//
// Alcances:
//   hoy .......... los tokens reales tal cual están (línea de base: puede tener pares que no pasan).
//   propuesta .... los tokens reales + lo que redefine `.propuesta` en propuesta.css. Cuando V1 pase la propuesta a los
//                  tokens reales y borre propuesta.css, este mismo alcance sigue funcionando contra los tokens reales.
// Los pares se evalúan en claro y en oscuro. Quien quiera una puerta para V1 usa `--alcance=propuesta`.
//
// Es una red de seguridad: al añadir un token de color que lleve texto encima, se añade aquí su par.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '..');

export const RUTAS = {
  tokens: path.join(RAIZ, 'src/app/shared/styles/tokens.css'),
  admin: path.join(RAIZ, 'src/app/admin/styles/admin-ui.css'),
  oscuro: path.join(RAIZ, 'src/app/shared/styles/tema-oscuro.css'),
  propuesta: path.join(RAIZ, 'catalogo-visual/propuesta.css'),
};

/* ─────────────────────────── Color y contraste (WCAG 2.x) ─────────────────────────── */

/** Interpreta #rgb, #rgba, #rrggbb, #rrggbbaa, rgb()/rgba(). Devuelve {r,g,b,a} (0–255, a en 0–1) o null. */
export function analizarColor(texto) {
  const t = String(texto ?? '').trim().toLowerCase();
  let m = t.match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/);
  if (m) {
    let h = m[1];
    if (h.length <= 4) h = [...h].map((c) => c + c).join('');
    const n = (i) => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
  }
  m = t.match(/^rgba?\(([^)]+)\)$/);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean);
    const num = (v) => (v.endsWith('%') ? (parseFloat(v) / 100) * 255 : parseFloat(v));
    const alfa = p[3] === undefined ? 1 : p[3].endsWith('%') ? parseFloat(p[3]) / 100 : parseFloat(p[3]);
    const c = { r: num(p[0]), g: num(p[1]), b: num(p[2]), a: alfa };
    return [c.r, c.g, c.b, c.a].every(Number.isFinite) ? c : null;
  }
  return null;
}

/** Pone un color con transparencia sobre un fondo opaco. */
export function componer(color, fondo) {
  if (color.a >= 1) return { ...color, a: 1 };
  const a = color.a;
  return { r: color.r * a + fondo.r * (1 - a), g: color.g * a + fondo.g * (1 - a), b: color.b * a + fondo.b * (1 - a), a: 1 };
}

/** Luminancia relativa (WCAG). */
export function luminancia({ r, g, b }) {
  const f = (v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** Razón de contraste entre dos colores opacos: de 1 a 21. */
export function razonContraste(a, b) {
  const la = luminancia(a);
  const lb = luminancia(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/* ─────────────────────────── Lectura de tokens del CSS ─────────────────────────── */

const quitarComentarios = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const normalizarSelector = (s) => s.replace(/\s+/g, ' ').replace(/\s*([[\]=>~+,])\s*/g, '$1').replace(/"/g, "'").trim().toLowerCase();

function cierreDeBloque(css, apertura) {
  let nivel = 0;
  for (let i = apertura; i < css.length; i++) {
    const c = css[i];
    if (c === '{') nivel++;
    else if (c === '}' && --nivel === 0) return i;
  }
  return css.length;
}

/** Declaraciones `--token: valor` del primer nivel de un cuerpo de regla (ignora bloques anidados). */
function declaraciones(cuerpo) {
  const res = new Map();
  let nivelLlave = 0;
  let nivelParen = 0;
  let actual = '';
  const volcar = () => {
    const m = actual.match(/^\s*(--[\w-]+)\s*:\s*([\s\S]*?)\s*$/);
    if (m) res.set(m[1], m[2].replace(/\s*!important\s*$/i, '').trim());
    actual = '';
  };
  for (const c of cuerpo) {
    if (c === '{') nivelLlave++;
    if (nivelLlave === 0) {
      if (c === '(') nivelParen++;
      else if (c === ')') nivelParen--;
      if (c === ';' && nivelParen === 0) {
        volcar();
        continue;
      }
      actual += c;
    }
    if (c === '}') nivelLlave--;
  }
  volcar();
  return res;
}

/**
 * Bloques de un CSS: Map(selector normalizado → Map(token → valor)). Entra en @layer, @media, @supports y @container;
 * salta @keyframes y @font-face. Si un selector aparece varias veces, el último valor de cada token gana.
 */
export function leerTokens(css) {
  const limpio = quitarComentarios(css);
  const bloques = new Map();
  const recorrer = (texto) => {
    let pos = 0;
    while (pos < texto.length) {
      const llave = texto.indexOf('{', pos);
      if (llave === -1) break;
      const finPrevio = Math.max(texto.lastIndexOf('}', llave), texto.lastIndexOf(';', llave), pos - 1);
      const selector = texto.slice(finPrevio + 1, llave).trim();
      const cierre = cierreDeBloque(texto, llave);
      const cuerpo = texto.slice(llave + 1, cierre);
      if (selector.startsWith('@')) {
        if (!/^@(keyframes|-webkit-keyframes|font-face|property)\b/.test(selector)) recorrer(cuerpo);
      } else if (selector) {
        const clave = normalizarSelector(selector);
        const previo = bloques.get(clave) ?? new Map();
        for (const [k, v] of declaraciones(cuerpo)) previo.set(k, v);
        bloques.set(clave, previo);
      }
      pos = cierre + 1;
    }
  };
  recorrer(limpio);
  return bloques;
}

const SEL_CLARO = normalizarSelector(':root');
const SEL_OSCURO = normalizarSelector(":root[data-tema='oscuro']");
const SEL_PROPUESTA = normalizarSelector('.propuesta');
const SEL_PROPUESTA_OSCURO = normalizarSelector(":root[data-tema='oscuro'] .propuesta");

function fusionar(destino, origen) {
  if (origen) for (const [k, v] of origen) destino.set(k, v);
  return destino;
}

/**
 * Tokens vigentes para un alcance y un tema, en el orden de la cascada de la app (tokens.css → admin-ui.css →
 * tema-oscuro.css) y, en la propuesta, `.propuesta` encima. `textos` permite pasar el CSS ya leído (para las pruebas).
 */
export function construirContexto({ alcance, tema, textos }) {
  const bloques = (clave) => (textos[clave] ? leerTokens(textos[clave]) : new Map());
  const tokens = bloques('tokens');
  const admin = bloques('admin');
  const oscuro = bloques('oscuro');
  const propuesta = bloques('propuesta');
  const mapa = new Map();
  fusionar(mapa, tokens.get(SEL_CLARO));
  fusionar(mapa, admin.get(SEL_CLARO));
  if (tema === 'oscuro') fusionar(mapa, oscuro.get(SEL_OSCURO));
  if (alcance === 'propuesta') {
    fusionar(mapa, propuesta.get(SEL_PROPUESTA));
    if (tema === 'oscuro') fusionar(mapa, propuesta.get(SEL_PROPUESTA_OSCURO));
  }
  return mapa;
}

/** Resuelve un valor: color literal, `var(--x)` (con respaldo) o un token. Devuelve un color {r,g,b,a} o null. */
export function resolverColor(valor, mapa, profundidad = 0) {
  if (profundidad > 12 || valor == null) return null;
  let v = String(valor).trim();
  if (v.startsWith('--')) v = `var(${v})`;
  const m = v.match(/^var\(\s*(--[\w-]+)\s*(?:,\s*([\s\S]+))?\)$/);
  if (m) {
    const definido = mapa.get(m[1]);
    if (definido !== undefined) return resolverColor(definido, mapa, profundidad + 1);
    return m[2] !== undefined ? resolverColor(m[2], mapa, profundidad + 1) : null;
  }
  return analizarColor(v);
}

/* ─────────────────────────── Lista declarada de pares ─────────────────────────── */

const TEXTO = 4.5;
const CONTROL = 3;

/**
 * Cada par: texto (≥ 4,5) o control/icono (≥ 3).
 *   alcance: 'hoy' | 'propuesta' · fg y bg: token (--x) o color literal · minimo: 4,5 o 3 · nota: para qué sirve.
 * Los pares de «hoy» miden los tokens tal cual están: los que no pasan son deuda conocida, no un error del verificador.
 */
export const PARES = [
  /* ── Hoy: texto ────────────────────────────────────────────────────────────────────────────────────────── */
  { alcance: 'hoy', id: 'texto', fg: '--adm-texto', bg: '--adm-superficie', minimo: TEXTO, nota: 'Texto de cuerpo' },
  { alcance: 'hoy', id: 'texto-2', fg: '--adm-texto-2', bg: '--adm-superficie', minimo: TEXTO, nota: 'Celdas de tabla' },
  { alcance: 'hoy', id: 'texto-suave', fg: '--adm-texto-suave', bg: '--adm-superficie', minimo: TEXTO, nota: 'Ayudas y subtítulos' },
  { alcance: 'hoy', id: 'texto-tenue', fg: '--adm-texto-tenue', bg: '--adm-superficie', minimo: TEXTO, nota: 'Placeholders y «opcional»' },
  { alcance: 'hoy', id: 'texto-tenue-s2', fg: '--adm-texto-tenue', bg: '--adm-superficie-2', minimo: TEXTO, nota: '«opcional» sobre bloque o pie' },
  { alcance: 'hoy', id: 'cabecera-tabla', fg: '--adm-platino-5', bg: '--adm-platino-2', minimo: TEXTO, nota: 'Cabecera de tabla (V1: platino 5 sobre platino 2)' },
  { alcance: 'hoy', id: 'marca-texto', fg: '--adm-marca-texto', bg: '--adm-superficie', minimo: TEXTO, nota: 'Oro como texto y enlace' },
  { alcance: 'hoy', id: 'marca-texto-claro', fg: '--adm-marca-osc', bg: '--adm-marca-claro', minimo: TEXTO, nota: 'Insignia dorada y texto sobre el fondo de «activo» (V1: paso 5 sobre paso 1; el paso 4 no llega)' },
  // Informativo: dos pastillas de ventas.component.css (líneas 101 y 146) y dos hover de inventario.component.css ponen
  // --adm-marca-texto (oro 4) sobre --adm-marca-claro (oro 1): 4,26 (antes 4,04). Se arregla en su hoja (V5), no en el token.
  { alcance: 'hoy', id: 'marca-texto-claro-pantallas', fg: '--adm-marca-texto', bg: '--adm-marca-claro', minimo: TEXTO, informativo: true, nota: 'Oro 4 sobre oro 1 en hojas de pantalla (Vender, Inventario): cambiar a --adm-marca-osc en V5' },
  { alcance: 'hoy', id: 'primario', fg: '--adm-primario-texto', bg: '--adm-primario', minimo: TEXTO, nota: 'Botón grafito' },
  { alcance: 'hoy', id: 'boton-oro', fg: '--adm-sobre-oro', bg: '--adm-marca', minimo: TEXTO, nota: 'Botón crear o guardar (letra grafito sobre oro)' },
  { alcance: 'hoy', id: 'peligro-texto', fg: '--adm-peligro-texto', bg: '--adm-superficie', minimo: TEXTO, nota: 'Error y eliminar' },
  { alcance: 'hoy', id: 'peligro-claro', fg: '--adm-peligro-texto', bg: '--adm-peligro-claro', minimo: TEXTO, nota: 'Error sobre su fondo tenue' },
  { alcance: 'hoy', id: 'exito-texto', fg: '--adm-exito-texto', bg: '--adm-superficie', minimo: TEXTO, nota: 'Dinero y éxito' },
  { alcance: 'hoy', id: 'exito-claro', fg: '--adm-exito-texto', bg: '--adm-exito-claro', minimo: TEXTO, nota: 'Insignia verde' },
  { alcance: 'hoy', id: 'aviso-claro', fg: '--adm-aviso-texto', bg: '--adm-aviso-claro', minimo: TEXTO, nota: 'Insignia de aviso' },
  { alcance: 'hoy', id: 'info-claro', fg: '--adm-info-texto', bg: '--adm-info-claro', minimo: TEXTO, nota: 'Insignia informativa (platino)' },
  { alcance: 'hoy', id: 'info-texto', fg: '--adm-info', bg: '--adm-superficie', minimo: TEXTO, nota: '--adm-info usado como letra en Vender, ticket y roles' },
  { alcance: 'hoy', id: 'boton-peligro', fg: '#ffffff', bg: '--adm-peligro-solido', minimo: TEXTO, nota: 'Botón eliminar' },
  // V3 · Avisos y confirmaciones
  { alcance: 'hoy', id: 'toast-exito-icono', fg: '--adm-oro-5', bg: '--adm-oro-1', minimo: TEXTO, nota: 'Toast de éxito y diálogo de éxito (oro): marca del icono sobre su círculo y contador ×N' },
  { alcance: 'hoy', id: 'toast-info-icono', fg: '--adm-platino-5', bg: '--adm-platino-2', minimo: TEXTO, nota: 'Toast informativo (platino): icono y contador sobre su círculo' },
  { alcance: 'hoy', id: 'toast-destacado-dinero', fg: '#ffffff', bg: '--adm-dinero', minimo: CONTROL, nota: '«Venta cobrada»: icono (no texto) blanco sobre el círculo verde del aviso destacado (el verde es dinero)' },
  { alcance: 'hoy', id: 'banda-error-texto', fg: '--adm-aviso-peligro-texto', bg: '--adm-peligro-claro', minimo: TEXTO, nota: 'app-banda-error: título, motivo y «Reintentar» sobre la banda roja' },
  { alcance: 'hoy', id: 'conservar-texto', fg: '--adm-texto', bg: '--adm-platino-2', minimo: TEXTO, nota: 'Botón «Conservar» del diálogo de confirmación (platino)' },
  { alcance: 'hoy', id: 'conservar-borde', fg: '--adm-platino-4', bg: '--adm-superficie', minimo: CONTROL, nota: 'Borde del botón «Conservar» sobre el diálogo' },
  { alcance: 'hoy', id: 'boton-exito', fg: '#ffffff', bg: '--adm-exito-solido', minimo: TEXTO, nota: 'Botón de dinero' },
  /* ── Hoy: controles e iconos ───────────────────────────────────────────────────────────────────────────── */
  { alcance: 'hoy', id: 'borde-campo', fg: '--adm-borde-control', bg: '--adm-superficie', minimo: CONTROL, nota: 'Borde de campo y de botón secundario (WCAG 1.4.11; V1: --adm-borde-control, antes --adm-borde-fuerte)' },
  { alcance: 'hoy', id: 'interruptor-off', fg: '--adm-interruptor-off', bg: '--adm-superficie', minimo: CONTROL, nota: 'Interruptor apagado' },
  // Informativo desde V1 (igual que «oro-3-trazo»): #b8975a sale del logo y no se toca; no se usa solo para un estado.
  { alcance: 'hoy', id: 'marca-icono', fg: '--adm-marca', bg: '--adm-superficie', minimo: CONTROL, informativo: true, nota: 'Oro de marca como icono, filo o barra: decorativo o con texto al lado' },
  { alcance: 'hoy', id: 'foco', fg: '--adm-foco', bg: '--adm-superficie', minimo: CONTROL, nota: 'Anillo de foco del panel (oro 5; el --hs-foco azul de :root queda para el login)' },
  { alcance: 'hoy', id: 'icono-tenue', fg: '--adm-texto-tenue', bg: '--adm-superficie', minimo: CONTROL, nota: 'Icono inactivo' },

  /* ── Propuesta: texto ──────────────────────────────────────────────────────────────────────────────────── */
  { alcance: 'propuesta', id: 'oro-4-texto', fg: '--adm-oro-4', bg: '--adm-superficie', minimo: TEXTO, nota: 'Oro como texto y enlace (paso 4)' },
  { alcance: 'propuesta', id: 'oro-5-oro-1', fg: '--adm-oro-5', bg: '--adm-oro-1', minimo: TEXTO, nota: 'Texto sobre fondo tenue de oro (toast de éxito, chip)' },
  { alcance: 'propuesta', id: 'oro-5-oro-2', fg: '--adm-oro-5', bg: '--adm-oro-2', minimo: TEXTO, nota: 'Texto sobre relleno suave de oro (botón «Guardado»)' },
  { alcance: 'propuesta', id: 'oro-4-icono-oro-1', fg: '--adm-oro-4', bg: '--adm-oro-1', minimo: CONTROL, nota: 'Icono del título de la ficha sobre su chip tenue de oro (como texto no llega: ahí va el paso 5)' },
  { alcance: 'propuesta', id: 'boton-oro', fg: '--adm-sobre-oro', bg: '--adm-oro-3', minimo: TEXTO, nota: 'Letra grafito sobre el relleno de oro (crear, guardar)' },
  { alcance: 'propuesta', id: 'texto-fila-nueva', fg: '--adm-texto-2', bg: '--adm-oro-1', minimo: TEXTO, nota: 'Celdas de la fila recién creada (fondo oro 1)' },
  { alcance: 'propuesta', id: 'texto-celda-cambiada', fg: '--adm-texto-2', bg: '--adm-oro-2', minimo: TEXTO, nota: 'Celda que cambió sola (fondo oro 2)' },
  { alcance: 'propuesta', id: 'texto-tenue', fg: '--adm-texto-tenue', bg: '--adm-superficie', minimo: TEXTO, nota: 'Placeholders y «opcional»' },
  { alcance: 'propuesta', id: 'texto-tenue-s2', fg: '--adm-texto-tenue', bg: '--adm-superficie-2', minimo: TEXTO, nota: '«opcional» sobre bloque o pie' },
  { alcance: 'propuesta', id: 'texto-tenue-papel', fg: '--adm-texto-tenue', bg: '--adm-fondo', minimo: TEXTO, nota: 'Texto tenue directamente sobre el papel de la página' },
  { alcance: 'propuesta', id: 'platino-5-platino-2', fg: '--adm-platino-5', bg: '--adm-platino-2', minimo: TEXTO, nota: 'Cabecera de tabla y chip neutro' },
  { alcance: 'propuesta', id: 'platino-5-platino-1', fg: '--adm-platino-5', bg: '--adm-platino-1', minimo: TEXTO, nota: 'Texto del pie de ficha y barra de filtros' },
  { alcance: 'propuesta', id: 'platino-5-superficie', fg: '--adm-platino-5', bg: '--adm-superficie', minimo: TEXTO, nota: 'Ayudas y estado «pendiente»' },
  { alcance: 'propuesta', id: 'texto-platino-2', fg: '--adm-texto', bg: '--adm-platino-2', minimo: TEXTO, nota: 'Botón secundario y fila seleccionada' },
  { alcance: 'propuesta', id: 'texto-platino-3', fg: '--adm-texto', bg: '--adm-platino-3', minimo: TEXTO, nota: 'Botón secundario al pasar el ratón' },
  { alcance: 'propuesta', id: 'texto-2-platino-2', fg: '--adm-texto-2', bg: '--adm-platino-2', minimo: TEXTO, nota: 'Celdas de la fila seleccionada' },
  { alcance: 'propuesta', id: 'peligro-texto', fg: '--adm-peligro-texto', bg: '--adm-superficie', minimo: TEXTO, nota: 'Texto del error junto al campo' },
  { alcance: 'propuesta', id: 'peligro-claro', fg: '--adm-peligro-texto', bg: '--adm-peligro-claro', minimo: TEXTO, nota: 'Texto del error sobre el campo marcado y la banda' },
  { alcance: 'propuesta', id: 'boton-peligro', fg: '#ffffff', bg: '--adm-peligro-solido', minimo: TEXTO, nota: 'Botón eliminar y marcador de errores de la regla' },
  /* ── Propuesta: controles e iconos ─────────────────────────────────────────────────────────────────────── */
  { alcance: 'propuesta', id: 'borde-campo', fg: '--adm-borde-control', bg: '--adm-superficie', minimo: CONTROL, nota: 'Borde de campo (platino 4)' },
  { alcance: 'propuesta', id: 'borde-campo-pie', fg: '--adm-borde-control', bg: '--adm-platino-1', minimo: CONTROL, nota: 'Casilla «Crear otro» sobre el pie de platino' },
  { alcance: 'propuesta', id: 'foco-anillo', fg: '--adm-oro-5', bg: '--adm-superficie', minimo: CONTROL, nota: 'Anillo de foco de 2 px con 2 px de separación (oro 5)' },
  { alcance: 'propuesta', id: 'foco-anillo-papel', fg: '--adm-oro-5', bg: '--adm-fondo', minimo: CONTROL, nota: 'Anillo de foco sobre el papel de la página' },
  { alcance: 'propuesta', id: 'foco-campo-borde', fg: '--adm-oro-4', bg: '--adm-superficie', minimo: CONTROL, nota: 'Borde de un campo con foco (oro 4; el halo es decorativo)' },
  { alcance: 'propuesta', id: 'oro-4-icono', fg: '--adm-oro-4', bg: '--adm-superficie', minimo: CONTROL, nota: 'Oro como icono o marca (paso 4)' },
  // Informativo: el oro de marca (#b8975a, sale del logo) no llega a 3:1 sobre blanco. No se usa como trazo con significado
  // (el interruptor encendido usa el paso 4); el filo de la ficha y la regla son decorativos y llevan texto al lado.
  { alcance: 'propuesta', id: 'oro-3-trazo', fg: '--adm-oro-3', bg: '--adm-superficie', minimo: CONTROL, informativo: true, nota: 'Oro de marca (paso 3) como trazo: no usarlo solo para un estado; sí como relleno con letra grafito o filo decorativo' },
  { alcance: 'propuesta', id: 'platino-4-icono', fg: '--adm-platino-4', bg: '--adm-superficie', minimo: CONTROL, nota: 'Icono inactivo y marcador «pendiente»' },
];

/* ─────────────────────────── Evaluación ─────────────────────────── */

function fondoOpaco(mapa) {
  return resolverColor('--adm-superficie', mapa) ?? { r: 255, g: 255, b: 255, a: 1 };
}

/** Evalúa todos los pares para los alcances y temas pedidos. */
export function evaluar({ textos, alcances = ['hoy', 'propuesta'], temas = ['claro', 'oscuro'], pares = PARES }) {
  const resultados = [];
  for (const alcance of alcances) {
    for (const tema of temas) {
      const mapa = construirContexto({ alcance, tema, textos });
      for (const par of pares.filter((p) => p.alcance === alcance)) {
        const base = fondoOpaco(mapa);
        const bg = resolverColor(par.bg, mapa);
        const fgBruto = resolverColor(par.fg, mapa);
        let razon = null;
        let error = null;
        if (!bg || !fgBruto) {
          error = `no se pudo leer ${!fgBruto ? par.fg : par.bg}`;
        } else {
          const fondo = componer(bg, base);
          razon = razonContraste(componer(fgBruto, fondo), fondo);
        }
        resultados.push({
          alcance,
          tema,
          id: par.id,
          fg: par.fg,
          bg: par.bg,
          minimo: par.minimo,
          nota: par.nota,
          razon,
          pasa: razon !== null && razon + 1e-9 >= par.minimo,
          informativo: !!par.informativo,
          error,
        });
      }
    }
  }
  return resultados;
}

/** Lee los CSS de los tokens (la propuesta es opcional: tras V1 deja de existir). */
export function leerTextos(rutas = RUTAS) {
  const textos = {};
  for (const [clave, ruta] of Object.entries(rutas)) {
    if (fs.existsSync(ruta)) textos[clave] = fs.readFileSync(ruta, 'utf8');
    else if (clave !== 'propuesta') throw new Error(`Falta el archivo de tokens: ${ruta}`);
  }
  return textos;
}

const fmt = (n) => (n === null ? '  —  ' : n.toFixed(2).replace('.', ',').padStart(5));

export function tablaTexto(resultados) {
  const filas = resultados.map((r) => [
    r.alcance,
    r.tema,
    r.id,
    `${r.fg} / ${r.bg}`,
    r.minimo === 4.5 ? 'texto' : 'control',
    fmt(r.razon),
    String(r.minimo).replace('.', ','),
    r.error ? 'ERROR' : r.pasa ? 'pasa' : r.informativo ? 'aviso' : 'NO PASA',
  ]);
  const cab = ['alcance', 'tema', 'par', 'texto / fondo', 'tipo', 'razón', 'mín.', 'resultado'];
  const anchos = cab.map((c, i) => Math.max(c.length, ...filas.map((f) => f[i].length)));
  const linea = (f) => f.map((c, i) => c.padEnd(anchos[i])).join('  ');
  return [linea(cab), anchos.map((a) => '─'.repeat(a)).join('  '), ...filas.map(linea)].join('\n');
}

function opcion(args, nombre, porDefecto) {
  const a = args.find((x) => x.startsWith(`--${nombre}=`));
  return a ? a.split('=').slice(1).join('=') : porDefecto;
}

export function principal(args = process.argv.slice(2), salida = console) {
  const alcance = opcion(args, 'alcance', 'todos');
  const tema = opcion(args, 'tema', 'todos');
  if (!['hoy', 'propuesta', 'todos'].includes(alcance) || !['claro', 'oscuro', 'todos'].includes(tema)) {
    salida.error('Uso: contraste-tokens.mjs [--alcance=hoy|propuesta|todos] [--tema=claro|oscuro|todos] [--solo-fallos] [--json]');
    return 2;
  }
  const textos = leerTextos();
  const resultados = evaluar({
    textos,
    alcances: alcance === 'todos' ? ['hoy', 'propuesta'] : [alcance],
    temas: tema === 'todos' ? ['claro', 'oscuro'] : [tema],
  });
  const fallos = resultados.filter((r) => !r.pasa && !r.informativo);
  const avisos = resultados.filter((r) => !r.pasa && r.informativo);
  const mostrar = args.includes('--solo-fallos') ? fallos : resultados;
  if (args.includes('--json')) salida.log(JSON.stringify(resultados, null, 2));
  else {
    if (!textos.propuesta && alcance !== 'hoy') salida.log('Aviso: no existe catalogo-visual/propuesta.css; el alcance «propuesta» se mide contra los tokens reales.');
    salida.log(tablaTexto(mostrar));
    salida.log(`\n${resultados.length} pares comprobados · ${resultados.length - fallos.length - avisos.length} pasan · ${fallos.length} no pasan · ${avisos.length} avisos (informativos, no bloquean)`);
    for (const f of fallos) salida.log(`  ✗ ${f.alcance} · ${f.tema} · ${f.id}: ${f.error ?? `${fmt(f.razon).trim()} < ${f.minimo}`} — ${f.nota}`);
    for (const f of avisos) salida.log(`  ! ${f.alcance} · ${f.tema} · ${f.id}: ${fmt(f.razon).trim()} < ${f.minimo} — ${f.nota}`);
  }
  return fallos.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(principal());
}
