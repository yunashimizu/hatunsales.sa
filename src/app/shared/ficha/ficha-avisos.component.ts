import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { tituloResumen } from '../utils/campo-errores.util';
import { FichaDirective } from './ficha.directive';

/**
 * Avisos DENTRO de la ficha, arriba del cuerpo (plan §2 y V3: lo de la ficha se dice en la ficha):
 *
 * - **Banda roja** si el servidor no pudo guardar: el motivo, «Reintentar» y la promesa de que lo
 *   escrito se conserva. No se cierra sola; se va al reintentar con éxito o al cerrar la ficha.
 * - **Resumen de errores** con tres o más campos por revisar: un enlace por campo con el MISMO texto
 *   que se ve bajo el campo. Recibe el foco al guardar y se va solo cuando todo está corregido.
 * - **Aviso breve** tras crear en serie («Se creó «Truper». Puede registrar la siguiente marca.»).
 *
 *   <div class="adm-panel__cuerpo"><app-ficha-avisos /> …campos… </div>
 */
@Component({
  selector: 'app-ficha-avisos',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fx-avisos' },
  template: `
    @if (ficha.errorGuardado(); as e) {
      <div class="adm-aviso adm-aviso--peligro fx-banda" role="alert">
        <i class="bi bi-cloud-slash" aria-hidden="true"></i>
        <span><strong class="adm-aviso__titulo">{{ e.titulo }}</strong>{{ e.motivo }} Lo que escribió se conserva.</span>
        <button type="button" class="adm-btn adm-btn--suave adm-btn--sm adm-aviso__accion fx-reintentar" (click)="ficha.reintentar()">
          <i class="bi bi-arrow-clockwise" aria-hidden="true"></i> Reintentar
        </button>
      </div>
    }
    @if (ficha.resumen().length) {
      <div class="fx-resumen" [id]="ficha.idResumen" tabindex="-1" role="alert">
        <i class="bi bi-exclamation-circle" aria-hidden="true"></i>
        <div>
          <strong class="fx-resumen__titulo">{{ titulo() }}</strong>
          <ul class="fx-resumen__lista">
            @for (e of ficha.resumen(); track e.id) {
              <li><a [href]="'#' + e.id" (click)="ir($event, e.id)">{{ e.mensaje }}</a></li>
            }
          </ul>
        </div>
      </div>
    }
    @if (ficha.avisoCreado()) {
      <p class="fx-creado" role="status"><i class="bi bi-check-circle" aria-hidden="true"></i> {{ ficha.avisoCreado() }}</p>
    }
  `,
})
export class FichaAvisosComponent {
  readonly ficha = inject(FichaDirective);
  readonly titulo = computed(() => tituloResumen(this.ficha.resumen().length));

  ir(evento: Event, id: string): void {
    evento.preventDefault();
    this.ficha.irACampo(id);
  }
}
