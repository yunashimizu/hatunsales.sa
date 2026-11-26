import { CdkTrapFocus } from '@angular/cdk/a11y';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, OnDestroy, OnInit, computed, inject, output, signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, finalize, forkJoin } from 'rxjs';
import { AlertService } from '../../../../../shared/services/alert.service';
import { urlImagenAncho } from '../../../../../shared/utils/media-url.util';
import { mensajeDeError } from '../../../../service/api-base.service';
import { FotosMejoraService } from '../../../../service/fotos-mejora.service';
import { CodigoEjemploFoto, EstadoCalidadFotos, RevisionFotos } from '../../../../models/admin.models';
import {
  ESPERA_AVANCE_MS, FOTOS_POR_REVISION, FilaMotivo, filasDeMejoras, filasDeProblemas, filasDeResto, hayPasada,
  medidaDe, notaDeRevision, pasoMejorar, porcentaje, resumenDeTanda, revisionVieja, textoDeAvance, textoDeEspacio,
  textoDeFallo, titularDeRevision,
} from './calidad-fotos.util';

/** Consultas del avance que pueden fallar seguidas antes de decirlo y dejar de preguntar. */
const FALLOS_TOLERADOS = 3;

/**
 * Panel lateral «Calidad de fotos» (doc/PLAN_MEJORA_AUTOMATICA_DE_FOTOS.md §10.4): las fotos que ya
 * estaban subidas. Abrirlo no ejecuta nada. Solo consulta el avance mientras hay una pasada en marcha y
 * deja de consultar al cerrarse.
 */
@Component({
  selector: 'app-calidad-fotos',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CdkTrapFocus, NgTemplateOutlet],
  templateUrl: './calidad-fotos.component.html',
  styleUrl: './calidad-fotos.component.css',
})
export class CalidadFotosComponent implements OnInit, OnDestroy {
  readonly cerrar = output<void>();
  /** Abrir la ficha del producto de una foto de ejemplo. */
  readonly verProducto = output<number>();
  /** Cambiaron fotos publicadas: la lista de productos debe volver a leerse. */
  readonly cambiaron = output<void>();

  readonly estado = signal<EstadoCalidadFotos | null>(null);
  readonly revision = signal<RevisionFotos | null>(null);
  readonly cargando = signal(true);
  /** No se pudo leer el estado. */
  readonly fallo = signal('');
  /** No se pudo hacer lo que se pidió. */
  readonly falloAccion = signal('');
  /** Algo que se hizo y conviene decir. */
  readonly hecho = signal('');
  readonly enviando = signal(false);
  /** El motivo cuyos ejemplos están a la vista. */
  readonly abierta = signal<CodigoEjemploFoto | null>(null);

  readonly enMarcha = computed(() => hayPasada(this.estado(), this.revision()));
  readonly avance = computed(() => {
    const lote = this.estado()?.lote;
    return lote?.en_curso
      ? { tipo: lote.tipo, texto: textoDeAvance(lote), porcentaje: porcentaje(lote.procesadas, lote.total), deteniendo: lote.deteniendo }
      : null;
  });
  readonly mejorarPaso = computed(() => {
    const estado = this.estado();
    return estado ? pasoMejorar(estado, this.revision()) : null;
  });
  readonly tanda = computed(() => {
    const lote = this.estado()?.lote;
    return lote ? resumenDeTanda(lote) : null;
  });
  readonly revisionVieja = computed(() => {
    const lote = this.estado()?.lote;
    return !!lote && revisionVieja(this.revision(), lote);
  });
  readonly espacio = computed(() => textoDeEspacio(this.estado()?.totales.bytes_mejoradas ?? 0));
  readonly resultado = computed(() => {
    const r = this.revision();
    if (!r?.hay_revision) return null;
    const grupos: { titulo: string; filas: FilaMotivo[] }[] = [
      { titulo: 'En qué mejorarían', filas: filasDeMejoras(r) },
      { titulo: 'Problemas de la foto', filas: filasDeProblemas(r) },
      { titulo: 'Lo demás', filas: filasDeResto(r) },
    ];
    return {
      r,
      titular: titularDeRevision(r),
      // Sobre una revisión anterior a la última tanda, «quedan sin revisar» ya no significa nada.
      nota: this.revisionVieja() ? null : notaDeRevision(r, this.estado()?.totales.pendientes ?? 0),
      grupos: grupos.filter((g) => g.filas.length),
    };
  });

  readonly medidaDe = medidaDe;

  private readonly servicio = inject(FotosMejoraService);
  private readonly alerta = inject(AlertService);
  private readonly doc = inject(DOCUMENT);
  private readonly destruir = inject(DestroyRef);
  private reloj: ReturnType<typeof setTimeout> | null = null;
  private lectura: Subscription | null = null;
  private fallosSeguidos = 0;
  private cerrado = false;

  /** Esc cierra solo este panel. */
  private readonly alTeclear = (evento: KeyboardEvent): void => {
    if (evento.key !== 'Escape' || evento.defaultPrevented) return;
    if (this.doc.querySelector('.swal2-container')) return; // un diálogo abierto se queda con la tecla
    evento.preventDefault();
    evento.stopPropagation();
    this.cerrar.emit();
  };

  ngOnInit(): void {
    this.doc.addEventListener('keydown', this.alTeclear, true);
    this.leer();
  }

  ngOnDestroy(): void {
    this.cerrado = true;
    this.pararReloj();
    this.doc.removeEventListener('keydown', this.alTeclear, true);
  }

  miniatura(url: string): string {
    return urlImagenAncho(url, 160);
  }

  alternar(codigo: CodigoEjemploFoto): void {
    this.abierta.set(this.abierta() === codigo ? null : codigo);
  }

  /** Estado y última revisión. Si hay una pasada en marcha, vuelve a preguntar a los pocos segundos. */
  leer(): void {
    this.pararReloj();
    this.lectura?.unsubscribe();
    this.lectura = forkJoin({ estado: this.servicio.estado(), revision: this.servicio.verRevision() })
      .pipe(takeUntilDestroyed(this.destruir))
      .subscribe({
        next: ({ estado, revision }) => {
          this.fallosSeguidos = 0;
          const antes = this.estado()?.lote;
          if (antes?.en_curso && antes.tipo === 'mejora' && !estado.lote.en_curso) this.cambiaron.emit();
          this.estado.set(estado);
          this.revision.set(revision);
          this.cargando.set(false);
          this.fallo.set('');
          this.programar();
        },
        error: (error) => {
          this.cargando.set(false);
          // Un tropiezo mientras se pregunta por el avance no corta el seguimiento.
          if (this.enMarcha() && ++this.fallosSeguidos < FALLOS_TOLERADOS) {
            this.programar();
            return;
          }
          this.fallo.set(textoDeFallo(error?.status, mensajeDeError(error)));
        },
      });
  }

  revisar(): void {
    if (this.enviando() || this.enMarcha()) return;
    this.empezar();
    this.servicio.revisar(FOTOS_POR_REVISION)
      .pipe(finalize(() => this.enviando.set(false)), takeUntilDestroyed(this.destruir))
      .subscribe({
        next: (revision) => {
          this.revision.set(revision);
          this.abierta.set(null);
          this.leer();
        },
        error: (error) => this.avisarFallo(error),
      });
  }

  /** Segundo paso, con confirmación: mejora una tanda de las que faltan. */
  async mejorar(): Promise<void> {
    const paso = this.mejorarPaso();
    if (!paso || paso.impedimento || this.enviando() || this.enMarcha()) return;
    const ok = await this.alerta.confirmar({
      type: 'question',
      title: `¿Mejorar ${paso.cuantas} ${paso.cuantas === 1 ? 'foto' : 'fotos'}?`,
      message: 'Las que lo necesiten se publicarán mejoradas en la tienda. Las originales se guardan: puede volver a ellas '
        + 'foto por foto o todas juntas.',
      confirmText: 'Mejorar fotos',
    });
    if (!ok || this.cerrado || this.enviando() || this.enMarcha()) return;
    this.empezar();
    this.servicio.mejorar(paso.cuantas)
      .pipe(finalize(() => this.enviando.set(false)), takeUntilDestroyed(this.destruir))
      .subscribe({
        next: () => this.seguirTanda(),
        error: (error) => this.avisarFallo(error),
      });
  }

  async deshacerTodo(): Promise<void> {
    if (this.enviando() || this.enMarcha()) return;
    const ok = await this.alerta.confirmarPeligro({
      verbo: 'Deshacer', objeto: 'mejoras', articulo: 'las', unico: true, textoConfirmar: 'Deshacer todo',
      mensaje: 'Todas las fotos mejoradas vuelven a la original. Las tandas no volverán a tocarlas; podrá recuperar la '
        + 'mejorada foto por foto, en «Antes y después».',
    });
    if (!ok || this.cerrado || this.enviando() || this.enMarcha()) return;
    this.empezar();
    this.servicio.deshacer()
      .pipe(finalize(() => this.enviando.set(false)), takeUntilDestroyed(this.destruir))
      .subscribe({
        next: ({ revertidas }) => {
          this.hecho.set(`Se volvió a la original en ${revertidas} ${revertidas === 1 ? 'foto' : 'fotos'}.`);
          this.cambiaron.emit();
          this.leer();
        },
        error: (error) => this.avisarFallo(error),
      });
  }

  cambiarAutomatica(casilla: HTMLInputElement): void {
    const activa = casilla.checked;
    this.empezar();
    this.servicio.configurar(activa)
      .pipe(finalize(() => this.enviando.set(false)), takeUntilDestroyed(this.destruir))
      .subscribe({
        next: () => {
          this.hecho.set(activa ? 'Lo que se suba se mejorará solo.' : 'Lo que se suba se publicará tal cual.');
          this.leer();
        },
        error: (error) => {
          casilla.checked = !activa;
          this.avisarFallo(error);
        },
      });
  }

  detener(): void {
    this.falloAccion.set('');
    this.servicio.detener().pipe(takeUntilDestroyed(this.destruir)).subscribe({
      next: () => this.leer(),
      error: (error) => this.avisarFallo(error),
    });
  }

  private empezar(): void {
    this.enviando.set(true);
    this.falloAccion.set('');
    this.hecho.set('');
  }

  /**
   * La tanda ya arrancó. Se anota como «en marcha» para que, si termina antes de la primera consulta,
   * igual se avise a la lista de que cambiaron las fotos.
   */
  private seguirTanda(): void {
    const estado = this.estado();
    if (estado) this.estado.set({ ...estado, lote: { ...estado.lote, tipo: 'mejora', en_curso: true, procesadas: 0, total: this.mejorarPaso()?.cuantas ?? 0 } });
    this.leer();
  }

  private avisarFallo(error: any): void {
    this.falloAccion.set(textoDeFallo(error?.status, mensajeDeError(error)));
    this.leer();
  }

  private programar(): void {
    this.pararReloj();
    if (this.cerrado || !this.enMarcha()) return;
    this.reloj = setTimeout(() => this.leer(), ESPERA_AVANCE_MS);
  }

  private pararReloj(): void {
    if (this.reloj !== null) clearTimeout(this.reloj);
    this.reloj = null;
  }
}
