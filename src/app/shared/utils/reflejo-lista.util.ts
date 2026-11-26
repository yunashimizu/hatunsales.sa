/**
 * Reflejo en la lista tras guardar una ficha: la fila se inserta o se actualiza EN MEMORIA, se lleva
 * a la vista y se resalta en oro (`adm-recien-creado`). Se acaba el «recargar toda la lista» (A6).
 *
 * Puro: `reflejarFila` no muta la lista (devuelve otra) y `Resaltado` recibe su temporizador.
 */
import { TEMPORIZADOR_REAL, Temporizador } from './guardado.util';

export interface ReflejoFila<T> {
  /** Lista nueva (referencia distinta: OnPush y los memos la notan). */
  lista: T[];
  /** true si la fila no estaba (alta); false si se actualizó en su sitio. */
  nueva: boolean;
  /** Posición de la fila en la lista devuelta. */
  indice: number;
}

export interface OpcionesReflejo<T> {
  /** Dónde va una fila nueva: arriba (por defecto, lo último creado se ve primero) o al final. */
  posicion?: 'inicio' | 'final';
  /** Cómo mezclar la fila que ya estaba con la que llegó (por defecto: `{ ...antes, ...ahora }`). */
  fusionar?: (antes: T, ahora: T) => T;
}

/**
 * Inserta o actualiza `fila` en `lista` buscando por `id` (los ids se comparan como texto, así
 * `7` y `'7'` son la misma fila, como llegan a veces del servidor).
 */
export function reflejarFila<T>(
  lista: readonly T[] | null | undefined,
  fila: T,
  id: (x: T) => unknown,
  opciones: OpcionesReflejo<T> = {},
): ReflejoFila<T> {
  const base = Array.isArray(lista) ? [...lista] : [];
  const clave = String(id(fila));
  const indice = base.findIndex((x) => String(id(x)) === clave);
  if (indice >= 0) {
    base[indice] = opciones.fusionar ? opciones.fusionar(base[indice], fila) : { ...base[indice], ...fila };
    return { lista: base, nueva: false, indice };
  }
  if (opciones.posicion === 'final') {
    base.push(fila);
    return { lista: base, nueva: true, indice: base.length - 1 };
  }
  return { lista: [fila, ...base], nueva: true, indice: 0 };
}

/** Quita la fila de `id` (tras eliminar). */
export function quitarFila<T>(lista: readonly T[] | null | undefined, valorId: unknown, id: (x: T) => unknown): T[] {
  const clave = String(valorId);
  return (Array.isArray(lista) ? lista : []).filter((x) => String(id(x)) !== clave);
}

/** Página (desde 1) donde cae la posición `indice` de una lista paginada; 1 si no está. */
export function paginaDeIndice(indice: number, porPagina: number): number {
  if (!Number.isFinite(indice) || indice < 0 || !Number.isFinite(porPagina) || porPagina <= 0) return 1;
  return Math.floor(indice / porPagina) + 1;
}

/** Atributo que identifica la fila en el DOM para llevarla a la vista y enfocarla tras un alta. */
export const ATRIBUTO_FILA = 'data-fila';

/** Selector CSS de la fila con ese id: `[data-fila="7"]`. */
export function selectorFila(valorId: unknown): string {
  return `[${ATRIBUTO_FILA}="${String(valorId).replace(/["\\]/g, '\\$&')}"]`;
}

/** Lo que dura el resaltado en la lista: la animación dorada de 2 s más un margen (§3.5). */
export const DURACION_RESALTADO_MS = 2600;

/**
 * Qué fila está resaltada. Marcar otra reinicia el reloj; al terminar vuelve a null.
 *
 *   readonly resaltado = new Resaltado(() => this.cdr.markForCheck());
 *   [class.adm-recien-creado]="resaltado.es(m.id_marca)"
 */
export class Resaltado {
  private actual: string | null = null;
  private reloj: unknown = null;

  constructor(
    private readonly alCambiar: () => void = () => {},
    private readonly duracion = DURACION_RESALTADO_MS,
    private readonly temporizador: Temporizador = TEMPORIZADOR_REAL,
  ) {}

  get id(): string | null {
    return this.actual;
  }

  es(valorId: unknown): boolean {
    return this.actual !== null && valorId !== null && valorId !== undefined && String(valorId) === this.actual;
  }

  marcar(valorId: unknown): void {
    this.limpiarReloj();
    this.actual = valorId === null || valorId === undefined ? null : String(valorId);
    this.alCambiar();
    if (this.actual === null) return;
    this.reloj = this.temporizador.poner(() => {
      this.reloj = null;
      this.actual = null;
      this.alCambiar();
    }, this.duracion);
  }

  destruir(): void {
    this.limpiarReloj();
  }

  private limpiarReloj(): void {
    if (this.reloj !== null) {
      this.temporizador.quitar(this.reloj);
      this.reloj = null;
    }
  }
}
