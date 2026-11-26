import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { iconoBotonGuardar, textoBotonGuardar } from '../utils/guardado.util';
import { FichaDirective } from './ficha.directive';

/**
 * Pie fijo de la ficha (platino): «Crear otro al guardar», el botón secundario y el de guardar.
 *
 *   <app-ficha-pie [etiqueta]="editandoId ? 'Guardar cambios' : 'Crear marca'"
 *                  [crearOtro]="!editandoId" [edicion]="!!editandoId" />
 *
 * - El botón de guardar es `type="submit"` y **nunca se apaga**: dice «Guardando…» mientras espera,
 *   «Guardado» 1,5 s al terminar, y el doble clic lo frena la ficha (una sola petición).
 * - El secundario dice «Cancelar» sin cambios y «Descartar» / «Descartar cambios» con cambios; pasa
 *   por la guardia (pregunta antes de perder lo escrito).
 * - Lo proyectado (`<ng-content>`) va entre la casilla y los botones (p. ej. un «Eliminar»).
 *
 * Detección por defecto a propósito: el texto del secundario depende de lo que se escribe en la
 * ficha (que vive en la plantilla de la pantalla), y así se revisa cada vez que se revisa la pantalla.
 */
@Component({
  selector: 'app-ficha-pie',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Default,
  host: { class: 'adm-panel__pie fx-pie' },
  template: `
    @if (crearOtro()) {
      <label class="fx-crear-otro">
        <input type="checkbox" [checked]="ficha.crearOtro()" (change)="ficha.cambiarCrearOtro($any($event.target).checked)">
        Crear otro al guardar
      </label>
    }
    <ng-content />
    <button type="button" class="adm-btn adm-btn--suave adm-btn--cancelar" (click)="ficha.pedirCierre()">
      {{ textoSecundario() }}
    </button>
    <button type="submit" class="adm-btn adm-btn--primario adm-btn--guardar"
            [class.adm-btn--cargando]="ficha.estadoGuardado() === 'guardando'"
            [class.adm-btn--guardado]="ficha.estadoGuardado() === 'guardado'"
            [attr.aria-busy]="ficha.guardando() ? 'true' : null">
      <i [class]="'bi ' + icono()" aria-hidden="true"></i>
      <span aria-live="polite">{{ texto() }}</span>
    </button>
  `,
})
export class FichaPieComponent {
  readonly ficha = inject(FichaDirective);
  /** Lo que hace el botón principal: «Crear marca», «Guardar cambios», «Crear proveedor». */
  readonly etiqueta = input.required<string>();
  /** Muestra la casilla «Crear otro al guardar» (solo en altas). */
  readonly crearOtro = input(false);
  /** Ficha de edición: el secundario dice «Descartar cambios». */
  readonly edicion = input(false);

  readonly texto = computed(() => textoBotonGuardar(this.ficha.estadoGuardado(), this.etiqueta()));
  readonly icono = computed(() => iconoBotonGuardar(this.ficha.estadoGuardado()));

  textoSecundario(): string {
    if (!this.ficha.hayCambios()) return 'Cancelar';
    return this.edicion() ? 'Descartar cambios' : 'Descartar';
  }
}
