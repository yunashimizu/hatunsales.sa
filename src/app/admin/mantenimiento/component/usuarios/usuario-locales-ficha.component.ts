import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, Output, inject, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ControlAdminService } from '../../../service/control-admin.service';
import { FICHA, FichaDirective } from '../../../../shared/ficha';
import { NotificationService } from '../../../../shared/services/notification.service';
import { LocalAsignado, Sucursal, alternarLocal } from './usuarios-locales.util';

/**
 * Ficha lateral «Locales de …» (plan 8.5, D7). Sin ningún local marcado el usuario ve y opera en todos,
 * como hasta ahora.
 */
@Component({
  selector: 'app-usuario-locales-ficha',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, FICHA],
  template: `
    <div class="adm-velo adm-velo--ficha" (click)="ficha()?.pedirCierre()"></div>
    <form class="adm-panel adm-panel--ficha" role="dialog" aria-labelledby="ul-titulo" novalidate #f="appFicha"
          [appFicha]="modelo" fichaNombre="usuario-locales" fichaObjeto="los locales"
          [fichaFoco]="sucursales.length ? 'ul-local-' + sucursales[0].id_sucursal : null"
          (fichaCerrar)="cerrar.emit()" (ngSubmit)="guardar()" animate.enter="mov-entra-derecha">
      <div class="adm-panel__cabecera">
        <div class="adm-tarjeta__encabezado">
          <h2 class="adm-tarjeta__titulo" id="ul-titulo"><i class="bi bi-shop" aria-hidden="true"></i> Locales del usuario</h2>
          <p class="adm-panel__sub">{{ usuario.nombre || usuario.email }} · {{ usuario.rol }}</p>
        </div>
        <button type="button" class="adm-btn-icono" (click)="f.pedirCierre()" title="Cerrar" aria-label="Cerrar la ficha">
          <i class="bi bi-x-lg" aria-hidden="true"></i>
        </button>
      </div>
      <div class="adm-panel__cuerpo ul-cuerpo">
        <app-ficha-avisos />
        <div class="adm-aviso adm-aviso--neutro" role="note">
          <i class="bi bi-info-circle" aria-hidden="true"></i>
          <div>
            Con locales marcados, solo podrá vender, ajustar y sacar stock de los almacenes de esos locales.
            Sin ninguno marcado opera en todos.
          </div>
        </div>
        <fieldset class="ul-lista">
          <legend class="adm-etiqueta">Locales asignados</legend>
          @for (s of sucursales; track s.id_sucursal) {
            <label class="ul-opcion">
              <input type="checkbox" [id]="'ul-local-' + s.id_sucursal" [name]="'local-' + s.id_sucursal" [checked]="modelo.ids.includes(s.id_sucursal)"
                     (change)="marcar(s.id_sucursal, $any($event.target).checked)">
              <span>{{ s.nombre }}</span>
            </label>
          } @empty {
            <p class="adm-ayuda">No hay locales registrados.</p>
          }
        </fieldset>
        <p class="adm-ayuda" aria-live="polite">
          {{ modelo.ids.length ? 'Quedará limitado a ' + modelo.ids.length + (modelo.ids.length === 1 ? ' local.' : ' locales.') : 'Sin restricción: opera en todos los locales.' }}
        </p>
      </div>
      <app-ficha-pie etiqueta="Guardar locales" [edicion]="true" />
    </form>
  `,
  styles: `
    .ul-cuerpo { display: flex; flex-direction: column; gap: 14px; }
    .ul-lista { display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 0; border: 0; min-width: 0; }
    .ul-opcion { display: flex; align-items: center; gap: 10px; min-height: 44px; margin: 0; cursor: pointer; }
    .ul-opcion input { width: 18px; height: 18px; margin: 0; accent-color: var(--adm-oro-4); }
  `,
})
export class UsuarioLocalesFichaComponent implements OnChanges {
  @Input({ required: true }) usuario: any;
  @Input() sucursales: Sucursal[] = [];
  /** Locales que tiene ahora. */
  @Input() actuales: LocalAsignado[] = [];
  @Output() cerrar = new EventEmitter<void>();
  @Output() guardado = new EventEmitter<{ id_usuario: number; locales: LocalAsignado[] }>();

  readonly ficha = viewChild(FichaDirective);
  modelo: { ids: number[] } = { ids: [] };
  private idCargado: number | null = null;

  private readonly api = inject(ControlAdminService);
  private readonly ns = inject(NotificationService);
  private readonly cdr = inject(ChangeDetectorRef);

  ngOnChanges(): void {
    const id = Number(this.usuario?.id_usuario);
    if (id === this.idCargado) return;
    this.idCargado = id;
    this.modelo = { ids: this.actuales.map((l) => l.id_sucursal).sort((a, b) => a - b) };
  }

  marcar(idSucursal: number, marcado: boolean): void {
    this.modelo.ids = alternarLocal(this.modelo.ids, idSucursal, marcado);
    this.cdr.markForCheck();
  }

  guardar(): void {
    const ficha = this.ficha();
    if (!ficha) return;
    const idUsuario = Number(this.usuario.id_usuario);
    const ids = [...this.modelo.ids];
    ficha.enviar(() => this.api.guardarLocales(idUsuario, ids), {
      exito: (r) => {
        const locales = (r as { locales?: LocalAsignado[] } | null)?.locales;
        this.ns.success('Locales guardados');
        this.guardado.emit({
          id_usuario: idUsuario,
          locales: Array.isArray(locales) ? locales : this.sucursales.filter((s) => ids.includes(s.id_sucursal)),
        });
      },
    });
  }
}
