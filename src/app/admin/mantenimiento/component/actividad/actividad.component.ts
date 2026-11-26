import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { ControlAdminService } from '../../../service/control-admin.service';
import { mensajeDeError } from '../../../service/api-base.service';
import { GestionService } from '../../service/gestion.service';
import { BandaErrorComponent } from '../../../../shared/components/banda-error/banda-error.component';
import { FalloPantalla, describirFallo } from '../../../../shared/utils/fallo-servidor.util';
import { leerSucursales } from '../usuarios/usuarios-locales.util';
import {
  AccionActividad, FILTRO_VACIO, FiltroActividad, NombresActividad, RegistroActividad, detalleDeRegistro, errorDeFiltro,
  fechaHoraLima, hayFiltro, leerPagina, parametrosActividad, textoSobre, tonoAccion,
} from './actividad.util';

/** Cuántas líneas del detalle se ven sin abrir la fila. */
const LINEAS_VISIBLES = 3;

interface FilaVista extends RegistroActividad {
  cuando: string;
  que: string;
  tono: 'peligro' | 'aviso' | 'neutra';
  sobre: string;
  lineas: string[];
}

/**
 * «Actividad» (plan 6.3): quién hizo qué, con el antes y el después. Solo lectura y solo para el
 * administrador. Lo más reciente primero; «Ver más» pide la página siguiente por cursor.
 */
@Component({
  selector: 'app-actividad',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, RouterLink, BandaErrorComponent],
  templateUrl: './actividad.component.html',
  styleUrl: './actividad.component.css',
})
export class ActividadComponent implements OnInit {
  readonly lineasVisibles = LINEAS_VISIBLES;
  filtro: FiltroActividad = { ...FILTRO_VACIO };
  /** El filtro con el que se pidió lo que está en pantalla (el cursor sigue con este, no con lo que se escribe). */
  private aplicado: FiltroActividad = { ...FILTRO_VACIO };
  errorFiltro = '';
  acciones: AccionActividad[] = [];
  usuarios: { id_usuario: number; nombre: string }[] = [];
  filas: FilaVista[] = [];
  siguiente: number | null = null;
  /** false mientras falte sql/fase19: no hay nada que listar y se explica por qué. */
  disponible = true;
  cargando = false;
  cargandoMas = false;
  fallo: FalloPantalla | null = null;
  errorMas = '';
  private readonly abiertas = new Set<number>();
  private nombres: NombresActividad = {};
  private lectura?: Subscription;

  private readonly api = inject(ControlAdminService);
  private readonly gestion = inject(GestionService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.cargar();
    // Listas de apoyo: si fallan, el filtro queda sin opciones y la pantalla sigue funcionando.
    this.api.accionesBitacora().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        this.acciones = Array.isArray(r) ? (r as AccionActividad[]) : [];
        this.rehacer();
      },
      error: () => {},
    });
    this.gestion.getUsuariosAdmin().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        this.usuarios = (Array.isArray(r) ? r : []).map((u: any) => ({ id_usuario: Number(u.id_usuario), nombre: u.nombre || u.email }));
        this.cdr.markForCheck();
      },
      error: () => {},
    });
    this.api.sucursales().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        this.nombres = { sucursales: new Map(leerSucursales(r).map((s) => [s.id_sucursal, s.nombre])) };
        this.rehacer();
      },
      error: () => {},
    });
  }

  get filtrando(): boolean {
    return hayFiltro(this.aplicado);
  }

  filtrar(): void {
    this.errorFiltro = errorDeFiltro(this.filtro);
    if (!this.errorFiltro) {
      this.aplicado = { ...this.filtro };
      this.cargar();
    }
    this.cdr.markForCheck();
  }

  limpiar(): void {
    this.filtro = { ...FILTRO_VACIO };
    this.filtrar();
  }

  cargar(): void {
    this.lectura?.unsubscribe();
    this.cargando = true;
    this.cargandoMas = false;
    this.fallo = null;
    this.errorMas = '';
    this.cdr.markForCheck();
    this.lectura = this.api.bitacora(parametrosActividad(this.aplicado)).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        const pagina = leerPagina(r);
        this.disponible = pagina.disponible;
        this.siguiente = pagina.siguiente;
        this.abiertas.clear();
        this.filas = pagina.registros.map((x) => this.aVista(x));
        this.cargando = false;
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.cargando = false;
        this.filas = [];
        this.siguiente = null;
        this.fallo = describirFallo(e?.status, mensajeDeError(e, ''), 'la actividad');
        this.cdr.markForCheck();
      },
    });
  }

  verMas(): void {
    if (!this.siguiente || this.cargandoMas) return;
    this.cargandoMas = true;
    this.errorMas = '';
    this.cdr.markForCheck();
    this.lectura = this.api.bitacora(parametrosActividad(this.aplicado, this.siguiente)).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        const pagina = leerPagina(r);
        this.siguiente = pagina.siguiente;
        this.filas = [...this.filas, ...pagina.registros.map((x) => this.aVista(x))];
        this.cargandoMas = false;
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.cargandoMas = false;
        this.errorMas = mensajeDeError(e, 'No se pudo traer más. Intente de nuevo.');
        this.cdr.markForCheck();
      },
    });
  }

  abierta(f: FilaVista): boolean {
    return this.abiertas.has(f.id);
  }

  alternar(f: FilaVista): void {
    if (!this.abiertas.delete(f.id)) this.abiertas.add(f.id);
    this.cdr.markForCheck();
  }

  private rehacer(): void {
    this.filas = this.filas.map((f) => this.aVista(f));
    this.cdr.markForCheck();
  }

  private aVista(r: RegistroActividad): FilaVista {
    return {
      ...r,
      cuando: fechaHoraLima(r.fecha),
      que: this.acciones.find((a) => a.accion === r.accion)?.etiqueta ?? r.accion,
      tono: tonoAccion(r.accion),
      sobre: textoSobre(r.entidad, r.id_entidad),
      lineas: detalleDeRegistro(r, this.nombres),
    };
  }
}
