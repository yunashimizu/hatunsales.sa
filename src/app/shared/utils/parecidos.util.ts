/**
 * «Parecidos»: avisar ANTES de crear un producto que quizá ya existe (plan «Escribir menos», 2.4).
 *
 * Las primeras funciones salieron tal cual del alta rápida del punto de venta
 * (`ventas/producto-rapido/alta-rapida.util.ts`, que ahora las reexporta: el POS no cambia). La ficha
 * completa de Productos usa además `buscarParecidos`, que mira nombre, SKU y código de barras.
 *
 * Puro: sin Angular ni HTTP (spec en Node).
 */

/**
 * Misma normalización que `generarSlug` del backend
 * (hatunsales/src/bussnies/Bussnies/producto.bussnies.ts): NFD, sin marcas
 * diacríticas (tildes y la eñe pasan a n), minúsculas, todo lo que no sea
 * a-z / 0-9 se vuelve un guion, sin guiones en los bordes y recorte a 120.
 *
 * Dos nombres que dan la misma clave chocan en el slug de la tienda web, así
 * que esta clave es la que decide si un producto ya existe.
 */
export function normalizarNombre(nombre: string | null | undefined): string {
  return (nombre ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

/** El nombre debe dejar al menos un carácter útil tras normalizar (si no, el slug sale vacío). */
export function nombreTieneContenido(nombre: string | null | undefined): boolean {
  return normalizarNombre(nombre).length > 0;
}

/** Quita espacios de los bordes y colapsa los repetidos del medio. */
export function limpiarNombre(nombre: string | null | undefined): string {
  return (nombre ?? '').replace(/\s+/g, ' ').trim();
}

/** Dos nombres son «el mismo producto» cuando su clave normalizada coincide y no está vacía. */
export function sonMismoNombre(a: string | null | undefined, b: string | null | undefined): boolean {
  const clave = normalizarNombre(a);
  return clave.length > 0 && clave === normalizarNombre(b);
}

/** Busca entre los candidatos uno cuyo nombre sea idéntico al escrito (tras normalizar). */
export function buscarDuplicadoExacto<T extends { nombre: string }>(
  nombre: string,
  candidatos: readonly T[],
): T | null {
  const clave = normalizarNombre(nombre);
  if (!clave) return null;
  return candidatos.find((c) => normalizarNombre(c.nombre) === clave) ?? null;
}

/** Texto plano para comparar «contiene»: sin tildes, en minúsculas y con espacios simples. */
function textoPlano(texto: string | null | undefined): string {
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** ¿El nombre del producto contiene lo que se está escribiendo (sin importar tildes ni mayúsculas)? */
export function coincideConTexto(nombreProducto: string | null | undefined, texto: string | null | undefined): boolean {
  const buscado = textoPlano(texto);
  if (!buscado) return false;
  return textoPlano(nombreProducto).includes(buscado);
}

/**
 * Junta varias listas de productos (local, servidor…) sin repetir ids, pone
 * primero los de nombre idéntico y recorta al límite.
 */
export function combinarParecidos<T extends { id_producto: number; nombre: string }>(
  nombre: string,
  listas: readonly (readonly T[])[],
  limite = 3,
): T[] {
  const vistos = new Set<number>();
  const todos: T[] = [];
  for (const lista of listas) {
    for (const producto of lista) {
      const id = Number(producto.id_producto);
      if (vistos.has(id)) continue;
      vistos.add(id);
      todos.push(producto);
    }
  }
  const clave = normalizarNombre(nombre);
  const exactos = clave ? todos.filter((p) => normalizarNombre(p.nombre) === clave) : [];
  const resto = todos.filter((p) => !exactos.includes(p));
  return [...exactos, ...resto].slice(0, Math.max(0, limite));
}

/* ── Ficha completa de Productos ────────────────────────────────────────────────────────────── */

/** Lo que se necesita de cada producto del catálogo. */
export interface CandidatoParecido {
  id_producto: number;
  nombre: string;
  sku?: string | null;
  codigo_barras?: string | null;
}

/** Lo que se está escribiendo en la ficha. `excluir` = el id del producto que se edita. */
export interface EntradaParecidos {
  nombre?: string | null;
  sku?: string | null;
  codigo_barras?: string | null;
  excluir?: number | null;
}

/**
 * Por qué se parece, de más grave a menos: el mismo código de barras o el mismo SKU no deberían
 * repetirse nunca; el mismo nombre choca en el slug de la tienda; el nombre parecido solo avisa.
 */
export type MotivoParecido = 'mismo-codigo' | 'mismo-sku' | 'mismo-nombre' | 'nombre-parecido';

export interface Parecido<T> {
  producto: T;
  motivo: MotivoParecido;
}

export const TEXTO_MOTIVO: Record<MotivoParecido, string> = {
  'mismo-codigo': 'Mismo código de barras',
  'mismo-sku': 'Mismo SKU',
  'mismo-nombre': 'Mismo nombre',
  'nombre-parecido': 'Nombre parecido',
};

/** Palabras del nombre según el slug («42,5 kg» y «42.5 KG» dan las mismas: 42, 5, kg). */
function palabras(nombre: string | null | undefined): string[] {
  return normalizarNombre(nombre).split('-').filter(Boolean);
}

/**
 * ¿El nombre `candidato` se parece a lo escrito? Sí si contiene todas las palabras escritas (la última
 * puede estar a medias, porque se está escribiendo) o si comparten al menos dos palabras de dos letras o
 * más y esas son el 60 % de las del nombre más largo. Devuelve una nota de 0 a 1 (0 = no se parece).
 */
export function notaParecido(escrito: string | null | undefined, candidato: string | null | undefined): number {
  const a = palabras(escrito);
  const b = palabras(candidato);
  if (!a.length || !b.length || normalizarNombre(escrito).length < 3) return 0;
  const todas = a.every((p, i) => (i === a.length - 1 ? b.some((q) => q.startsWith(p)) : b.includes(p)));
  const utiles = (xs: string[]) => xs.filter((p) => p.length >= 2 || /\d/.test(p));
  const compartidas = utiles(a).filter((p) => b.includes(p)).length;
  const proporcion = compartidas / Math.max(utiles(a).length, utiles(b).length, 1);
  if (todas) return Math.max(0.6, proporcion);
  return compartidas >= 2 && proporcion >= 0.6 ? proporcion : 0;
}

/**
 * Productos del catálogo que se parecen a lo escrito en la ficha: primero los que repiten el código
 * de barras o el SKU (exactos, sin mayúsculas ni espacios de los bordes), luego los de nombre idéntico y
 * al final los de nombre parecido (mejor nota primero). Nunca el propio producto que se edita.
 */
export function buscarParecidos<T extends CandidatoParecido>(
  entrada: EntradaParecidos,
  catalogo: readonly T[] | null | undefined,
  limite = 3,
): Parecido<T>[] {
  const lista = Array.isArray(catalogo) ? catalogo : [];
  const excluir = entrada.excluir == null ? null : String(entrada.excluir);
  const codigo = String(entrada.codigo_barras ?? '').trim();
  const sku = String(entrada.sku ?? '').trim().toLowerCase();
  const nombre = limpiarNombre(entrada.nombre);

  const porCodigo: Parecido<T>[] = [];
  const porSku: Parecido<T>[] = [];
  const porNombre: Parecido<T>[] = [];
  const parecidos: { p: Parecido<T>; nota: number }[] = [];
  for (const producto of lista) {
    if (excluir !== null && String(producto.id_producto) === excluir) continue;
    if (codigo && String(producto.codigo_barras ?? '').trim() === codigo) {
      porCodigo.push({ producto, motivo: 'mismo-codigo' });
    } else if (sku && String(producto.sku ?? '').trim().toLowerCase() === sku) {
      porSku.push({ producto, motivo: 'mismo-sku' });
    } else if (nombre && sonMismoNombre(nombre, producto.nombre)) {
      porNombre.push({ producto, motivo: 'mismo-nombre' });
    } else if (nombre) {
      const nota = notaParecido(nombre, producto.nombre);
      if (nota > 0) parecidos.push({ p: { producto, motivo: 'nombre-parecido' }, nota });
    }
  }
  parecidos.sort((x, y) => y.nota - x.nota);
  return [...porCodigo, ...porSku, ...porNombre, ...parecidos.map((x) => x.p)].slice(0, Math.max(0, limite));
}

/** El primer producto que ya usa ese SKU (otro que el que se edita), o null. Para el error junto al campo. */
export function skuEnUso<T extends CandidatoParecido>(sku: string | null | undefined, catalogo: readonly T[], excluir?: number | null): T | null {
  const s = String(sku ?? '').trim().toLowerCase();
  if (!s) return null;
  return catalogo.find((p) => String(p.id_producto) !== String(excluir ?? '') && String(p.sku ?? '').trim().toLowerCase() === s) ?? null;
}

/** El primer producto que ya usa ese código de barras (otro que el que se edita), o null. */
export function codigoEnUso<T extends CandidatoParecido>(codigo: string | null | undefined, catalogo: readonly T[], excluir?: number | null): T | null {
  const c = String(codigo ?? '').trim();
  if (!c) return null;
  return catalogo.find((p) => String(p.id_producto) !== String(excluir ?? '') && String(p.codigo_barras ?? '').trim() === c) ?? null;
}
