import { ChangeDetectionStrategy, Component, ElementRef, computed, contentChildren, inject, input } from '@angular/core';
import { resumirSeccion } from '../utils/regla-secciones.util';
import { CampoDirective } from './campo.directive';

let siguiente = 0;

/**
 * Una sección de la **regla de secciones** (plan §3.3): la cinta métrica de las fichas de tres
 * secciones o más. El estado sale solo de sus `appCampo`:
 *   ● completa (oro) · ◆ con errores (rojo, con cuántos) · ○ pendiente (platino, sin número)
 * Un clic en la marca lleva a la sección (al primer campo con error, o al primero).
 *
 *   <div class="adm-panel__cuerpo fx-cuerpo">
 *     <app-ficha-avisos />
 *     <app-seccion-ficha titulo="Identificación"> …campos con [appCampo]… </app-seccion-ficha>
 *     <app-seccion-ficha titulo="Precios"> … </app-seccion-ficha>
 *     <app-seccion-ficha titulo="Descripción y visibilidad"> … </app-seccion-ficha>
 *   </div>
 *
 * El elemento ES la sección (`.fx-seccion`): así `:last-child` corta la cinta en la última. Una
 * ficha corta (menos de tres secciones) no la usa: lleva títulos de grupo (`adm-bloque__titulo`).
 */
@Component({
  selector: 'app-seccion-ficha',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'fx-seccion',
    role: 'group',
    '[class.fx-seccion--completa]': "resumen().estado === 'completa'",
    '[class.fx-seccion--error]': "resumen().estado === 'error'",
    '[class.fx-seccion--pendiente]': "resumen().estado === 'pendiente'",
    '[attr.aria-labelledby]': 'idTitulo',
  },
  template: `
    <button type="button" class="fx-marca" [attr.aria-label]="resumen().etiqueta + '. Ir a la sección'" (click)="ir()">
      @switch (resumen().estado) {
        @case ('completa') { <i class="bi bi-check-lg" aria-hidden="true"></i> }
        @case ('error') { <span aria-hidden="true">{{ resumen().errores }}</span> }
        @default { <span aria-hidden="true"></span> }
      }
    </button>
    <div>
      <div class="fx-seccion__cab">
        <h3 class="fx-seccion__titulo" [id]="idTitulo">{{ titulo() }}</h3>
        <span class="fx-seccion__estado">{{ resumen().texto }}</span>
      </div>
      <div class="fx-seccion__cuerpo"><ng-content /></div>
    </div>
  `,
})
export class SeccionFichaComponent {
  readonly titulo = input.required<string>();
  readonly campos = contentChildren(CampoDirective, { descendants: true });
  readonly idTitulo = `fx-seccion-${++siguiente}`;
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly resumen = computed(() =>
    resumirSeccion(
      this.titulo(),
      this.campos().map((c) => ({ obligatorio: c.obligatorio(), vacio: c.vacio(), error: !!c.error() })),
    ),
  );

  /** Lleva a la sección: al primer campo con error o, si no hay, al primero. */
  ir(): void {
    const campos = this.campos();
    const destino = campos.find((c) => c.error()) ?? campos[0];
    if (destino) destino.enfocar();
    else this.el.scrollIntoView({ block: 'start' });
  }
}
