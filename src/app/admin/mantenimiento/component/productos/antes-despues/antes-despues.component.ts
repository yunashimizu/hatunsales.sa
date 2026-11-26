import { CdkTrapFocus } from '@angular/cdk/a11y';
import { CommonModule, DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, ElementRef, OnDestroy, OnInit, afterRenderEffect, computed, inject, input, output,
  viewChild,
} from '@angular/core';
import { ComparadorFotoComponent } from '../../../../../shared/components/comparador-foto/comparador-foto.component';
import { urlImagenAncho } from '../../../../../shared/utils/media-url.util';
import { avisosOrdenados, frasesDeAcciones, situacionDeFoto, textoDeAviso } from '../../../../../shared/utils/mejora-foto.util';
import { MejoraFotoResumen } from '../../../../models/admin.models';

/**
 * Panel lateral «Antes y después» de una foto de producto (doc/PLAN_MEJORA_AUTOMATICA_DE_FOTOS.md §10.2).
 * Va por encima de la ficha del producto. Solo muestra y avisa lo que se pidió: la pantalla hace las peticiones.
 */
@Component({
  selector: 'app-antes-despues',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, CdkTrapFocus, ComparadorFotoComponent],
  templateUrl: './antes-despues.component.html',
  styleUrl: './antes-despues.component.css',
})
export class AntesDespuesComponent implements OnInit, OnDestroy {
  readonly foto = input.required<MejoraFotoResumen>();
  /** Número de la foto en la galería (1, 2, 3…). */
  readonly numero = input(1);
  readonly producto = input('');
  readonly puedeEditar = input(true);
  /** Hay un cambio en marcha: los botones esperan. */
  readonly ocupado = input(false);

  readonly usar = output<'original' | 'mejorada'>();
  readonly cerrar = output<void>();

  readonly situacion = computed(() => situacionDeFoto(this.foto()));
  readonly cambios = computed(() => frasesDeAcciones(this.foto().acciones));
  readonly avisos = computed(() => {
    const f = this.foto();
    return avisosOrdenados(f.avisos).map((codigo) => textoDeAviso(codigo, f.ancho_original, f.alto_original));
  });
  /** Sin dos versiones solo se muestra la que hay. */
  readonly urlSola = computed(() => urlImagenAncho(this.foto().url_original, 1200));

  private readonly doc = inject(DOCUMENT);
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  constructor() {
    // Tras un cambio, el botón pulsado queda apagado y el foco caería fuera del panel: vuelve a él.
    afterRenderEffect(() => {
      this.foto();
      if (!this.ocupado() && this.doc.activeElement === this.doc.body) this.panel()?.nativeElement.focus();
    });
  }

  /**
   * Esc cierra SOLO este panel. Se escucha en la fase de captura para llegar antes que la ficha de
   * debajo, que también cierra con Esc.
   */
  private readonly alTeclear = (evento: KeyboardEvent): void => {
    if (evento.key !== 'Escape' || evento.defaultPrevented) return;
    if (this.doc.querySelector('.swal2-container')) return; // un diálogo abierto se queda con la tecla
    evento.preventDefault();
    evento.stopPropagation();
    this.cerrar.emit();
  };

  ngOnInit(): void {
    this.doc.addEventListener('keydown', this.alTeclear, true);
  }

  ngOnDestroy(): void {
    this.doc.removeEventListener('keydown', this.alTeclear, true);
  }
}
