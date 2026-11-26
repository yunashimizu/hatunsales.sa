/**
 * Ayudas puras de la ficha de Productos (Tanda C2): código SUNAT sugerido (2.5), «Duplicar» (2.7),
 * SKU sugerido (2.8) y margen recordado por categoría (2.6). Sin Angular (spec en Node).
 */
import { buscarClases, ClaseCatalogo25, normalizarBusqueda } from '../../../template/facturacion-sunat/productos-sin-codigo/catalogo-sunat-25';

/* ── 2.5 Código SUNAT sugerido ─────────────────────────────────────────────────────────────── */

/** Palabras que no dicen qué es el producto (medidas, unidades, conectores). */
const VACIAS = new Set([
  'de', 'del', 'la', 'el', 'los', 'las', 'para', 'con', 'sin', 'por', 'y', 'en', 'x', 'tipo', 'kg', 'gr', 'g', 'mm',
  'cm', 'mt', 'mts', 'm', 'lt', 'lts', 'l', 'ml', 'gl', 'gln', 'galon', 'pulg', 'pul', 'oz', 'und', 'unid', 'unidad',
  'paq', 'pqt', 'caja', 'bolsa', 'rollo', 'juego', 'set', 'modelo', 'mod', 'marca', 'color', 'blanco', 'negro', 'rojo',
  'azul', 'verde', 'gris', 'amarillo', 'chico', 'mediano', 'grande', 'nuevo', 'nueva', 'pro', 'plus',
]);

/** Palabras útiles de un nombre, en orden (sin cifras, sin medidas, de 3 letras o más). */
export function palabrasClave(texto: string | null | undefined): string[] {
  const vistas = new Set<string>();
  return normalizarBusqueda(String(texto ?? ''))
    .split(' ')
    .filter((p) => p.length >= 3 && !/\d/.test(p) && !VACIAS.has(p))
    .filter((p) => (vistas.has(p) ? false : (vistas.add(p), true)));
}

export interface SugerenciaSunat {
  clases: ClaseCatalogo25[];
  /** De dónde salió: del nombre del producto o, si no hubo nada, de la categoría. */
  origen: 'nombre' | 'categoria' | null;
}

/** Más específica primero: una clase (xxxxxx00 con familia) antes que una familia o segmento (xx0000xx). */
function especifica(c: ClaseCatalogo25): boolean {
  return !c.codigo.endsWith('0000');
}

/**
 * Sugiere clases del catálogo 25 con `buscarClases`: primero con el nombre entero; si no hay nada,
 * palabra por palabra (las que aparecen con más palabras del nombre van primero; a igualdad, una de cada
 * palabra por turno, para que «Tubo PVC» muestre tubos y PVC). Si el nombre no da nada, lo mismo con el
 * nombre de la categoría. Nunca inventa: si nada coincide, lista vacía.
 */
export function sugerirCodigoSunat(
  clases: readonly ClaseCatalogo25[],
  nombre: string | null | undefined,
  categoria?: string | null,
  limite = 3,
): SugerenciaSunat {
  const desde = (texto: string | null | undefined): ClaseCatalogo25[] => {
    const entero = buscarClases(clases, String(texto ?? ''), limite);
    if (entero.length) return [...entero].sort((a, b) => Number(especifica(b)) - Number(especifica(a)));
    const palabras = palabrasClave(texto);
    if (!palabras.length) return [];
    // Cada palabra debe ser una palabra ENTERA de la clase (o su plural): «sol» no es «soldadura»,
    // «taladro» sí encuentra «taladros».
    const empiezaPalabra = (c: ClaseCatalogo25, p: string) => {
      const r = p.length > 3 && p.endsWith('s') ? p.slice(0, -1) : p;
      return normalizarBusqueda(c.nombre).split(' ').some((w) => w === r || w === `${r}s` || w === `${r}es`);
    };
    const porPalabra = palabras.map((p) => buscarClases(clases, p, 20).filter((c) => empiezaPalabra(c, p)));
    const cuenta = new Map<string, number>();
    porPalabra.flat().forEach((c) => cuenta.set(c.codigo, (cuenta.get(c.codigo) ?? 0) + 1));
    const elegidas: ClaseCatalogo25[] = [];
    const ya = new Set<string>();
    const poner = (c: ClaseCatalogo25) => { if (!ya.has(c.codigo)) { ya.add(c.codigo); elegidas.push(c); } };
    // Varias palabras a la vez.
    porPalabra.flat().filter((c) => (cuenta.get(c.codigo) ?? 0) >= 2).sort((a, b) => (cuenta.get(b.codigo)! - cuenta.get(a.codigo)!)).forEach(poner);
    // Por turnos: la mejor de cada palabra (específicas primero).
    const colas = porPalabra.map((l) => [...l].sort((a, b) => Number(especifica(b)) - Number(especifica(a))));
    for (let ronda = 0; elegidas.length < limite && colas.some((c) => c.length > ronda); ronda++) {
      for (const cola of colas) if (cola[ronda]) poner(cola[ronda]);
    }
    return elegidas;
  };
  const porNombre = desde(nombre).slice(0, limite);
  if (porNombre.length) return { clases: porNombre, origen: 'nombre' };
  const porCategoria = categoria ? desde(categoria).slice(0, limite) : [];
  return { clases: porCategoria, origen: porCategoria.length ? 'categoria' : null };
}

/* ── 2.7 Duplicar ──────────────────────────────────────────────────────────────────────────── */

export interface ProductoCopiable {
  nombre: string;
  descripcion?: string | null;
  descripcion_corta?: string | null;
  codigo_sunat?: string | null;
  precio_compra?: number | string | null;
  precio_venta?: number | string | null;
  descuento?: number | string | null;
  unidad_medida?: string | null;
  id_categoria?: number | null;
  id_marca?: number | null;
  estado?: boolean | null;
  destacado?: boolean | null;
}

/** Sufijo del nombre de la copia. */
export const SUFIJO_COPIA = ' (copia)';

/**
 * Ficha nueva a partir de un producto: mismos precios, categoría, marca, unidad, código SUNAT y
 * descripciones; SIN SKU, SIN código de barras, SIN stock y sin fotos (son de cada artículo). El nombre
 * lleva « (copia)» para que no choque con el original en la tienda (mismo slug).
 */
export function copiaDeProducto(p: ProductoCopiable) {
  const num = (v: unknown) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? undefined : Number(v));
  return {
    nombre: `${String(p.nombre ?? '').replace(/\s+/g, ' ').trim()}${SUFIJO_COPIA}`.slice(0, 200),
    descripcion: p.descripcion ?? '',
    descripcion_corta: p.descripcion_corta ?? '',
    codigo_barras: '',
    sku: '',
    codigo_sunat: p.codigo_sunat ?? '',
    precio_compra: num(p.precio_compra),
    precio_venta: num(p.precio_venta),
    descuento: num(p.descuento) ?? 0,
    unidad_medida: p.unidad_medida || 'NIU',
    id_categoria: p.id_categoria ?? undefined,
    id_marca: p.id_marca ?? undefined,
    estado: p.estado !== false,
    destacado: false,
    stock: undefined as number | undefined,
  };
}

/* ── 2.8 SKU sugerido ──────────────────────────────────────────────────────────────────────── */

/**
 * Lee la respuesta de `GET producto/siguiente-sku` sin fiarse de su forma (`{ sugerencia, prefijo, correlativo }`, que es la real del back, o `{ sku }`, `{ siguiente }`,
 * `{ data: { sku } }` o el texto solo). Algo que no parezca un SKU (vacío, más de 60, con espacios) = null.
 */
export function leerSkuSugerido(respuesta: unknown): string | null {
  const r = respuesta as any;
  const crudo = typeof r === 'string' ? r : r?.sugerencia ?? r?.sku ?? r?.siguiente ?? r?.siguiente_sku ?? r?.data?.sku ?? null;
  const t = typeof crudo === 'string' ? crudo.trim() : '';
  return t && t.length <= 60 && !/\s/.test(t) ? t : null;
}

/* ── 2.6 Margen recordado por categoría ────────────────────────────────────────────────────── */

export interface MargenCategoria {
  id: number;
  margen: number;
}

/** El margen recordado de esa categoría, o null. */
export function margenRecordado(lista: readonly unknown[] | null | undefined, idCategoria: unknown): number | null {
  const id = Number(idCategoria);
  if (!Number.isFinite(id) || id <= 0 || !Array.isArray(lista)) return null;
  const fila = lista.find((x: any) => Number(x?.id) === id) as MargenCategoria | undefined;
  const m = Number(fila?.margen);
  return fila && Number.isFinite(m) && m > -99 && m < 100 ? m : null;
}
