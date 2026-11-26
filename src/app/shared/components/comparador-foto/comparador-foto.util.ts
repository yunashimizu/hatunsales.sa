/**
 * Cuentas del comparador «Antes y después»: dónde queda el divisor. Es puro (sin Angular ni DOM).
 * La posición es el porcentaje del ancho, desde la izquierda, que muestra la foto original.
 */

export const POSICION_INICIAL = 50;

/** Entre 0 y 100, sin decimales; algo que no es un número deja el divisor al medio. */
export function limitarPosicion(valor: unknown): number {
  const n = typeof valor === 'string' && valor.trim() === '' ? NaN : Number(valor);
  return Number.isFinite(n) ? Math.round(Math.min(100, Math.max(0, n))) : POSICION_INICIAL;
}

/** Posición que corresponde a un dedo o puntero en `x`, sobre un marco que empieza en `izquierda`. */
export function posicionDePuntero(x: number, izquierda: number, ancho: number): number {
  return ancho > 0 ? limitarPosicion(((x - izquierda) / ancho) * 100) : POSICION_INICIAL;
}

/** `clip-path` de la capa de la original: se ve de la izquierda hasta el divisor. */
export function recorteDeOriginal(posicion: number): string {
  return `inset(0 ${100 - limitarPosicion(posicion)}% 0 0)`;
}

/** Lo que dice el lector de pantalla al mover el divisor. */
export function textoDePosicion(posicion: number): string {
  const p = limitarPosicion(posicion);
  return `${p} % original, ${100 - p} % mejorada`;
}

/** Forma del marco según la foto original, sin dejarlo ni muy aplastado ni muy alto. */
export function proporcionDeMarco(ancho?: number | null, alto?: number | null): number {
  if (!ancho || !alto || ancho <= 0 || alto <= 0) return 1;
  return Math.min(1.6, Math.max(0.8, ancho / alto));
}
