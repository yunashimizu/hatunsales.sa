/**
 * Lógica pura de `app-combo-busqueda` (plan «Escribir menos», 1.4): filtrar, ofrecer «Crear “texto”»,
 * mover la opción activa con el teclado y partir el texto para resaltar lo que coincide.
 *
 * Sin Angular: el componente solo traduce teclas y eventos a estas funciones (spec en Node).
 */
import { contienePalabras, normalizarBusqueda } from './texto-busqueda';

/**
 * Filtra `items` por `texto`: todas las palabras escritas deben aparecer (sin tildes ni mayúsculas, en
 * cualquier orden). Primero los que EMPIEZAN con lo escrito y luego los que lo contienen, cada grupo en el
 * orden de la lista original. Texto vacío = los primeros `limite` tal cual.
 */
export function filtrarOpciones<T>(
  items: readonly T[] | null | undefined,
  texto: string | null | undefined,
  etiquetaDe: (item: T) => string,
  limite = 8,
): T[] {
  const lista = Array.isArray(items) ? items : [];
  const tope = Math.max(0, Math.floor(limite));
  const consulta = normalizarBusqueda(texto);
  if (!consulta) return lista.slice(0, tope);
  const empiezan: T[] = [];
  const contienen: T[] = [];
  for (const item of lista) {
    const etiqueta = normalizarBusqueda(etiquetaDe(item));
    if (!contienePalabras(etiqueta, consulta)) continue;
    (etiqueta.startsWith(consulta) ? empiezan : contienen).push(item);
  }
  return [...empiezan, ...contienen].slice(0, tope);
}

/** Texto limpio para crear: sin espacios repetidos ni en los bordes. */
export function textoParaCrear(texto: string | null | undefined): string {
  return String(texto ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * ¿Se ofrece «Crear “texto”»? Solo si se permite, hay algo escrito (≥ `minimo` letras útiles) y ninguna
 * opción se llama exactamente así (sin tildes ni mayúsculas): «sol» no ofrece crear si ya existe «Sol».
 */
export function ofrecerCrear<T>(
  permitido: boolean,
  texto: string | null | undefined,
  items: readonly T[] | null | undefined,
  etiquetaDe: (item: T) => string,
  minimo = 2,
): boolean {
  if (!permitido) return false;
  const limpio = textoParaCrear(texto);
  if (limpio.length < minimo) return false;
  const clave = normalizarBusqueda(limpio);
  return !(Array.isArray(items) ? items : []).some((i) => normalizarBusqueda(etiquetaDe(i)) === clave);
}

/**
 * Siguiente opción activa con flechas (da la vuelta). `actual = -1` = ninguna.
 * Abajo desde ninguna → la primera; arriba desde ninguna → la última.
 */
export function moverActivo(actual: number, total: number, paso: 1 | -1): number {
  if (total <= 0) return -1;
  if (actual < 0 || actual >= total) return paso === 1 ? 0 : total - 1;
  return (actual + paso + total) % total;
}

export type AccionTecla =
  | { tipo: 'abrir'; activo: number }
  | { tipo: 'mover'; activo: number }
  | { tipo: 'elegir'; activo: number }
  | { tipo: 'cerrar' }
  /** Enter sin opción activa: lo decide quien usa el combo (p. ej. el escáner de Recepción). */
  | { tipo: 'enter-libre' }
  | { tipo: 'nada' };

/**
 * Qué hacer con una tecla. Si la acción no es `nada`, el componente cancela la acción por defecto de la
 * tecla (así Enter con una opción activa no envía la ficha y Esc con la lista abierta no la cierra).
 *
 * @param abierta la lista se ve
 * @param activo  índice de la opción activa (−1 = ninguna)
 * @param total   opciones visibles, contando «Crear “…”»
 */
export function accionTecla(tecla: string, abierta: boolean, activo: number, total: number): AccionTecla {
  switch (tecla) {
    case 'ArrowDown':
      if (!abierta) return { tipo: 'abrir', activo: total > 0 ? 0 : -1 };
      return { tipo: 'mover', activo: moverActivo(activo, total, 1) };
    case 'ArrowUp':
      if (!abierta) return { tipo: 'abrir', activo: total > 0 ? total - 1 : -1 };
      return { tipo: 'mover', activo: moverActivo(activo, total, -1) };
    case 'Home':
      return abierta && total > 0 ? { tipo: 'mover', activo: 0 } : { tipo: 'nada' };
    case 'End':
      return abierta && total > 0 ? { tipo: 'mover', activo: total - 1 } : { tipo: 'nada' };
    case 'Enter':
      if (abierta && activo >= 0 && activo < total) return { tipo: 'elegir', activo };
      return { tipo: 'enter-libre' };
    case 'Escape':
      return abierta ? { tipo: 'cerrar' } : { tipo: 'nada' };
    default:
      return { tipo: 'nada' };
  }
}

export interface TrozoResaltado {
  texto: string;
  /** Este trozo coincide con lo escrito (va en `<mark>`). */
  marca: boolean;
}

/**
 * Parte `etiqueta` en trozos para resaltar cada palabra escrita (sin tildes ni mayúsculas; el texto
 * original se conserva tal cual). Sin coincidencias, un solo trozo sin marca.
 */
export function partesResaltadas(etiqueta: string | null | undefined, texto: string | null | undefined): TrozoResaltado[] {
  const original = String(etiqueta ?? '');
  const palabras = normalizarBusqueda(texto).split(' ').filter(Boolean);
  if (!original || !palabras.length) return [{ texto: original, marca: false }];
  // Versión comparable letra por letra: mismo largo que el original (se quitan tildes carácter a carácter).
  const plano = [...original].map((c) => c.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().charAt(0) || c).join('');
  const marcas = new Array<boolean>(plano.length).fill(false);
  for (const p of palabras) {
    let desde = 0;
    for (;;) {
      const i = plano.indexOf(p, desde);
      if (i < 0) break;
      for (let k = i; k < i + p.length && k < marcas.length; k++) marcas[k] = true;
      desde = i + p.length;
    }
  }
  const trozos: TrozoResaltado[] = [];
  const letras = [...original];
  letras.forEach((c, i) => {
    const ultimo = trozos[trozos.length - 1];
    if (ultimo && ultimo.marca === marcas[i]) ultimo.texto += c;
    else trozos.push({ texto: c, marca: marcas[i] });
  });
  return trozos;
}

/** Texto del estado del combo para lectores de pantalla y para la propia lista. */
export function textoEstadoCombo(estado: 'buscando' | 'vacio' | 'listo', total: number, minimo: number, escrito: string): string {
  if (estado === 'buscando') return 'Buscando…';
  if (estado === 'vacio') {
    const t = textoParaCrear(escrito);
    if (t.length < minimo) return minimo > 1 ? `Escriba al menos ${minimo} letras.` : '';
    return 'Sin resultados.';
  }
  return total === 1 ? '1 resultado.' : `${total} resultados.`;
}
