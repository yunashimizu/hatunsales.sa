import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/**
 * Banda de error de una LISTA O PÁGINA que no cargó (plan V3, regla de avisos):
 *
 *   validación → junto al campo · error al guardar → banda dentro de la ficha (`app-ficha-avisos`)
 *   error al cargar una lista → ESTA banda, en la página, con «Reintentar» · éxito → fila resaltada
 *   (y un toast corto si hace falta) · irreversible → diálogo (`AlertService.confirmarPeligro`)
 *
 * No se cierra sola ni lleva ✕: se va cuando la carga vuelve a funcionar (el componente que la pinta la
 * quita con `@if`). Va justo debajo de la cabecera de la página, antes del resumen y de la lista; si
 * la lista ya tenía datos de una carga anterior, se quedan a la vista debajo de la banda.
 *
 *   @if (errorCarga) {
 *     <app-banda-error titulo="No se pudieron cargar las marcas" [detalle]="motivoCarga"
 *                      [reintentando]="cargando" (reintentar)="cargar()" />
 *   }
 *
 * - `titulo` (obligatorio): qué falló, en una frase («No se pudieron cargar las marcas»).
 * - `detalle`: el motivo y cómo seguir («Sin conexión con el servidor. Revise su internet e intente de nuevo.»).
 * - `reintentando`: mientras vuelve a pedir, el botón dice «Reintentando…» y no repite la petición.
 * - `etiqueta`: texto del botón («Reintentar» por defecto).
 * - `reintentar` (salida): el clic en el botón; el componente padre vuelve a pedir la lista.
 *
 * Es un `role="alert"`: el lector de pantalla lo anuncia al aparecer.
 */
@Component({
  selector: 'app-banda-error',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'ba-host' },
  styleUrl: './banda-error.component.css',
  template: `
    <div class="adm-aviso adm-aviso--peligro ba" role="alert" animate.enter="mov-entra">
      <i class="bi bi-cloud-slash" aria-hidden="true"></i>
      <span>
        <strong class="adm-aviso__titulo">{{ titulo() }}</strong>
        @if (detalle()) {
          {{ detalle() }}
        }
      </span>
      <button
        type="button"
        class="adm-btn adm-btn--suave adm-btn--sm adm-aviso__accion ba__reintentar"
        [attr.aria-busy]="reintentando() ? 'true' : null"
        (click)="alReintentar()"
      >
        <i class="bi" [class]="reintentando() ? 'bi-arrow-repeat adm-girando' : 'bi-arrow-clockwise'" aria-hidden="true"></i>
        {{ reintentando() ? 'Reintentando…' : etiqueta() }}
      </button>
    </div>
  `,
})
export class BandaErrorComponent {
  readonly titulo = input.required<string>();
  readonly detalle = input('');
  readonly reintentando = input(false);
  readonly etiqueta = input('Reintentar');
  readonly reintentar = output<void>();

  protected alReintentar(): void {
    if (!this.reintentando()) this.reintentar.emit();
  }
}
