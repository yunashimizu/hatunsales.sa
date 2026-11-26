import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { urlImagenAncho } from '../../utils/media-url.util';
import {
  POSICION_INICIAL,
  limitarPosicion,
  posicionDePuntero,
  proporcionDeMarco,
  recorteDeOriginal,
  textoDePosicion,
} from './comparador-foto.util';

/**
 * Compara dos versiones de una foto con un divisor: a la izquierda la original, a la derecha la mejorada.
 * Se arrastra con el dedo o el puntero sobre la foto; el control de abajo (`input range`) hace lo mismo
 * con el teclado y el lector de pantalla.
 */
@Component({
  selector: 'app-comparador-foto',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './comparador-foto.component.html',
  styleUrl: './comparador-foto.component.css',
})
export class ComparadorFotoComponent {
  readonly urlAntes = input.required<string>();
  readonly urlDespues = input.required<string>();
  /** Medidas de la original: dan la forma del marco. */
  readonly ancho = input<number | null>(null);
  readonly alto = input<number | null>(null);

  readonly posicion = signal(POSICION_INICIAL);
  readonly antes = computed(() => urlImagenAncho(this.urlAntes(), 1200));
  readonly despues = computed(() => urlImagenAncho(this.urlDespues(), 1200));
  readonly proporcion = computed(() => proporcionDeMarco(this.ancho(), this.alto()));
  readonly recorte = computed(() => recorteDeOriginal(this.posicion()));
  readonly lectura = computed(() => textoDePosicion(this.posicion()));

  private arrastrando: number | null = null;

  alDeslizar(evento: Event): void {
    this.posicion.set(limitarPosicion((evento.target as HTMLInputElement).value));
  }

  alPresionar(evento: PointerEvent): void {
    if (evento.button > 0) return;
    this.arrastrando = evento.pointerId;
    (evento.currentTarget as HTMLElement).setPointerCapture?.(evento.pointerId);
    this.mover(evento);
  }

  alMover(evento: PointerEvent): void {
    if (this.arrastrando === evento.pointerId) this.mover(evento);
  }

  alSoltar(evento: PointerEvent): void {
    if (this.arrastrando === evento.pointerId) this.arrastrando = null;
  }

  private mover(evento: PointerEvent): void {
    const marco = (evento.currentTarget as HTMLElement).getBoundingClientRect();
    this.posicion.set(posicionDePuntero(evento.clientX, marco.left, marco.width));
  }
}
