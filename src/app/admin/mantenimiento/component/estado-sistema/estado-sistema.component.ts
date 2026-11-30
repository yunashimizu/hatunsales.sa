import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ControlAdminService } from '../../../service/control-admin.service';
import { mensajeDeError } from '../../../service/api-base.service';
import { BandaErrorComponent } from '../../../../shared/components/banda-error/banda-error.component';
import { FalloPantalla, describirFallo } from '../../../../shared/utils/fallo-servidor.util';
import { fechaHoraLima } from '../actividad/actividad.util';
import { FilaEstado, faltanObligatorias, filasCapacidades, filasProtecciones, leerEstado, scriptsPendientes } from './estado-sistema.util';

interface Grupo { id: string; titulo: string; icono: string; filas: FilaEstado[]; }

/**
 * «Estado del sistema» (plan 8.6): qué partes de la base ya están y qué se degrada, en silencio, si falta
 * un script. Solo lectura y solo para el administrador.
 */
@Component({
  selector: 'app-estado-sistema',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, RouterLink, BandaErrorComponent],
  templateUrl: './estado-sistema.component.html',
  styleUrl: './estado-sistema.component.css',
})
export class EstadoSistemaComponent implements OnInit {
  cargando = false;
  fallo: FalloPantalla | null = null;
  grupos: Grupo[] = [];
  pendientes: { script: string; cuantas: number }[] = [];
  faltan = 0;
  /** T02: pedidos web cobrados sin venta (0 = no se avisa) y cuántos de ellos son de hace más de 3 días. */
  sinVenta = 0;
  sinVentaAntiguos = 0;
  revisado = '';
  soloFaltantes = false;

  private readonly api = inject(ControlAdminService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.cargando = true;
    this.fallo = null;
    this.cdr.markForCheck();
    this.api.estadoSistema().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        this.cargando = false;
        const estado = leerEstado(r);
        if (!estado) {
          this.grupos = [];
          this.fallo = describirFallo(null, 'El servidor respondió algo que esta pantalla no entiende.', 'el estado del sistema');
        } else {
          const capacidades = filasCapacidades(estado);
          const protecciones = filasProtecciones(estado);
          this.grupos = [
            { id: 'capacidades', titulo: 'Funciones', icono: 'bi-puzzle', filas: capacidades },
            { id: 'protecciones', titulo: 'Protecciones de la base', icono: 'bi-shield-check', filas: protecciones },
          ];
          const todas = [...capacidades, ...protecciones];
          this.faltan = faltanObligatorias(todas);
          this.pendientes = scriptsPendientes(todas);
          this.sinVenta = estado.operacion.pedidos_pagados_sin_venta ?? 0;
          this.sinVentaAntiguos = estado.operacion.pedidos_pagados_sin_venta_antiguos ?? 0;
          this.revisado = fechaHoraLima(estado.fecha);
        }
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.cargando = false;
        this.grupos = [];
        this.fallo = describirFallo(e?.status, mensajeDeError(e, ''), 'el estado del sistema');
        this.cdr.markForCheck();
      },
    });
  }

  visibles(g: Grupo): FilaEstado[] {
    return this.soloFaltantes ? g.filas.filter((f) => !f.presente) : g.filas;
  }

  presentes(g: Grupo): number {
    return g.filas.filter((f) => f.presente).length;
  }

  alternarSoloFaltantes(marcado: boolean): void {
    this.soloFaltantes = marcado;
    this.cdr.markForCheck();
  }
}
