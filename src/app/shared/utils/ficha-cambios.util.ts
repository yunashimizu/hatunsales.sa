/**
 * Guardia de cambios de la ficha: ¿lo que hay escrito difiere de lo que había al abrir?
 *
 * Puro (sin Angular ni DOM): la directiva `appFicha` toma una `instantanea()` del modelo al abrir
 * (y cada vez que la pantalla le pasa un modelo nuevo) y, antes de cerrar, pregunta `hayCambios()`.
 *
 * Qué NO cuenta como cambio (lo que el usuario no percibe como «escribí algo»):
 * - espacios en los extremos de un texto («Truper » = «Truper»);
 * - vacío, null y undefined entre sí (un campo opcional que nunca se tocó y uno que se borró);
 * - el orden de las claves del objeto.
 * Sí cuenta: un número distinto, un booleano distinto, un elemento más en una lista.
 */

/** Valor normalizado y serializable, comparable con `===` tras `JSON.stringify`. */
function normalizar(valor: unknown, vistos: WeakSet<object>): unknown {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === 'string') {
    const t = valor.trim();
    return t === '' ? null : t;
  }
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null;
  if (typeof valor === 'boolean') return valor;
  if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? null : valor.toISOString();
  if (typeof valor === 'function' || typeof valor === 'symbol') return null;
  if (typeof valor === 'bigint') return String(valor);
  if (typeof valor === 'object') {
    if (vistos.has(valor as object)) return null; // referencia circular: no se compara más hondo
    vistos.add(valor as object);
    if (Array.isArray(valor)) return valor.map((v) => normalizar(v, vistos));
    const salida: Record<string, unknown> = {};
    for (const clave of Object.keys(valor as Record<string, unknown>).sort()) {
      const v = normalizar((valor as Record<string, unknown>)[clave], vistos);
      if (v !== null) salida[clave] = v; // una clave vacía equivale a no tenerla
    }
    return salida;
  }
  return null;
}

/** Huella estable del modelo: dos modelos «iguales para el usuario» dan el mismo texto. */
export function instantanea(modelo: unknown): string {
  return JSON.stringify(normalizar(modelo, new WeakSet())) ?? 'null';
}

/** true si `actual` difiere de la huella tomada al abrir. Sin huella (ficha sin modelo) nunca hay cambios. */
export function hayCambios(huellaInicial: string | null | undefined, actual: unknown): boolean {
  if (huellaInicial === null || huellaInicial === undefined) return false;
  return instantanea(actual) !== huellaInicial;
}

/** Textos de la pregunta antes de descartar (uno solo para todo el panel). */
export const TEXTOS_DESCARTE = Object.freeze({
  titulo: '¿Descartar los cambios?',
  mensaje: 'Lo que escribió en esta ficha se perderá.',
  descartar: 'Descartar',
  seguir: 'Seguir editando',
});
