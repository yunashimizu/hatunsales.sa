import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ControlAdminService, SeccionControl } from '../../../service/control-admin.service';
import { mensajeDeError } from '../../../service/api-base.service';
import { FICHA, FichaDirective, trasDescartar } from '../../../../shared/ficha';
import { AlertService } from '../../../../shared/services/alert.service';
import { NotificationService } from '../../../../shared/services/notification.service';
import { FalloPantalla, describirFallo } from '../../../../shared/utils/fallo-servidor.util';
import { leerPagina } from '../actividad/actividad.util';
import {
  AVISO_CAJA_SIN_ARQUEO_CIEGO, AVISO_VENDER_SIN_AUTORIZACION, ControlCaja, ControlRebaja, ControlStock, DatoControl, FormCaja,
  FormRebaja, FormStock, PANTALLAS_PREPARADAS, cambiosCaja, cambiosRebaja, cambiosStock, datosCaja, datosRebaja, datosStock,
  formCaja, formRebaja, formStock, leerCaja, leerRebaja, leerStock, notaModoRebaja, reglaCierreHoras, reglaMoraDias, reglaTope,
  reglaVencimientoHoras, riesgosCaja, riesgosRebaja, riesgosStock,
} from './control.util';

interface Estado<T> { datos: T | null; cargando: boolean; fallo: FalloPantalla | null; }

interface Seccion {
  id: SeccionControl;
  titulo: string;
  icono: string;
  subtitulo: string;
  /** Completa «No se pudo cargar …». */
  que: string;
}

const SECCIONES: Seccion[] = [
  { id: 'rebaja', titulo: 'Rebajas en la venta', icono: 'bi-percent', subtitulo: 'Cuánto puede rebajar el personal y qué pasa si se excede.', que: 'el control de rebajas' },
  { id: 'caja', titulo: 'Caja y crédito', icono: 'bi-cash-stack', subtitulo: 'Anulaciones a crédito, arqueo, turnos olvidados y mora.', que: 'la configuración de caja' },
  { id: 'stock', titulo: 'Pedidos web y recepción', icono: 'bi-box-seam', subtitulo: 'Vencimiento de pedidos sin pagar y guías repetidas.', que: 'la configuración de pedidos y recepción' },
];

const LECTORES = { rebaja: leerRebaja, caja: leerCaja, stock: leerStock };

/**
 * «Control»: los interruptores de venta, caja y stock (solo administrador). La página muestra lo vigente y
 * cada grupo se cambia en una ficha lateral; al guardar viaja **solo lo que cambió**.
 */
@Component({
  selector: 'app-control',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, RouterLink, FICHA],
  templateUrl: './control.component.html',
  styleUrl: './control.component.css',
})
export class ControlComponent implements OnInit {
  readonly secciones = SECCIONES;
  readonly reglaTope = [reglaTope];
  readonly reglaCierre = [reglaCierreHoras];
  readonly reglaMora = [reglaMoraDias];
  readonly reglaVencimiento = [reglaVencimientoHoras];
  readonly preparadas = PANTALLAS_PREPARADAS;
  readonly avisoVender = AVISO_VENDER_SIN_AUTORIZACION;
  readonly avisoCaja = AVISO_CAJA_SIN_ARQUEO_CIEGO;
  readonly notaModo = notaModoRebaja;

  rebaja: Estado<ControlRebaja> = { datos: null, cargando: false, fallo: null };
  caja: Estado<ControlCaja> = { datos: null, cargando: false, fallo: null };
  stock: Estado<ControlStock> = { datos: null, cargando: false, fallo: null };
  /** false = falta sql/fase19: en modo «Registrar» las rebajas no quedan anotadas en ninguna parte visible. */
  bitacoraDisponible = true;

  editando: SeccionControl | null = null;
  formR: FormRebaja = { modo: 'registrar', tope_pct: '', bajo_costo: true };
  formC: FormCaja = { anulacion_credito_con_abonos: 'bloquear', arqueo_ciego: false, caja_cierre_automatico_horas: '0', credito_bloqueo_mora_dias: '0' };
  formS: FormStock = { pedido_vencimiento_horas_pasarela: '0', pedido_vencimiento_horas_transferencia: '0', recepcion_guia_repetida: 'avisar' };

  private confirmando = false;
  readonly ficha = viewChild(FichaDirective);
  private readonly api = inject(ControlAdminService);
  private readonly alerta = inject(AlertService);
  private readonly ns = inject(NotificationService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.cargarTodo();
  }

  cargarTodo(): void {
    for (const s of SECCIONES) this.cargar(s.id);
    this.api.bitacora({ limite: '1' }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        this.bitacoraDisponible = leerPagina(r).disponible;
        this.cdr.markForCheck();
      },
      error: () => {},
    });
  }

  get cargando(): boolean {
    return this.rebaja.cargando || this.caja.cargando || this.stock.cargando;
  }

  estado(id: SeccionControl): Estado<unknown> {
    return this[id];
  }

  datos(id: SeccionControl): DatoControl[] {
    if (id === 'rebaja') return this.rebaja.datos ? datosRebaja(this.rebaja.datos) : [];
    if (id === 'caja') return this.caja.datos ? datosCaja(this.caja.datos) : [];
    return this.stock.datos ? datosStock(this.stock.datos) : [];
  }

  cargar(id: SeccionControl): void {
    const estado = this[id] as Estado<unknown>;
    estado.cargando = true;
    estado.fallo = null;
    this.cdr.markForCheck();
    const que = SECCIONES.find((s) => s.id === id)!.que;
    this.api.control(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        estado.cargando = false;
        estado.datos = LECTORES[id](r);
        if (!estado.datos) estado.fallo = describirFallo(null, 'El servidor respondió algo que esta pantalla no entiende.', que);
        this.cdr.markForCheck();
      },
      error: (e) => {
        estado.cargando = false;
        estado.datos = null;
        estado.fallo = describirFallo(e?.status, mensajeDeError(e, ''), que);
        this.cdr.markForCheck();
      },
    });
  }

  /** Abre la ficha de un grupo con lo vigente; si hay otra con cambios, pregunta antes. */
  abrir(id: SeccionControl): void {
    trasDescartar(this.ficha(), () => {
      if (id === 'rebaja' && this.rebaja.datos) this.formR = formRebaja(this.rebaja.datos);
      else if (id === 'caja' && this.caja.datos) this.formC = formCaja(this.caja.datos);
      else if (id === 'stock' && this.stock.datos) this.formS = formStock(this.stock.datos);
      else return;
      this.editando = id;
      this.cdr.markForCheck();
    });
  }

  cerrarPanel(): void {
    this.editando = null;
    this.cdr.markForCheck();
  }

  async guardar(): Promise<void> {
    const ficha = this.ficha();
    const id = this.editando;
    if (!ficha || !id || ficha.guardando() || this.confirmando) return;
    if (!ficha.validar()) return;

    let cambios: object;
    let riesgos: string[];
    if (id === 'rebaja') {
      const c = cambiosRebaja(this.rebaja.datos!, this.formR);
      [cambios, riesgos] = [c, riesgosRebaja(c)];
    } else if (id === 'caja') {
      const c = cambiosCaja(this.caja.datos!, this.formC);
      [cambios, riesgos] = [c, riesgosCaja(c)];
    } else {
      const c = cambiosStock(this.stock.datos!, this.formS);
      [cambios, riesgos] = [c, riesgosStock(c)];
    }

    if (!Object.keys(cambios).length) {
      this.cerrarPanel();
      this.ns.info('No había cambios que guardar');
      return;
    }
    if (riesgos.length) {
      this.confirmando = true;
      try {
        const ok = await this.alerta.confirmar({ title: '¿Guardar este cambio?', message: riesgos.join(' '), confirmText: 'Guardar cambio', type: 'warning' });
        if (!ok || this.editando !== id) return;
      } finally {
        this.confirmando = false;
      }
    }

    ficha.enviar(() => this.api.guardarControl(id, cambios), {
      exito: (r) => {
        const vigente = LECTORES[id](r);
        this.cerrarPanel();
        this.ns.success('Configuración guardada');
        // La respuesta trae lo vigente; si no se entiende, se vuelve a leer.
        if (vigente) (this[id] as Estado<unknown>).datos = vigente;
        else this.cargar(id);
        this.cdr.markForCheck();
      },
    });
  }
}
