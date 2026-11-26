import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MotivoParecido, TEXTO_MOTIVO } from '../../utils/parecidos.util';

/** Una fila del panel: el producto que ya existe y por qué se parece. */
export interface FilaParecido {
  id: number;
  nombre: string;
  /** SKU, precio, stock… (una línea). */
  detalle: string;
  motivo: MotivoParecido;
}

/**
 * Panel discreto «Parecidos en el catálogo» (plan «Escribir menos», 2.4): lo que el alta rápida del punto
 * de venta ya avisaba, ahora como pieza compartida (la lógica vive en `shared/utils/parecidos.util.ts`).
 * El mismo código de barras o SKU sale en rojo (no debería repetirse); el nombre parecido, en platino.
 *
 *   <app-parecidos [filas]="parecidos" accion="Abrir" (ver)="abrirEdicionPorId($event)" />
 */
@Component({
  selector: 'app-parecidos',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (filas().length) {
      <div class="pc" role="status" aria-live="polite">
        <p class="pc__titulo"><i class="bi bi-intersect" aria-hidden="true"></i> Parecidos en el catálogo</p>
        <ul class="pc__lista">
          @for (f of filas(); track f.id) {
            <li class="pc__fila">
              <span class="pc__texto">
                <span class="pc__nombre">{{ f.nombre }}</span>
                <span class="pc__detalle">{{ f.detalle }}</span>
              </span>
              <span class="adm-insignia adm-insignia--sm" [class.adm-insignia--peligro]="grave(f)" [class.adm-insignia--neutra]="!grave(f)">{{ texto(f) }}</span>
              <button type="button" class="adm-btn adm-btn--suave adm-btn--sm" (click)="ver.emit(f.id)"
                      [attr.aria-label]="accion() + ' ' + f.nombre">{{ accion() }}</button>
            </li>
          }
        </ul>
        <p class="pc__ayuda">Si es el mismo artículo, use el que ya existe para no duplicarlo.</p>
      </div>
    }
  `,
  styles: [`
    .pc { margin-top: 2px; padding: 10px 12px; border: 1px solid var(--adm-platino-3); border-radius: var(--adm-r-md); background: var(--adm-platino-1); }
    .pc__titulo { display: flex; align-items: center; gap: 6px; margin: 0 0 6px; font-size: var(--adm-fs-ayuda); font-weight: var(--fw-semi); color: var(--adm-platino-5); }
    .pc__lista { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; list-style: none; }
    .pc__fila { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .pc__texto { display: flex; flex: 1; flex-direction: column; min-width: 0; }
    .pc__nombre { overflow: hidden; font-size: var(--adm-fs-etiqueta); font-weight: 600; color: var(--adm-texto); text-overflow: ellipsis; white-space: nowrap; }
    .pc__detalle { font-size: var(--adm-fs-ayuda); color: var(--adm-texto-suave); font-variant-numeric: tabular-nums slashed-zero; }
    .pc__ayuda { margin: 6px 0 0; font-size: var(--adm-fs-ayuda); color: var(--adm-texto-suave); }
  `],
})
export class ParecidosComponent {
  readonly filas = input<readonly FilaParecido[]>([]);
  /** Texto del botón de cada fila. */
  readonly accion = input('Abrir');
  readonly ver = output<number>();

  grave(f: FilaParecido): boolean {
    return f.motivo === 'mismo-codigo' || f.motivo === 'mismo-sku';
  }

  texto(f: FilaParecido): string {
    return TEXTO_MOTIVO[f.motivo];
  }
}
