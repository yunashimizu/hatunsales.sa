import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, Input, OnChanges, OnInit, SimpleChanges, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { ControlAdminService } from '../../../service/control-admin.service';
import { mensajeDeError } from '../../../service/api-base.service';
import { ColumnaCsv, exportarCsv } from '../../../../shared/utils/exportar-csv';
import { FalloPantalla, describirFallo } from '../../../../shared/utils/fallo-servidor.util';
import { Sucursal, leerSucursales } from '../usuarios/usuarios-locales.util';
import { RangoYmd } from './rango-fechas.util';
import { soles } from './reporte-mercado.component';
import { AgrupacionVentas, FilaAgrupada, ReporteVendedor, agruparVentas, leerReporteVendedor } from './ventas-vendedor.util';

/**
 * «Ventas por vendedor y por local» (plan 6.2, solo administrador). Sigue el mismo rango de días que el
 * reporte de arriba; el servidor calcula todo.
 */
@Component({
  selector: 'app-ventas-vendedor',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule],
  templateUrl: './ventas-vendedor.component.html',
  styleUrl: './ventas-vendedor.component.css',
})
export class VentasVendedorComponent implements OnInit, OnChanges {
  /** Días de Lima del reporte que se está viendo. */
  @Input() rango: RangoYmd | null = null;

  readonly moneda = soles;
  readonly vistas: { id: AgrupacionVentas; etiqueta: string }[] = [
    { id: 'detalle', etiqueta: 'Vendedor y local' },
    { id: 'vendedor', etiqueta: 'Por vendedor' },
    { id: 'local', etiqueta: 'Por local' },
  ];

  vista: AgrupacionVentas = 'detalle';
  idSucursal: number | null = null;
  sucursales: Sucursal[] = [];
  reporte: ReporteVendedor | null = null;
  filas: FilaAgrupada[] = [];
  cargando = false;
  fallo: FalloPantalla | null = null;

  private iniciado = false;
  private pedido = '';
  private lectura?: Subscription;
  private readonly api = inject(ControlAdminService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.iniciado = true;
    this.cargar();
    this.api.sucursales().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        this.sucursales = leerSucursales(r);
        this.cdr.markForCheck();
      },
      error: () => {},
    });
  }

  ngOnChanges(cambios: SimpleChanges): void {
    // El padre recrea el objeto del rango al recargar: solo se vuelve a pedir si cambian los días.
    if (this.iniciado && cambios['rango'] && this.clave() !== this.pedido) this.cargar();
  }

  cargar(): void {
    if (!this.rango) return;
    this.pedido = this.clave();
    this.lectura?.unsubscribe();
    this.cargando = true;
    this.fallo = null;
    this.cdr.markForCheck();
    const parametros: Record<string, string> = { fecha_inicio: this.rango.desde, fecha_fin: this.rango.hasta };
    if (this.idSucursal) parametros['id_sucursal'] = String(this.idSucursal);
    this.lectura = this.api.ventasPorVendedor(parametros).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        this.cargando = false;
        this.reporte = leerReporteVendedor(r);
        if (!this.reporte) this.fallo = describirFallo(null, 'El servidor respondió algo que esta pantalla no entiende.', 'las ventas por vendedor');
        this.agrupar();
      },
      error: (e) => {
        this.cargando = false;
        this.reporte = null;
        this.fallo = describirFallo(e?.status, mensajeDeError(e, ''), 'las ventas por vendedor');
        this.agrupar();
      },
    });
  }

  elegirVista(v: AgrupacionVentas): void {
    this.vista = v;
    this.agrupar();
  }

  exportar(): void {
    if (!this.reporte || !this.filas.length) return;
    const columnas: ColumnaCsv<FilaAgrupada>[] = [
      ...(this.vista === 'local' ? [] : [{ titulo: 'Vendedor', valor: (f: FilaAgrupada) => f.vendedor }]),
      ...(this.vista === 'vendedor' ? [] : [{ titulo: 'Local', valor: (f: FilaAgrupada) => f.local }]),
      { titulo: 'Ventas', valor: (f) => f.ventas },
      { titulo: 'Total', valor: (f) => f.total },
      { titulo: 'Ticket promedio', valor: (f) => f.ticket_promedio },
      { titulo: 'Descuentos', valor: (f) => f.descuentos },
      { titulo: 'Rebajado sobre catálogo', valor: (f) => f.rebajas_monto },
      { titulo: 'Rebajas sobre el tope', valor: (f) => f.rebajas_sobre_tope },
      { titulo: 'Anuladas', valor: (f) => f.anuladas },
      { titulo: 'Total anulado', valor: (f) => f.total_anulado },
    ];
    exportarCsv(`ventas-por-vendedor_${this.reporte.fecha_inicio}_a_${this.reporte.fecha_fin}`, columnas, this.filas);
  }

  private agrupar(): void {
    this.filas = this.reporte ? agruparVentas(this.reporte.filas, this.vista) : [];
    this.cdr.markForCheck();
  }

  private clave(): string {
    return this.rango ? `${this.rango.desde}|${this.rango.hasta}` : '';
  }
}
