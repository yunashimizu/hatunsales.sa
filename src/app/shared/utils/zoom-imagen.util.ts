/**
 * Matemática del visor de fotos (zoom, arrastre y deslizar), sin Angular ni DOM.
 *
 * La foto se dibuja con `translate(x, y) scale(escala)` desde el CENTRO del escenario, así que
 * todos los puntos de este archivo se miden desde ese centro (no desde la esquina). Mantenerlo
 * puro permite probar cada gesto con números en vez de con un navegador.
 */

export interface Punto { x: number; y: number; }
export interface Medidas { ancho: number; alto: number; }
/** Estado del visor: cuánto se amplió y cuánto se movió la foto (en píxeles). */
export interface Vista { escala: number; x: number; y: number; }
export type Direccion = 'anterior' | 'siguiente';

export const ESCALA_MINIMA = 1;
export const ESCALA_MAXIMA = 5;
/** Escala a la que salta el doble toque (o doble clic). */
export const ESCALA_DOBLE_TOQUE = 2.5;
export const VISTA_INICIAL: Vista = { escala: ESCALA_MINIMA, x: 0, y: 0 };

/** `+ 0` convierte un -0 en 0: evita estilos como `translate(-0px)`. */
const limitar = (valor: number, minimo: number, maximo: number): number =>
  Math.min(maximo, Math.max(minimo, valor)) + 0;

export function limitarEscala(escala: number): number {
  return limitar(Number.isFinite(escala) ? escala : ESCALA_MINIMA, ESCALA_MINIMA, ESCALA_MAXIMA);
}

/**
 * Tamaño que ocupa la foto dentro del escenario con `object-fit: contain`
 * (cabe entera, sin deformarse). Sin medidas conocidas se asume que llena el escenario.
 */
export function tamanoContenido(escenario: Medidas, natural: Medidas): Medidas {
  if (!(natural.ancho > 0) || !(natural.alto > 0)) return escenario;
  const razon = Math.min(escenario.ancho / natural.ancho, escenario.alto / natural.alto);
  return { ancho: natural.ancho * razon, alto: natural.alto * razon };
}

/**
 * Evita que al arrastrar se vea el fondo: la foto puede moverse solo lo que sobra de ella
 * fuera del escenario. Con la foto entera a la vista (escala 1) no se mueve nada.
 */
export function limitarDesplazamiento(vista: Vista, escenario: Medidas, contenido: Medidas): Vista {
  const maxX = Math.max(0, (contenido.ancho * vista.escala - escenario.ancho) / 2);
  const maxY = Math.max(0, (contenido.alto * vista.escala - escenario.alto) / 2);
  return { escala: vista.escala, x: limitar(vista.x, -maxX, maxX), y: limitar(vista.y, -maxY, maxY) };
}

/**
 * Cambia la escala dejando FIJO el punto señalado (el dedo, el cursor o el centro del pellizco):
 * lo que estaba bajo ese punto sigue bajo él después de ampliar.
 */
export function zoomEnPunto(vista: Vista, nuevaEscala: number, punto: Punto): Vista {
  const escala = limitarEscala(nuevaEscala);
  const razon = escala / vista.escala;
  return {
    escala,
    x: punto.x - (punto.x - vista.x) * razon,
    y: punto.y - (punto.y - vista.y) * razon,
  };
}

export const distancia = (a: Punto, b: Punto): number => Math.hypot(a.x - b.x, a.y - b.y);
export const puntoMedio = (a: Punto, b: Punto): Punto => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * Decide si un arrastre con un dedo es «pasar a otra foto». Debe ser sobre todo horizontal y
 * cubrir una parte del ancho, o ser un golpe rápido (flick) aunque sea corto.
 * @param dx desplazamiento horizontal en px (negativo = hacia la izquierda)
 * @param dy desplazamiento vertical en px
 * @param ancho ancho del escenario en px
 * @param milisegundos duración del gesto
 */
export function direccionDeslizamiento(
  dx: number,
  dy: number,
  ancho: number,
  milisegundos: number,
): Direccion | null {
  if (Math.abs(dx) <= Math.abs(dy) * 1.2) return null;

  const recorrido = Math.abs(dx);
  const umbral = Math.min(90, Math.max(40, ancho * 0.18));
  const rapido = milisegundos > 0 && recorrido > 30 && recorrido / milisegundos > 0.5;
  if (recorrido < umbral && !rapido) return null;

  return dx < 0 ? 'siguiente' : 'anterior';
}

/** Índice vecino dando la vuelta: después de la última va la primera. */
export function indiceVecino(actual: number, total: number, direccion: Direccion): number {
  if (total <= 0) return 0;
  const paso = direccion === 'siguiente' ? 1 : -1;
  return (actual + paso + total) % total;
}
