import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  HostListener,
  OnDestroy,
  OnInit,
  inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable, Subject, takeUntil } from 'rxjs';
import { AuthService } from '../../../../auth/service/auth.service';
import { AlertService } from '../../../../shared/services/alert.service';
import { errorOperativo, mensajeDeError } from '../../../service/api-base.service';
import { CajaArqueoComponent } from './caja-arqueo.component';
import {
  LineaConteo,
  MAX_CANTIDAD_DENOMINACION,
  cantidadValida,
  hayConteo,
  lineasConteoVacias,
  subtotalCentimos,
  totalConteoSoles,
} from './conteo-denominaciones';
import {
  AbrirCajaBody,
  AperturaCaja,
  CajaDisponible,
  CajaSesionService,
  LocalCaja,
  SesionCaja,
} from '../../../service/caja-sesion.service';

/** Tope que acepta el servidor para el efectivo inicial (S/ 9 999 999.99). */
const MONTO_MAXIMO = 9_999_999.99;

/** Mínimo entre dos consultas del tablero al volver a la pestaña (sin temporizador periódico). */
const REFRESCO_MINIMO_MS = 15_000;

/** Solo este rol crea, renombra y desactiva cajas (el servidor lo vuelve a exigir). */
const ROLES_ADMINISTRADOR = ['admin'];

/** Máximo de caracteres del nombre de una caja (igual que el servidor). */
const MAX_NOMBRE_CAJA = 100;

/**
 * Un local con sus cajas, para el tablero «Cajas por local». `id` null = cajas sin local.
 * `cajas` incluye las desactivadas (solo las recibe el admin); `activas` y `libres` no las cuentan.
 */
export interface LocalDeCajas {
  id: number | null;
  nombre: string;
  direccion?: string | null;
  cajas: CajaDisponible[];
  activas: number;
  libres: number;
}

@Component({
  selector: 'app-caja-sesion',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, RouterLink, CajaArqueoComponent],
  templateUrl: './caja-sesion.component.html',
  styleUrl: './caja-sesion.component.css',
})
export class CajaSesionComponent implements OnInit, OnDestroy {
  sesion: SesionCaja | null = null;
  cajas: CajaDisponible[] = [];
  /** Todos los locales (back de la Fase 7). Vacío con un servidor anterior: el tablero agrupa por cajas. */
  sucursales: LocalCaja[] = [];
  /** Crear, renombrar o (des)activar una caja está en curso: se bloquean esas acciones para no duplicarlas. */
  administrando = false;
  cargando = false;
  cargandoCajas = false;
  errorSesion = '';
  errorCajas = '';
  abriendo = false;
  idTurnoArqueo: number | null = null;
  arqueoDisponible: boolean | null = null;
  cerrando = false;
  montoConteo: number | null = null;
  observacion = '';

  idCajaElegida: number | null = null;
  /** «Con efectivo» (por defecto) o «Sin efectivo»: lo segundo guarda 0.00 de forma explícita. */
  conEfectivo = true;
  montoInicial: number | null = null;
  /** Se activa al intentar abrir, para mostrar el error del monto sin regañar antes de tiempo. */
  intentoAbrir = false;

  // ── Ayuda para contar billetes y monedas (solo calcula; el servidor nunca recibe el desglose) ──
  desgloseAbierto = false;
  conteo: LineaConteo[] = lineasConteoVacias();
  /** Aviso discreto cuando el cajero edita el monto a mano y se descarta el conteo. */
  avisoDesglose = '';
  readonly maxCantidadDenominacion = MAX_CANTIDAD_DENOMINACION;

  /** Momento de la última consulta de cajas (para no repetirla al volver a la pestaña). */
  private ultimaConsultaCajas = 0;
  private cacheLocales: { cajas: CajaDisponible[]; sucursales: LocalCaja[]; locales: LocalDeCajas[] } | null = null;

  private readonly destruir$ = new Subject<void>();
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly auth = inject(AuthService);

  constructor(
    private readonly api: CajaSesionService,
    private readonly alerta: AlertService,
  ) {}

  ngOnInit(): void {
    this.cargarTodo();
  }

  ngOnDestroy(): void {
    this.destruir$.next();
    this.destruir$.complete();
  }

  get apertura(): AperturaCaja | null {
    return this.sesion?.apertura ?? null;
  }

  /** Quien administra el sistema: ve «Agregar caja», renombrar y desactivar. */
  get esAdmin(): boolean {
    return this.auth.puedeVer(ROLES_ADMINISTRADOR);
  }

  /** Una caja sin el dato `activa` (servidor anterior) cuenta como activa. */
  estaActiva(c: CajaDisponible): boolean {
    return c.activa !== false;
  }

  get cajasLibres(): CajaDisponible[] {
    return this.cajas.filter((c) => !c.ocupada && this.estaActiva(c));
  }

  get cajaElegida(): CajaDisponible | null {
    return this.cajas.find((c) => c.id_caja === this.idCajaElegida) ?? null;
  }

  /**
   * Locales con sus cajas. Con la lista de locales del servidor aparecen todos (también los que no
   * tienen cajas), por orden de nombre; las cajas sueltas van en «Sin local» al final. Sin esa lista
   * (servidor anterior) se agrupan las cajas, en el orden en que llegan. La caché se invalida cuando
   * cambia cualquiera de las dos listas.
   */
  get locales(): LocalDeCajas[] {
    if (this.cacheLocales?.cajas === this.cajas && this.cacheLocales.sucursales === this.sucursales) {
      return this.cacheLocales.locales;
    }
    const nuevo = (id: number | null, nombre: string, direccion?: string | null): LocalDeCajas => ({
      id, nombre, direccion, cajas: [], activas: 0, libres: 0,
    });
    const grupos = new Map<number, LocalDeCajas>();
    for (const l of this.sucursales) {
      grupos.set(l.id_sucursal, nuevo(l.id_sucursal, l.nombre || `Local ${l.id_sucursal}`, l.direccion));
    }
    const sinLocal = nuevo(null, 'Sin local');
    for (const c of this.cajas) {
      let g = c.id_sucursal != null ? grupos.get(c.id_sucursal) : sinLocal;
      if (!g) {
        g = nuevo(c.id_sucursal, c.sucursal_nombre || `Local ${c.id_sucursal}`);
        grupos.set(c.id_sucursal as number, g);
      }
      g.cajas.push(c);
      if (this.estaActiva(c)) {
        g.activas++;
        if (!c.ocupada) g.libres++;
      }
    }
    const locales = [...grupos.values()];
    if (sinLocal.cajas.length) locales.push(sinLocal);
    this.cacheLocales = { cajas: this.cajas, sucursales: this.sucursales, locales };
    return locales;
  }

  /** Resumen de la cabecera del tablero: `3 locales · 3 cajas · 2 libres` (solo cajas activas). */
  get resumen(): { locales: number; cajas: number; libres: number; desactivadas: number } {
    const locales = this.locales;
    return {
      locales: locales.filter((l) => l.id != null).length,
      cajas: locales.reduce((n, l) => n + l.activas, 0),
      libres: locales.reduce((n, l) => n + l.libres, 0),
      desactivadas: this.cajas.filter((c) => !this.estaActiva(c)).length,
    };
  }

  /** Elige una caja del tablero: solo libres y activas, sin turno abierto y no mientras se abre uno. */
  elegirCaja(c: CajaDisponible): void {
    if (c.ocupada || !this.estaActiva(c) || this.abriendo || this.apertura) return;
    this.idCajaElegida = c.id_caja;
    this.cdr.markForCheck();
  }

  /** La caja es del turno del usuario (dato del back o, si no llega, la caja de su apertura). */
  esMia(c: CajaDisponible): boolean {
    return c.es_mia === true || (!!c.ocupada && this.apertura?.id_caja === c.id_caja);
  }

  /** Hora de apertura que se muestra en una caja ocupada. */
  abiertaEn(c: CajaDisponible): string | null {
    return c.abierta_en ?? (this.esMia(c) ? this.apertura?.fecha ?? null : null);
  }

  /** Conectado: al volver a la pestaña se vuelve a pedir el tablero (mínimo 15 s entre peticiones). */
  @HostListener('document:visibilitychange')
  @HostListener('window:focus')
  alVolverALaPestana(): void {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (this.abriendo || this.cargando || this.cargandoCajas) return;
    if (Date.now() - this.ultimaConsultaCajas < REFRESCO_MINIMO_MS) return;
    this.cargandoCajas = true;
    this.errorCajas = '';
    this.cdr.markForCheck();
    this.pedirCajas();
  }

  /** Efectivo que dejó el último turno cerrado de la caja elegida (null si no hay dato). */
  get sugerido(): number | null {
    const valor = this.cajaElegida?.sugerido_inicial;
    return typeof valor === 'number' && Number.isFinite(valor) ? valor : null;
  }

  /** Monto con el que se abriría el turno según lo elegido (null = con efectivo y aún sin monto). */
  get montoAApertura(): number | null {
    if (!this.conEfectivo) return 0;
    return this.montoValido ? this.montoInicial : null;
  }

  get montoValido(): boolean {
    const m = this.montoInicial;
    return typeof m === 'number' && Number.isFinite(m) && m >= 0 && m <= MONTO_MAXIMO;
  }

  /** Mensaje para el campo de monto; vacío si es correcto o no corresponde. */
  get errorMonto(): string {
    if (!this.conEfectivo || this.montoValido) return '';
    if (this.montoInicial === null || this.montoInicial === undefined) {
      return this.intentoAbrir ? 'Indique el efectivo con el que abre, o elija «Sin efectivo».' : '';
    }
    return 'El monto debe estar entre S/ 0 y S/ 9 999 999.99.';
  }

  /**
   * Diferencia en soles (abrir con − sugerido) o null si no hay sugerido o aún no hay monto.
   * Se calcula en céntimos para no arrastrar errores de coma flotante.
   */
  get diferenciaSugerido(): number | null {
    const sugerido = this.sugerido;
    const monto = this.montoAApertura;
    if (sugerido === null || monto === null) return null;
    return (Math.round(monto * 100) - Math.round(sugerido * 100)) / 100;
  }

  get conteoBilletes(): LineaConteo[] {
    return this.conteo.filter((l) => l.tipo === 'billete');
  }

  get conteoMonedas(): LineaConteo[] {
    return this.conteo.filter((l) => l.tipo === 'moneda');
  }

  /** Total contado en soles (las cantidades inválidas no suman). */
  get totalConteo(): number {
    return totalConteoSoles(this.conteo);
  }

  get conteoConDatos(): boolean {
    return hayConteo(this.conteo);
  }

  get conteoTieneErrores(): boolean {
    return this.conteo.some((l) => !cantidadValida(l.cantidad));
  }

  subtotalConteo(linea: LineaConteo): number {
    return subtotalCentimos(linea) / 100;
  }

  cantidadInvalida(linea: LineaConteo): boolean {
    return !cantidadValida(linea.cantidad);
  }

  alternarDesglose(): void {
    this.desgloseAbierto = !this.desgloseAbierto;
    this.cdr.markForCheck();
  }

  /** El total del conteo pasa a «Monto inicial»; el cajero aún puede corregirlo a mano. */
  alCambiarConteo(): void {
    this.avisoDesglose = '';
    this.montoInicial = this.conteoConDatos ? this.totalConteo : null;
    this.cdr.markForCheck();
  }

  /** Si el monto escrito a mano ya no coincide con el conteo, el conteo deja de valer y se descarta. */
  alEditarMonto(): void {
    if (!this.conteoConDatos) return;
    const monto = this.montoInicial;
    if (typeof monto === 'number' && Math.round(monto * 100) === Math.round(this.totalConteo * 100)) return;
    this.descartarConteo('Editaste el monto a mano: se descartó el conteo de billetes y monedas.');
  }

  limpiarConteo(): void {
    if (!this.conteoConDatos) return;
    this.conteo = lineasConteoVacias();
    this.montoInicial = null;
    this.avisoDesglose = '';
    this.cdr.markForCheck();
  }

  private descartarConteo(aviso = ''): void {
    this.conteo = lineasConteoVacias();
    this.avisoDesglose = aviso;
    this.cdr.markForCheck();
  }

  elegirModo(conEfectivo: boolean): void {
    this.conEfectivo = conEfectivo;
    this.cdr.markForCheck();
  }

  usarSugerido(): void {
    const sugerido = this.sugerido;
    if (sugerido === null) return;
    this.conEfectivo = true;
    this.montoInicial = sugerido;
    if (this.conteoConDatos && Math.round(sugerido * 100) !== Math.round(this.totalConteo * 100)) {
      this.descartarConteo('Usaste el monto sugerido: se descartó el conteo de billetes y monedas.');
    }
    this.cdr.markForCheck();
  }

  cargarTodo(): void {
    if (this.cargando || this.cargandoCajas) return;
    this.cargando = true;
    this.cargandoCajas = true;
    this.errorSesion = '';
    this.errorCajas = '';
    this.cdr.markForCheck();
    this.api.sesion().pipe(takeUntil(this.destruir$)).subscribe({
      next: (s) => {
        this.sesion = s;
        if (s.apertura) this.idTurnoArqueo = s.apertura.id_apertura;
        this.cargando = false;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.cargando = false;
        this.errorSesion = mensajeDeError(err, 'No se pudo consultar el estado de la caja');
        this.cdr.markForCheck();
        this.alerta.error(errorOperativo(err, 'No se pudo cargar la sesión de caja'));
      },
    });
    this.pedirCajas();
  }

  private pedirCajas(): void {
    this.ultimaConsultaCajas = Date.now();
    this.api.disponibles().pipe(takeUntil(this.destruir$)).subscribe({
      next: (r) => {
        this.cargandoCajas = false;
        this.cajas = Array.isArray(r?.items) ? r.items : [];
        this.sucursales = Array.isArray(r?.sucursales) ? r.sucursales : [];
        if (!this.cajasLibres.some(c => c.id_caja === this.idCajaElegida)) {
          this.idCajaElegida = this.cajasLibres[0]?.id_caja ?? null;
        }
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.cargandoCajas = false;
        this.errorCajas = mensajeDeError(error, 'No se pudieron consultar las cajas disponibles');
        this.cajas = [];
        this.sucursales = [];
        this.cdr.markForCheck();
      },
    });
  }

  /** Vuelve a pedir solo el tablero (la sesión no cambia al administrar cajas). */
  private recargarCajas(): void {
    this.cargandoCajas = true;
    this.errorCajas = '';
    this.cdr.markForCheck();
    this.pedirCajas();
  }

  // ── Administrar cajas (solo admin; el servidor lo exige otra vez) ─────────────────────────────

  /** Primer «Caja N» que no usa ninguna caja del local (sin distinguir mayúsculas). */
  nombreSugerido(g: LocalDeCajas): string {
    const usados = new Set(g.cajas.map((c) => c.nombre.trim().toLowerCase()));
    let n = 1;
    while (usados.has(`caja ${n}`)) n++;
    return `Caja ${n}`;
  }

  /** «Agregar caja» en un local: pide el nombre (con «Caja N» propuesto), la crea y recarga el tablero. */
  async agregarCaja(g: LocalDeCajas): Promise<void> {
    if (!this.esAdmin || g.id == null || this.administrando) return;
    const nombre = await this.alerta.pedirTexto({
      title: `Nueva caja en ${g.nombre}`,
      etiqueta: 'Nombre de la caja',
      valorInicial: this.nombreSugerido(g),
      maximo: MAX_NOMBRE_CAJA,
      confirmText: 'Crear caja',
    });
    if (nombre === null || this.destruir$.isStopped) return;
    this.administrar(
      this.api.crearCaja({ id_sucursal: g.id, ...(nombre ? { nombre } : {}) }),
      'Caja creada',
      'No se pudo crear la caja',
    );
  }

  /** Lápiz de una caja: pide el nombre nuevo. Sin cambios no se llama al servidor. */
  async renombrarCaja(c: CajaDisponible): Promise<void> {
    if (!this.esAdmin || this.administrando) return;
    const nombre = await this.alerta.pedirTexto({
      title: `Renombrar ${c.nombre}`,
      etiqueta: 'Nombre de la caja',
      valorInicial: c.nombre,
      maximo: MAX_NOMBRE_CAJA,
      confirmText: 'Guardar nombre',
    });
    if (nombre === null || nombre === c.nombre || this.destruir$.isStopped) return;
    this.administrar(this.api.actualizarCaja(c.id_caja, { nombre }), 'Nombre guardado', 'No se pudo renombrar la caja');
  }

  /** Desactiva una caja (con confirmación). Con un turno abierto no se puede: primero se cierra. */
  async desactivarCaja(c: CajaDisponible): Promise<void> {
    if (!this.esAdmin || this.administrando) return;
    if (c.ocupada) {
      this.alerta.toast({ type: 'warning', title: 'Cierre el turno de esta caja antes de desactivarla' });
      return;
    }
    const confirmado = await this.alerta.confirmarPeligro({
      verbo: 'Desactivar',
      objeto: 'caja',
      articulo: 'la',
      nombre: c.nombre.replace(/^caja\s+/i, ''),
      mensaje: 'Nadie podrá abrir turno en ella hasta que la active de nuevo. No se borra nada.',
    });
    if (!confirmado || this.destruir$.isStopped) return;
    this.administrar(this.api.actualizarCaja(c.id_caja, { activa: false }), 'Caja desactivada', 'No se pudo desactivar la caja');
  }

  activarCaja(c: CajaDisponible): void {
    if (!this.esAdmin || this.administrando) return;
    this.administrar(this.api.actualizarCaja(c.id_caja, { activa: true }), 'Caja activada', 'No se pudo activar la caja');
  }

  /** Ejecuta una acción sobre las cajas: avisa, recarga el tablero y muestra el motivo si el servidor la rechaza. */
  private administrar(peticion: Observable<unknown>, exito: string, falla: string): void {
    this.administrando = true;
    this.cdr.markForCheck();
    peticion.pipe(takeUntil(this.destruir$)).subscribe({
      next: () => {
        this.administrando = false;
        this.alerta.toast({ type: 'success', title: exito });
        this.recargarCajas();
      },
      error: (err) => {
        this.administrando = false;
        this.cdr.markForCheck();
        this.alerta.error(errorOperativo(err, falla));
        // Si otro la cambió antes (turno abierto, nombre ya usado), el tablero se pone al día.
        this.recargarCajas();
      },
    });
  }

  abrir(): void {
    if (this.abriendo || this.cargando || this.cargandoCajas || this.errorSesion || this.errorCajas || this.apertura) return;
    if (!this.idCajaElegida || !this.cajasLibres.some(c => c.id_caja === this.idCajaElegida)) {
      this.alerta.toast({ type: 'warning', title: 'Elija una caja' });
      return;
    }
    this.intentoAbrir = true;
    if (this.conEfectivo && !this.montoValido) {
      this.cdr.markForCheck();
      this.alerta.toast({ type: 'warning', title: this.errorMonto || 'Revise el monto inicial.' });
      return;
    }
    this.abriendo = true;
    this.cdr.markForCheck();
    const cuerpo: AbrirCajaBody = this.conEfectivo
      ? { id_caja: this.idCajaElegida, monto_inicial: Math.round((this.montoInicial as number) * 100) / 100 }
      : { id_caja: this.idCajaElegida, sin_efectivo: true };
    this.api
      .abrir(cuerpo)
      .pipe(takeUntil(this.destruir$))
      .subscribe({
        next: () => {
          this.abriendo = false;
          this.montoInicial = null;
          this.conEfectivo = true;
          this.intentoAbrir = false;
          this.descartarConteo();
          this.desgloseAbierto = false;
          this.alerta.toast({ type: 'success', title: 'Caja abierta' });
          this.cargarTodo();
        },
        error: (err) => {
          this.abriendo = false;
          this.cdr.markForCheck();
          this.alerta.error(errorOperativo(err, 'No se pudo abrir la caja'));
        },
      });
  }

  etiquetaModo(modo?: string): string {
    return modo === 'estricto' ? 'Estricto' : 'Blando';
  }

  /** Conserva el cierre existente mientras se despliega el módulo de arqueo. */
  async cerrarSinArqueo(): Promise<void> {
    const apertura = this.apertura;
    if (!apertura || this.cerrando || this.cargando || this.errorSesion || this.arqueoDisponible !== false) return;
    if (this.montoConteo !== null && (!Number.isFinite(this.montoConteo) || this.montoConteo < 0 || this.montoConteo > 10_000_000)) {
      this.alerta.toast({ type: 'warning', title: 'Revise el monto contado al cerrar.' });
      return;
    }
    this.cerrando = true;
    const respuesta = await this.alerta.confirm({
      title: '¿Cerrar el turno?',
      message: `Se cerrará ${apertura.caja_nombre}. El módulo de arqueo aún está pendiente de habilitar en el servidor.`,
      confirmText: 'Cerrar turno',
      cancelText: 'Seguir en el turno',
    });
    if (!respuesta.isConfirmed || this.destruir$.isStopped) {
      this.cerrando = false;
      this.cdr.markForCheck();
      return;
    }
    this.api.cerrar({ id_apertura: apertura.id_apertura, monto_conteo: this.montoConteo, observacion: this.observacion.trim() || null })
      .pipe(takeUntil(this.destruir$))
      .subscribe({
        next: () => {
          this.cerrando = false;
          this.montoConteo = null;
          this.observacion = '';
          this.alerta.toast({ type: 'success', title: 'Turno cerrado' });
          this.cargarTodo();
        },
        error: error => {
          this.cerrando = false;
          this.cdr.markForCheck();
          this.alerta.error(errorOperativo(error, 'No se pudo cerrar el turno'));
        },
      });
  }
}
