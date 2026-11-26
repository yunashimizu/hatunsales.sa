/**
 * «Crear otro al guardar» (Linear «Create more»): tras un alta la ficha sigue abierta, se limpia
 * lo propio del registro (nombre, código, precio) y se conserva lo que se repite al crear en serie
 * (categoría, marca, unidad, local, proveedor). Cada ficha declara qué conserva.
 *
 * La casilla se recuerda por ficha con `RecientesService` (clave `ficha_crear_otro:<ficha>`), con
 * la decisión V-D5 del plan: apagada por defecto.
 */

/**
 * Modelo para el siguiente alta: todo como en `vacio` salvo las claves de `conservar`, que se
 * copian de `actual`. Devuelve un objeto NUEVO (la ficha detecta el cambio de referencia y vuelve a
 * empezar: huella, errores y foco). Las listas y objetos conservados se copian superficialmente.
 */
export function modeloParaOtro<T extends object>(actual: T, vacio: T, conservar: readonly (keyof T)[] = []): T {
  const siguiente = { ...vacio } as T;
  for (const clave of conservar) {
    const v = actual[clave];
    (siguiente as any)[clave] = Array.isArray(v) ? [...v] : v && typeof v === 'object' ? { ...(v as object) } : v;
  }
  return siguiente;
}

/** Prefijo de la clave en `RecientesService` (lista de un solo elemento: `[true]` o `[false]`). */
export const PREFIJO_CREAR_OTRO = 'ficha_crear_otro:';

/** Tipo de reciente para una ficha: `ficha_crear_otro:marcas`. */
export function claveCrearOtro(ficha: string): `ficha_crear_otro:${string}` {
  return `${PREFIJO_CREAR_OTRO}${ficha.trim() || 'ficha'}`;
}

/** Lee la casilla recordada: solo `true` la enciende (V-D5: apagada por defecto). */
export function leerCrearOtro(recordado: readonly unknown[] | null | undefined): boolean {
  return Array.isArray(recordado) && recordado[0] === true;
}

/** Aviso breve tras crear en serie: «Se creó «Truper». Puede registrar la siguiente.» */
export function avisoCreado(nombre: string | null | undefined, siguiente = 'el siguiente'): string {
  const n = (nombre ?? '').trim();
  return n ? `Se creó «${n}». Puede registrar ${siguiente}.` : `Registro creado. Puede registrar ${siguiente}.`;
}
