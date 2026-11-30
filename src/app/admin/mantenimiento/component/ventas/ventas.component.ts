import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  ViewChild,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  Subject, auditTime, debounceTime, distinctUntilChanged, from, of, switchMap, takeUntil,
  catchError, EMPTY, finalize, map, tap, timer, Observable,
} from 'rxjs';

import { AuthService } from '../../../../auth/service/auth.service';
import { AlertService } from '../../../../shared/services/alert.service';
import { NotificationService } from '../../../../shared/services/notification.service';
import { SonidoCajaService } from '../../../../shared/services/sonido-caja.service';
import { urlImagenAncho, urlMedia } from '../../../../shared/utils/media-url.util';
import { extraerMultiplicador, normalizarCodigo, pareceCodigoExacto } from '../../../../shared/utils/codigo-barras.util';
import { ColaEscaneos } from '../../../../shared/utils/cola-escaneos';
import { ReceptorService } from '../../../service/receptor.service';
import { AlmacenPos, PuntoVentaService, SolicitudVenta } from '../../../service/punto-venta.service';
import { CajaSesionService } from '../../../service/caja-sesion.service';
import { SeguimientoComprobanteService } from '../../../service/seguimiento-comprobante.service';
import { CotizacionService } from '../../../service/cotizacion.service';
import { ConfiguracionFiscalService } from '../../../service/configuracion-fiscal.service';
import { mensajeDeError, errorOperativo, escapeHtmlAlerta, normalizarErrorBlob } from '../../../service/api-base.service';
import { ComprobanteService } from '../../../service/comprobante.service';
import { nombreDescarga } from '../doc/documentos-sunat';
import { descargarArchivo } from '../../../../shared/utils/descargar-archivo';
import { imprimirPdf } from '../../../../shared/utils/imprimir-pdf';
import {
  LineaVenta, PreviewComprobante, ProductoVenta, Receptor, SugerenciaReceptor,
  VentaRegistrada, TIPO_BOLETA, TIPO_FACTURA,
} from '../../../models/admin.models';
import {
  ModoAltaRapida, ProductoRapidoComponent, ResultadoAltaRapida,
} from './producto-rapido/producto-rapido.component';
import { HojaComprobanteComponent } from '../doc/hoja-comprobante/hoja-comprobante.component';
import { HojaComprobante, describirMedioPago, hojaDesdePreview } from '../doc/hoja-comprobante/hoja-comprobante.model';
import { UnidadMedidaPipe } from '../../../../shared/ui/unidad-medida.pipe';
import { BorradorTicket, borrarBorrador, guardarBorrador, leerBorrador } from './borrador-ticket';

const LS_ALMACEN = 'pos_id_almacen';
/** Ventas en espera (carritos guardados para atender a otro cliente): se conservan en este navegador. */
const LS_ESPERA = 'hs.pos.espera';
const MAX_EN_ESPERA = 5;
/** Mismo `limite` que pide PuntoVentaService.cargarCatalogo: con el catálogo recortado, «no está» no es «sin stock». */
const TOPE_CATALOGO_POS = 5000;
/** Tiles que muestra una categoría elegida. */
const MAX_TILES_CATEGORIA = 12;

/** Carrito guardado en espera. */
export interface VentaEnEspera {
  id: string;
  fecha: string;
  lineas: LineaVenta[];
  receptor: Receptor | null;
  tipo: number;
  observaciones: string;
}

/** Un escaneo en cola: código ya normalizado y cantidad del multiplicador `5*código` (1 si no hay). */
interface EscaneoPendiente {
  codigo: string;
  cantidad: number;
}

/**
 * Punto de venta de mostrador.
 *
 * La vista previa del comprobante la calcula el backend, no esta pantalla. Así
 * lo que ve el cajero es exactamente lo que se va a emitir, sin dos fórmulas de
 * IGV que puedan discrepar.
 *
 * OnPush + markForCheck: el shell admin es OnPush; sin refrescarVista() tras HTTP
 * la UI no se pinta hasta el primer click.
 */
@Component({
  selector: 'app-ventas',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, RouterLink, ProductoRapidoComponent, HojaComprobanteComponent, UnidadMedidaPipe],
  templateUrl: './ventas.component.html',
  styleUrls: ['./ventas.component.css', './ventas-ticket.component.css'],
})
export class VentasComponent implements OnInit, OnDestroy {

  @ViewChild('inputProducto') private inputProducto?: ElementRef<HTMLInputElement>;
  @ViewChild('cobro') private cobro?: ElementRef<HTMLElement>;

  private readonly cdr = inject(ChangeDetectorRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Avisos con botón de acción («Descartar», «Imprimir ticket»): AlertService.toast no los admite. */
  private readonly avisos = inject(NotificationService);
  /** Pitidos del lector (ok / error / aviso) con interruptor junto al campo. */
  readonly sonido = inject(SonidoCajaService);
  private readonly seguimiento = inject(SeguimientoComprobanteService);
  private readonly comprobantes = inject(ComprobanteService);
  /** Envío del PDF a la impresora; es un campo para poder sustituirlo en las pruebas (el sistema de pruebas no admite vi.mock). */
  private readonly imprimirDocumento = imprimirPdf;

  /** Fuerza repaint bajo shell OnPush (mismo patrón que Productos/Clientes). También pide guardar el borrador del ticket. */
  private refrescarVista(): void {
    this.cdr.markForCheck();
    this.guardarBorrador$.next();
  }

  readonly TIPO_FACTURA = TIPO_FACTURA;
  readonly TIPO_BOLETA = TIPO_BOLETA;

  /**
   * Cola serial de escaneos: el Enter del lector vacía el campo y encola el código, así dos
   * productos seguidos nunca se concatenan ni se pierden aunque el primero espere al servidor.
   */
  private readonly colaEscaneos = new ColaEscaneos<EscaneoPendiente>(
    (escaneo) => this.resolverEscaneo(escaneo),
    () => {
      this.buscandoProducto = false;
      this.refrescarVista();
    },
  );

  /** Verdadero mientras haya un escaneo en curso o esperando turno. */
  private get escaneandoCodigo(): boolean {
    return this.colaEscaneos.ocupada;
  }

  /** Código cuya verificación falló por red/servidor (no 404): «Reintentar» lo vuelve a encolar. */
  private codigoParaReintentar: EscaneoPendiente | null = null;

  idTipo: number = TIPO_BOLETA;
  /** Serie fiscal solo lectura: la asigna el sistema según boleta/factura. */
  serie = '';
  private serieBoletaCfg = 'BBB1';
  private serieFacturaCfg = 'FFF1';
  avisoEmisionFiscal = '';
  observaciones = '';
  enviarPorCorreo = false;
  /** Correo escrito en el POS cuando el cliente elegido no tiene uno registrado. */
  correoCliente = '';
  emitirComprobante = true;

  /** Almacén activo del POS (caja → almacén; se puede cambiar). */
  almacenes: AlmacenPos[] = [];
  idAlmacen: number | null = null;
  /** Evita doble cambio / UI mientras recarga catálogo del almacén. */
  cambiandoAlmacen = false;
  cargandoContextoPos = true;
  errorContextoPos = '';
  errorCatalogo = '';
  errorMetodosPago = '';
  errorCuentasBancarias = '';
  errorPasarelaCaja = '';
  errorSeriesFiscales = '';

  // ── Receptor ──────────────────────────────────────────────────
  textoReceptor = '';
  receptor: Receptor | null = null;
  sugerenciasReceptor: SugerenciaReceptor[] = [];
  indiceReceptor = -1;
  buscandoReceptor = false;
  errorBusquedaReceptor = '';

  // ── Productos ─────────────────────────────────────────────────
  textoProducto = '';
  sugerenciasProducto: ProductoVenta[] = [];
  indiceProducto = -1;
  buscandoProducto = false;
  errorBusquedaProducto = '';
  /** Último intento explícito (Enter / lector) que no encontró nada; habilita la tarjeta «Sin resultados». */
  busquedaFallida: { texto: string; esCodigo: boolean; desdeLector?: boolean } | null = null;

  // ── Alta rápida de producto ───────────────────────────────────
  /** Admin/vendedor: los únicos roles que pueden crear productos e ingresar stock (se lee una vez). */
  private editaCatalogo = false;
  panelAltaRapida = false;
  modoAltaRapida: ModoAltaRapida = 'crear';
  textoInicialAlta = '';
  codigoInicialAlta = '';
  productoIngresoAlta: ProductoVenta | null = null;
  /** Línea del carrito recién creada o con stock recién ingresado: se resalta unos segundos. */
  idLineaDestacada: number | null = null;

  // ── Carrito ───────────────────────────────────────────────────
  lineas: LineaVenta[] = [];
  /** Productos del carrito cuyo stock no se pudo confirmar (catálogo recortado): no bloquean el cobro, decide el servidor. */
  readonly stockSinVerificar = new Set<number>();
  /** Mientras «Actualizar stock» vuelve a pedir el catálogo del almacén. */
  actualizandoStock = false;

  // ── Ventas en espera ──────────────────────────────────────────
  enEspera: VentaEnEspera[] = [];
  panelEspera = false;

  // ── Cobro ─────────────────────────────────────────────────────
  metodosPago: { id_metodo: number; nombre: string; tipo: string }[] = [];
  lineasPago: {
    id_metodo: number | null;
    monto: number | null;
    referencia: string;
    monto_recibido: number | null;
    id_cuenta_bancaria: number | null;
    voucher_pos: string;
    validacion: string;
    referencia_externa: string;
    yape_orden_id: string;
    yape_estado: string;
  }[] = [this.lineaPagoVacia()];
  lineaCredito: {
    credito_activo: boolean;
    disponible: number;
    limite_credito: number;
    saldo_pendiente: number;
    dias_credito: number;
    denominacion: string;
  } | null = null;
  errorLineaCredito = '';
  cargandoLineaCredito = false;
  cuentasBancarias: any[] = [];
  pasarelaInfo: any = null;
  yapeCargando = false;

  /** Chip informativo: turno de caja (modo blando no bloquea cobro). */
  cajaChip: { abierta: boolean; etiqueta: string; modo: string } | null = null;

  /** Cotización cargada vía ?cotizacion=ID (no bloquea cobro normal). */
  idCotizacionCargada: number | null = null;
  codigoCotizacionCargada = '';
  errorReceptorCotizacion = '';
  private idAlmacenCotizacion: number | null = null;

  private lineaPagoVacia() {
    return {
      id_metodo: null as number | null,
      monto: null as number | null,
      referencia: '',
      monto_recibido: null as number | null,
      id_cuenta_bancaria: null as number | null,
      voucher_pos: '',
      validacion: '',
      referencia_externa: '',
      yape_orden_id: '',
      yape_estado: '',
    };
  }

  /** Hoja del comprobante para la vista previa (memoizada por referencia de `preview`). */
  get hojaPreview(): HojaComprobante | null {
    // MEDIO DE PAGO con montos, recibido y vuelto tal como los escribe el cajero (el recibido no recalcula la vista previa).
    const medio = this.preview ? this.medioPagoHoja() : '';
    if (this.preview !== this.hojaDePreview || medio !== this.medioDeHoja) {
      this.hojaDePreview = this.preview;
      this.medioDeHoja = medio;
      this.hojaMemo = this.preview ? hojaDesdePreview(this.preview, medio ? { medioPago: medio } : {}) : null;
    }
    return this.hojaMemo;
  }

  /** «Efectivo S/ 100.00 · Yape S/ 40.00 · Recibido … · Vuelto …» de las líneas de pago elegidas ('' si no hay). */
  private medioPagoHoja(): string {
    const simbolo = this.preview?.moneda?.simbolo || 'S/';
    return describirMedioPago(
      this.lineasPago
        .filter((l) => !!l.id_metodo)
        .map((l) => {
          const efectivo = this.esEfectivo(l.id_metodo);
          return {
            metodo: this.metodosPago.find((m) => m.id_metodo === l.id_metodo)?.nombre ?? '',
            monto: Number(l.monto) || 0,
            monto_recibido: efectivo && l.monto_recibido != null ? Number(l.monto_recibido) : null,
            vuelto: efectivo ? this.vueltoDe(l) : null,
          };
        }),
      simbolo,
    );
  }

  /** @deprecated compat: se deriva de lineasPago[0] */
  get idMetodoPago(): number | null {
    return this.lineasPago[0]?.id_metodo ?? null;
  }
  set idMetodoPago(v: number | null) {
    if (this.lineasPago[0]) this.lineasPago[0].id_metodo = v;
  }
  montoRecibido: number | null = null;

  // ── Vista previa y resultado ──────────────────────────────────
  preview: PreviewComprobante | null = null;
  calculandoPreview = false;
  /** Última vista previa convertida: la hoja solo se recalcula cuando llega una nueva, no en cada detección. */
  private hojaDePreview: PreviewComprobante | null = null;
  private hojaMemo: HojaComprobante | null = null;
  /** Texto de MEDIO DE PAGO con el que se armó `hojaMemo`. */
  private medioDeHoja = '';
  errorPreview = '';
  emitiendo = false;
  ultimaVenta: VentaRegistrada | null = null;
  /** Vuelto que se entregó en la última venta (null si no hubo), para el detalle de la barra de «venta cobrada». */
  ultimaVentaVuelto: number | null = null;

  /** % de recargo por pagar con tarjeta que informa el servidor (0 = sin recargo); solo alimenta la estimación en vivo. */
  recargoTarjetaPct = 0;
  /** Si el último cálculo enviado al servidor incluía un pago con tarjeta (para saber cuándo recalcular al dejarla). */
  private previewConTarjeta = false;
  /** `cobrar()` completó con el total el monto de un único medio de pago (se deshace si no se cobra). */
  private montoUnicoAutocompletado = false;

  private claveIdempotencia = '';

  // ── Borrador del ticket en armado ─────────────────────────────
  /** Usuario de la sesión; con 0 el borrador queda apagado. */
  private idUsuario = 0;
  /** Hasta que se intenta restaurar no se guarda ni se borra nada (un guardado temprano pisaría el borrador). */
  private borradorActivo = false;
  /** Se envió el cobro y no ha llegado la respuesta (o falló sin saberse si se registró). */
  private cobroEnCurso = false;
  /** Almacén del borrador restaurado, mientras el contexto del POS aún no fija `idAlmacen`. */
  private almacenDelBorrador: number | null = null;
  /** Último contenido guardado (sin la hora): evita reescribir lo mismo. */
  private ultimoBorradorJson = '';
  private readonly guardarBorrador$ = new Subject<void>();
  private readonly buscarReceptor$ = new Subject<string>();
  private readonly documentoExacto$ = new Subject<string>();
  private readonly buscarProducto$ = new Subject<string>();
  private readonly recalcular$ = new Subject<void>();
  private readonly cambiarAlmacen$ = new Subject<number>();
  private readonly destruir$ = new Subject<void>();
  private busquedaProductoId = 0;
  /** Evita re-disparar la misma búsqueda automática de DNI/RUC. */
  private ultimoDocumentoAuto = '';
  private autoEligiendoReceptor = false;
  /** Generación para no apagar el spinner si un cambio de almacén canceló al anterior. */
  private generacionAlmacen = 0;

  constructor(
    private readonly receptorService: ReceptorService,
    private readonly puntoVenta: PuntoVentaService,
    private readonly alerta: AlertService,
    private readonly cajaSesion: CajaSesionService,
    private readonly cotizaciones: CotizacionService,
    private readonly fiscalCfg: ConfiguracionFiscalService,
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly auth: AuthService,
  ) {}

  ngOnInit(): void {
    this.editaCatalogo = this.auth.puedeEditarCatalogo();
    this.claveIdempotencia = this.puntoVenta.nuevaClaveIdempotencia();
    this.escucharBusquedaReceptor();
    this.escucharBusquedaProducto();
    this.escucharRecalculo();
    this.escucharCambioAlmacen();
    this.cargarMetodosPago();
    this.cargarSeriesFiscales();
    this.cargarContextoPos();
    this.cargarChipCaja();
    this.enEspera = this.leerEspera();
    // auditTime y no debounceTime: con refrescos seguidos (cálculo del servidor, spinners) un debounce se
    // reiniciaría una y otra vez; así el ticket se guarda como mucho 400 ms después del primer cambio.
    this.guardarBorrador$.pipe(auditTime(400), takeUntil(this.destruir$)).subscribe(() => this.guardarBorradorAhora());
    // Antes de escuchar la URL: si llega con una cotización, el ticket recuperado ya debe estar a la vista.
    this.restaurarBorrador();
    this.route.queryParamMap.pipe(takeUntil(this.destruir$)).subscribe((params) => {
      const id = Number(params.get('cotizacion') || 0);
      if (id > 0 && id !== this.idCotizacionCargada) {
        this.recibirCotizacion(id);
      }
    });
  }

  /**
   * Llega una cotización con un ticket a medias (recuperado o en pantalla): el ticket pasa a «en espera»
   * para no perderlo. Con 5 ya en espera no hay dónde ponerlo: no se carga la cotización.
   */
  private recibirCotizacion(id: number): void {
    if (this.lineas.length) {
      if (this.enEspera.length >= MAX_EN_ESPERA) {
        void this.alerta.warning({
          title: 'No se cargó la cotización',
          message: 'Cobre o descarte una venta en espera para cargar la cotización.',
        });
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { cotizacion: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
        return;
      }
      this.apartarEnEspera();
      this.alerta.toast({ type: 'info', title: 'Su ticket anterior quedó en espera', timer: 4000 });
    }
    this.cargarCotizacionEnPos(id);
  }

  get nombreAlmacenActivo(): string {
    if (!this.idAlmacen) return '';
    const a = this.almacenes.find((x) => x.id_almacen === this.idAlmacen);
    if (!a) return '';
    return a.sucursal ? `${a.nombre} · ${a.sucursal}` : a.nombre;
  }

  /** Hidrata carrito/cliente desde Cotizaciones sin tocar el cobro. */
  private cargarCotizacionEnPos(id: number): void {
    this.errorReceptorCotizacion = '';
    this.cotizaciones.porId(id).pipe(takeUntil(this.destruir$)).subscribe({
      next: (cot) => {
        if (cot.estado === 'convertida') {
          this.alerta.toast({
            type: 'warning',
            title: 'Cotización ya convertida',
            message: cot.id_venta ? `Venta #${cot.id_venta}` : undefined,
          });
          this.refrescarVista();
          return;
        }
        this.receptor = null;
        this.lineaCredito = null;
        this.errorLineaCredito = '';
        if (cot.valida_hasta) {
          const fin = new Date(cot.valida_hasta + 'T23:59:59');
          if (fin.getTime() < Date.now()) {
            this.alerta.toast({
              type: 'warning',
              title: 'Cotización vencida',
              message: 'Se cargan precios de la cotización; revise stock actual.',
              timer: 4500,
            });
          }
        }

        this.idCotizacionCargada = cot.id_proforma;
        this.codigoCotizacionCargada = cot.codigo || `#${cot.id_proforma}`;
        this.idAlmacenCotizacion = cot.id_almacen ? Number(cot.id_almacen) : null;
        if (this.idAlmacenCotizacion) this.idAlmacen = this.idAlmacenCotizacion;
        this.lineas = (cot.items || []).map((i) => ({
          id_producto: i.id_producto,
          descripcion: i.descripcion || 'Producto',
          sku: i.sku || '',
          unidad_medida: 'NIU',
          cantidad: Number(i.cantidad),
          precio_unitario: Number(i.precio_unitario),
          descuento: 0,
          stock_disponible: this.puntoVenta.productoPorId(i.id_producto)?.stock_disponible ?? 0,
        }));
        this.observaciones = cot.observaciones || '';

        if (cot.id_cliente) {
          this.receptorService.porCliente(cot.id_cliente).pipe(
            takeUntil(this.destruir$),
          ).subscribe({
            next: (receptor) => {
              this.aplicarReceptor(receptor);
              this.pedirRecalculo();
              this.refrescarVista();
            },
            error: (error) => {
              this.errorReceptorCotizacion = mensajeDeError(
                error,
                'No se pudo verificar el cliente de la cotización',
              );
              this.pedirRecalculo();
              this.refrescarVista();
            },
          });
        } else if (cot.id_empresa) {
          this.receptorService.porEmpresa(cot.id_empresa).pipe(
            takeUntil(this.destruir$),
          ).subscribe({
            next: (receptor) => {
              this.aplicarReceptor(receptor);
              this.pedirRecalculo();
              this.refrescarVista();
            },
            error: (error) => {
              this.errorReceptorCotizacion = mensajeDeError(
                error,
                'No se pudo verificar la empresa de la cotización',
              );
              this.pedirRecalculo();
              this.refrescarVista();
            },
          });
        } else if (cot.cliente_nombre) {
          this.receptor = {
            tipo_documento: 1,
            numero_documento: '00000000',
            denominacion: cot.cliente_nombre,
            origen: 'generico',
          } as Receptor;
          this.pedirRecalculo();
        } else {
          this.pedirRecalculo();
        }

        this.cargarCatalogoParaCotizacion();
        this.alerta.toast({
          type: 'info',
          title: `Cotización ${this.codigoCotizacionCargada}`,
          message: 'Revise stock y cobre cuando esté listo.',
          timer: 3500,
        });
        this.refrescarVista();
      },
      error: (e) => {
        this.alerta.error(errorOperativo(e, 'No se pudo cargar la cotización'));
        this.refrescarVista();
      },
    });
  }

  /** Recarga el almacén de la cotización antes de validar stock en el POS. */
  private cargarCatalogoParaCotizacion(): void {
    if (!this.idAlmacen) {
      this.sincronizarStockCarritoDesdeCatalogo(true);
      return;
    }
    this.puntoVenta.cargarCatalogo(true, this.idAlmacen).pipe(
      takeUntil(this.destruir$),
      catchError((error) => {
        this.errorCatalogo = mensajeDeError(error, 'No se pudo cargar el catálogo de la cotización');
        this.refrescarVista();
        return EMPTY;
      }),
    ).subscribe(() => {
      this.sincronizarStockCarritoDesdeCatalogo(true);
      this.pedirRecalculo();
      this.refrescarVista();
    });
  }

  /** Atajo: manda el carrito actual a Cotizaciones (sessionStorage). */
  irACotizarCarrito(): void {
    if (!this.lineas.length) {
      this.alerta.toast({ type: 'warning', title: 'Agregue productos antes de cotizar' });
      return;
    }
    try {
      sessionStorage.setItem(
        'pos_cotizacion_borrador',
        JSON.stringify({
          lineas: this.lineas,
          receptor: this.receptor,
          observaciones: this.observaciones,
          id_almacen: this.idAlmacen,
        }),
      );
    } catch { /* ignore */ }
    void this.router.navigate(['/dashboard/mantenimiento/cotizaciones'], {
      queryParams: { desdePos: 1 },
    });
  }

  private cargarChipCaja(): void {
    this.cajaSesion.sesion().pipe(takeUntil(this.destruir$), catchError(() => of(null))).subscribe((s) => {
      if (!s) {
        this.cajaChip = null;
        this.refrescarVista();
        return;
      }
      this.cajaChip = {
        abierta: !!s.abierta,
        modo: s.modo || 'blando',
        etiqueta: s.abierta
          ? `Caja: ${s.apertura?.caja_nombre || 'abierta'}${s.apertura?.sucursal_nombre ? ` · ${s.apertura.sucursal_nombre}` : ''}`
          : 'Caja: sin apertura',
      };
      this.refrescarVista();
    });
  }

  ngOnDestroy(): void {
    this.guardarBorradorAhora(); // sin esperar el retardo: se va de la pantalla
    this.colaEscaneos.vaciar();
    this.destruir$.next();
    this.destruir$.complete();
  }

  /** Soft refresh del catálogo al volver a la pestaña (si TTL venció). */
  @HostListener('document:visibilitychange')
  onVisibilidad(): void {
    if (document.visibilityState === 'hidden') {
      this.guardarBorradorAhora(); // la pestaña puede no volver (cierre, suspensión del equipo)
      return;
    }
    if (document.visibilityState !== 'visible') return;
    if (this.cambiandoAlmacen || this.emitiendo) return;
    if (!this.puntoVenta.catalogoExpirado) return;
    this.puntoVenta
      .cargarCatalogo(false, this.idAlmacen)
      .pipe(
        takeUntil(this.destruir$),
        catchError(() => EMPTY),
      )
      .subscribe((lista) => {
        if (lista) this.sincronizarStockCarritoDesdeCatalogo(false);
        this.refrescarVista();
      });
  }

  /** Cierre o recarga de la pestaña: el ticket se guarda al instante. */
  @HostListener('window:pagehide')
  alOcultarPagina(): void {
    this.guardarBorradorAhora();
  }

  /**
   * F9 = Cobrar, igual que el botón: mismo método y misma condición de habilitado.
   * No actúa con un diálogo abierto (la confirmación del cobro, el alta rápida…) ni al mantener la tecla.
   */
  @HostListener('document:keydown.F9', ['$event'])
  alPulsarF9(evento: Event): void {
    evento.preventDefault();
    if ((evento as KeyboardEvent).repeat) return;
    if (this.panelAltaRapida || document.querySelector('.swal2-container')) return;
    // Con productos por encima del stock el botón está apagado: se explica en vez de no hacer nada.
    if (this.hayLineasSobreStock && !this.emitiendo) {
      this.avisarCobroBloqueadoPorStock();
      return;
    }
    if (!this.puedeEmitir) return;
    this.cobrar();
  }

  private cargarContextoPos(): void {
    this.cargandoContextoPos = true;
    this.errorContextoPos = '';
    this.refrescarVista();
    this.puntoVenta.contextoPos().pipe(
      takeUntil(this.destruir$),
      catchError((error) => {
        this.errorContextoPos = mensajeDeError(error, 'No se pudo cargar el contexto del punto de venta');
        this.refrescarVista();
        return of(null);
      }),
      finalize(() => {
        this.cargandoContextoPos = false;
        this.refrescarVista();
      }),
    ).subscribe((ctx) => {
      if (!ctx) return;
      this.almacenes = ctx.almacenes ?? [];
      this.recargoTarjetaPct = Math.max(0, Number(ctx.recargo_tarjeta_pct) || 0);

      const guardado = Number(localStorage.getItem(LS_ALMACEN) || 0);
      const enLista = this.almacenes.some((a) => a.id_almacen === guardado);
       const almacenCotizacionEnLista = this.idAlmacenCotizacion
         && this.almacenes.some((a) => a.id_almacen === this.idAlmacenCotizacion);
       if (almacenCotizacionEnLista) {
         this.idAlmacen = this.idAlmacenCotizacion;
       } else if (enLista) {
        this.idAlmacen = guardado;
      } else if (ctx.almacen_default && this.almacenes.some((a) => a.id_almacen === ctx.almacen_default)) {
        this.idAlmacen = ctx.almacen_default;
      } else {
        this.idAlmacen = this.almacenes[0]?.id_almacen ?? null;
      }

      if (this.idAlmacen) {
        localStorage.setItem(LS_ALMACEN, String(this.idAlmacen));
      }

      this.restaurarSerie();
      this.refrescarVista();
      if (!this.idAlmacen) return;

      this.cargarCatalogoAlmacen(this.idAlmacen, true);
    });
  }

  reintentarCargaPos(): void {
    if (this.cargandoContextoPos || this.cambiandoAlmacen || this.emitiendo) return;
    this.cargarContextoPos();
  }

  private cargarCatalogoAlmacen(idAlmacen: number, actualizarCarrito: boolean): void {
    this.errorCatalogo = '';
    this.refrescarVista();
    this.puntoVenta
      .cargarCatalogo(true, idAlmacen)
      .pipe(
        takeUntil(this.destruir$),
        catchError((error) => {
          this.errorCatalogo = mensajeDeError(error, 'No se pudo cargar el catálogo del almacén');
          this.refrescarVista();
          return EMPTY;
        }),
        tap(() => {
          if (actualizarCarrito) {
            this.sincronizarStockCarritoDesdeCatalogo(true);
            this.pedirRecalculo();
          }
        }),
        finalize(() => this.refrescarVista()),
      )
      .subscribe();
  }

  reintentarCargaCatalogo(): void {
    if (!this.idAlmacen || this.cambiandoAlmacen || this.emitiendo) return;
    this.cargarCatalogoAlmacen(this.idAlmacen, true);
  }

  /**
   * Cambia el almacén del POS. El cobro no se toca: solo catálogo + stock del carrito.
   * Si la API falla, se revierte al almacén anterior.
   */
  cambiarAlmacen(id: number | string): void {
    const nuevo = Number(id);
    if (!Number.isFinite(nuevo) || nuevo <= 0 || nuevo === this.idAlmacen) return;
    if (this.emitiendo) return;
    this.cambiarAlmacen$.next(nuevo);
  }

  private escucharCambioAlmacen(): void {
    this.cambiarAlmacen$
      .pipe(
        switchMap((nuevo) => {
          const anterior = this.idAlmacen;
          // Comparar aquí (no distinctUntilChanged): tras un fallo se revierte
          // y el usuario debe poder reintentar el mismo almacén.
          if (nuevo === anterior) return EMPTY;

          const gen = ++this.generacionAlmacen;
          this.cambiandoAlmacen = true;
          this.idAlmacen = nuevo;
          localStorage.setItem(LS_ALMACEN, String(nuevo));
          this.sugerenciasProducto = [];
          this.textoProducto = '';
          this.indiceProducto = -1;
          this.aplicarSeriePorTipo();
          this.refrescarVista();

          const nombre =
            this.almacenes.find((a) => a.id_almacen === nuevo)?.nombre ?? `Almacén ${nuevo}`;

          this.puntoVenta.invalidarCatalogo();
          return this.puntoVenta.cargarCatalogo(true, nuevo).pipe(
            tap(() => {
              this.sincronizarStockCarritoDesdeCatalogo(true);
              this.alerta.toast({
                type: 'info',
                title: `Stock de ${nombre}`,
                timer: 2200,
              });
              this.refrescarVista();
            }),
            catchError((error) => {
              this.idAlmacen = anterior;
              this.errorCatalogo = mensajeDeError(error, 'No se pudo cargar el catálogo del almacén');
              if (anterior) {
                localStorage.setItem(LS_ALMACEN, String(anterior));
              } else {
                localStorage.removeItem(LS_ALMACEN);
              }
              this.restaurarSerie();
              this.alerta.toast({
                type: 'error',
                title: 'No se pudo cambiar el almacén',
                message: `${this.errorCatalogo}. Se mantiene el almacén anterior.`,
                timer: 4500,
              });
              this.refrescarVista();
              // Rehidratar catálogo del almacén que quedó activo (sin romper el cobro).
              if (anterior) {
                this.puntoVenta
                  .cargarCatalogo(true, anterior)
                  .pipe(
                    takeUntil(this.destruir$),
                    catchError(() => EMPTY),
                    tap(() => this.sincronizarStockCarritoDesdeCatalogo(false)),
                    finalize(() => this.refrescarVista()),
                  )
                  .subscribe();
              }
              return EMPTY;
            }),
            finalize(() => {
              if (this.generacionAlmacen === gen) {
                this.cambiandoAlmacen = false;
              }
              this.refrescarVista();
            }),
          );
        }),
        takeUntil(this.destruir$),
      )
      .subscribe();
  }

  /**
   * Ajusta stock_disponible de cada línea con el catálogo del almacén activo.
   * No vacía el carrito; solo avisa si hay líneas que superan el stock.
   * Con el catálogo recortado (tope de 5 000) un producto ausente no se da por agotado.
   */
  private sincronizarStockCarritoDesdeCatalogo(avisar: boolean): void {
    if (!this.lineas.length) return;

    const catalogoCompleto = (this.puntoVenta.catalogoCacheado?.length ?? 0) < TOPE_CATALOGO_POS;

    for (const linea of this.lineas) {
      const producto = this.puntoVenta.productoPorId(linea.id_producto);
      if (producto) {
        this.stockSinVerificar.delete(linea.id_producto);
        linea.stock_disponible = Number(producto.stock_disponible ?? 0);
      } else if (catalogoCompleto) {
        this.stockSinVerificar.delete(linea.id_producto);
        linea.stock_disponible = 0;
      } else {
        // No vino en un catálogo recortado: se deja el stock que traía y no se bloquea por esta línea.
        this.stockSinVerificar.add(linea.id_producto);
      }
    }

    const sobran = this.lineas.filter((l) => this.superaStock(l)).length;
    if (avisar && sobran) {
      this.alerta.toast({
        type: 'warning',
        destacado: true,
        clave: 'pos-stock-catalogo',
        title: `Revise el ticket: ${sobran} ${sobran === 1 ? 'producto supera' : 'productos superan'} el stock de ${this.nombreAlmacenActivo ? `«${this.nombreAlmacenActivo}»` : 'este almacén'}`,
        message: 'Baje las cantidades marcadas o ingrese stock antes de cobrar.',
        timer: 6000,
      });
    }

    this.pedirRecalculo();
  }

  /** Carga las series efectivas de comprobantes. No son editables en el POS. */
  private cargarSeriesFiscales(): void {
    this.fiscalCfg
      .seriesPos()
      .pipe(
        takeUntil(this.destruir$),
        catchError((error) => {
          this.errorSeriesFiscales = mensajeDeError(error, 'No se pudieron cargar las series fiscales');
          this.avisoEmisionFiscal = this.errorSeriesFiscales;
          this.refrescarVista();
          return of(null);
        }),
      )
      .subscribe((s) => {
        if (s) {
          this.errorSeriesFiscales = '';
          this.serieBoletaCfg = s.serie_boleta || 'BBB1';
          this.serieFacturaCfg = s.serie_factura || 'FFF1';
          this.avisoEmisionFiscal = s.mensaje ?? '';
        } else if (!this.errorSeriesFiscales) {
          this.avisoEmisionFiscal = '';
        }
        this.aplicarSeriePorTipo();
        this.refrescarVista();
      });
  }

  reintentarSeriesFiscales(): void {
    if (this.emitiendo) return;
    this.cargarSeriesFiscales();
  }

  private aplicarSeriePorTipo(): void {
    this.serie =
      this.idTipo === TIPO_FACTURA ? this.serieFacturaCfg : this.serieBoletaCfg;
  }

  /** @deprecated localStorage ya no define la serie; se mantiene nombre por llamadas existentes. */
  private restaurarSerie(): void {
    this.aplicarSeriePorTipo();
  }

  // ── Búsqueda del cliente ─────────────────────────────────────

  private escucharBusquedaReceptor(): void {
    this.buscarReceptor$
      .pipe(
        debounceTime(200),
        distinctUntilChanged((anterior, actual) => anterior === actual && !this.errorBusquedaReceptor),
        switchMap((termino) => {
          if (termino.trim().length < 2) {
            this.errorBusquedaReceptor = '';
            return of([] as SugerenciaReceptor[]);
          }
          // DNI/RUC completo lo resuelve documentoExacto$ (base o SUNAT).
          if (this.esDocumentoExacto(termino)) return of([] as SugerenciaReceptor[]);
          this.errorBusquedaReceptor = '';
          this.buscandoReceptor = true;
          return this.receptorService.sugerencias(termino).pipe(
            catchError((error) => {
              this.errorBusquedaReceptor = mensajeDeError(error, 'No se pudieron buscar clientes');
              this.refrescarVista();
              return of([] as SugerenciaReceptor[]);
            }),
          );
        }),
        takeUntil(this.destruir$),
      )
      .subscribe((sugerencias) => {
        this.buscandoReceptor = false;
        this.sugerenciasReceptor = sugerencias;
        this.indiceReceptor = -1;
        this.intentarAutocompletarSugerencia(sugerencias);
        this.refrescarVista();
      });

    this.documentoExacto$
      .pipe(
        debounceTime(280),
        distinctUntilChanged((anterior, actual) => anterior === actual && !this.errorBusquedaReceptor),
        switchMap((documento) => {
          this.errorBusquedaReceptor = '';
          this.buscandoReceptor = true;
          this.sugerenciasReceptor = [];
          this.refrescarVista();
          return this.receptorService.buscar(documento).pipe(
            catchError((error) => {
              this.buscandoReceptor = false;
              this.ultimoDocumentoAuto = '';
              this.errorBusquedaReceptor = mensajeDeError(error, 'No se pudo verificar el documento');
              this.refrescarVista();
              return EMPTY;
            }),
          );
        }),
        takeUntil(this.destruir$),
      )
      .subscribe((receptor) => {
        this.buscandoReceptor = false;
        this.aplicarReceptor(receptor);
        this.refrescarVista();
      });
  }

  alEscribirReceptor(): void {
    const texto = this.textoReceptor.trim();
    if (this.esDocumentoExacto(texto)) {
      const documento = texto.replace(/\D/g, '');
      if (documento !== this.ultimoDocumentoAuto) {
        this.ultimoDocumentoAuto = documento;
        this.documentoExacto$.next(documento);
      }
      return;
    }

    this.ultimoDocumentoAuto = '';
    this.buscarReceptor$.next(this.textoReceptor);
  }

  private esDocumentoExacto(texto: string): boolean {
    const limpio = texto.trim();
    if (!/^\d+$/.test(limpio)) return false;
    return limpio.length === 8 || limpio.length === 11;
  }

  /** Si la base ya tiene un match claro, lo aplica solo (sin click). */
  private intentarAutocompletarSugerencia(sugerencias: SugerenciaReceptor[]): void {
    if (this.autoEligiendoReceptor || !sugerencias.length) return;

    const texto = this.textoReceptor.trim().toLowerCase();
    const digitos = this.textoReceptor.replace(/\D/g, '');

    const exactaPorDoc = sugerencias.find(
      (s) => (s.numero_documento || '').replace(/\D/g, '') === digitos
        && (digitos.length === 8 || digitos.length === 11),
    );
    if (exactaPorDoc) {
      this.autoEligiendoReceptor = true;
      this.elegirSugerenciaReceptor(exactaPorDoc);
      return;
    }

    if (sugerencias.length === 1 && texto.length >= 3) {
      const unica = sugerencias[0];
      const nombre = (unica.denominacion || '').toLowerCase();
      const doc = (unica.numero_documento || '').replace(/\D/g, '');
      if (nombre.includes(texto) || texto.includes(doc) || doc.startsWith(digitos)) {
        this.autoEligiendoReceptor = true;
        this.elegirSugerenciaReceptor(unica);
      }
    }
  }

  /** El documento completo se busca directo, sin esperar a las sugerencias. */
  get documentoCompleto(): boolean {
    return this.esDocumentoExacto(this.textoReceptor);
  }

  buscarDocumento(): void {
    const documento = this.textoReceptor.replace(/\D/g, '');
    if (!this.documentoCompleto) {
      this.alerta.toast({ type: 'warning', title: 'Ingrese un DNI de 8 dígitos o un RUC de 11' });
      return;
    }

    this.ultimoDocumentoAuto = documento;
    this.documentoExacto$.next(documento);
  }

  elegirSugerenciaReceptor(sugerencia: SugerenciaReceptor): void {
    this.sugerenciasReceptor = [];
    const consulta$ = sugerencia.tipo === 'empresa'
      ? this.receptorService.porEmpresa(sugerencia.id_empresa!)
      : this.receptorService.porCliente(sugerencia.id_cliente!);

    consulta$.pipe(takeUntil(this.destruir$)).subscribe({
      next: (receptor) => {
        this.autoEligiendoReceptor = false;
        this.aplicarReceptor(receptor);
        this.refrescarVista();
      },
      error: (error) => {
        this.autoEligiendoReceptor = false;
        this.refrescarVista();
        this.alerta.error({ message: mensajeDeError(error) });
      },
    });
  }

  usarConsumidorFinal(): void {
    this.receptorService
      .consumidorFinal()
      .pipe(takeUntil(this.destruir$))
      .subscribe({
        next: (receptor) => {
          this.aplicarReceptor(receptor);
          this.refrescarVista();
        },
        error: (error) => {
          this.errorBusquedaReceptor = mensajeDeError(error, 'No se pudo cargar el consumidor final');
          this.refrescarVista();
        },
      });
  }

  private aplicarReceptor(receptor: Receptor): void {
    this.receptor = receptor;
    this.errorBusquedaReceptor = '';
    this.errorReceptorCotizacion = '';
    this.textoReceptor = '';
    this.sugerenciasReceptor = [];
    this.ultimoDocumentoAuto = '';
    this.autoEligiendoReceptor = false;
    this.refrescarVista();

    // Con RUC lo natural es factura; con DNI, boleta.
    const tipoNuevo = receptor.tipo_documento === 6 ? TIPO_FACTURA : TIPO_BOLETA;
    if (tipoNuevo !== this.idTipo) {
      this.idTipo = tipoNuevo;
      this.aplicarSeriePorTipo();
    }

    if (receptor.advertencia) {
      this.alerta.toast({ type: 'warning', title: receptor.advertencia, timer: 5000 });
    }

    this.cargarLineaCredito();
    this.pedirRecalculo();
  }

  quitarReceptor(): void {
    this.receptor = null;
    this.lineaCredito = null;
    this.errorLineaCredito = '';
    this.errorReceptorCotizacion = '';
    this.pedirRecalculo();
  }

  // ── Búsqueda de productos ────────────────────────────────────

  private escucharBusquedaProducto(): void {
    this.buscarProducto$
      .pipe(
        debounceTime(50),
        distinctUntilChanged((anterior, actual) => anterior === actual && !this.errorBusquedaProducto),
        takeUntil(this.destruir$),
      )
      .subscribe((termino) => {
        const texto = termino.trim();
        if (!texto) {
          this.buscandoProducto = false;
          this.sugerenciasProducto = [];
          this.indiceProducto = -1;
          this.refrescarVista();
          return;
        }
        // Escáner + Enter: el producto ya entró al carrito y el buscador se vació antes de que
        // llegara esta búsqueda con retraso; si no se descarta, la lista reaparece sobre la pantalla.
        if (this.textoProducto.trim() !== texto) return;

        if (this.puntoVenta.tieneCatalogo) {
          const locales = this.puntoVenta.filtrarLocal(texto);
          if (locales.length) {
            this.buscandoProducto = false;
            this.sugerenciasProducto = locales;
            this.indiceProducto = -1;
            this.busquedaFallida = null;
            this.refrescarVista();
            return;
          }
        }

        // Sin coincidencia local: se confirma contra la base de datos. Esto cubre
        // productos nuevos o catálogos en caché todavía desactualizados.
        const busquedaId = ++this.busquedaProductoId;
        this.buscandoProducto = true;
        this.errorBusquedaProducto = '';
        this.busquedaFallida = null;
        this.refrescarVista();
        this.puntoVenta.buscarProductos(texto, 12, this.idAlmacen).pipe(
          catchError((error) => {
            if (busquedaId === this.busquedaProductoId) {
              this.errorBusquedaProducto = mensajeDeError(error, 'No se pudieron buscar productos');
              this.buscandoProducto = false;
              this.refrescarVista();
            }
            return of(null);
          }),
          takeUntil(this.destruir$),
        ).subscribe((productos) => {
          if (busquedaId !== this.busquedaProductoId) return;
          if (!productos) return;
          this.buscandoProducto = false;
          this.sugerenciasProducto = productos;
          this.indiceProducto = -1;
          if (!productos.length && this.textoProducto.trim() === texto) {
            this.marcarBusquedaFallida(texto);
          } else if (this.textoProducto.trim() === texto) {
            this.busquedaFallida = null;
          }
          this.refrescarVista();
        });
      });
  }

  alEscribirProducto(): void {
    const texto = this.textoProducto.trim();
    if (!texto) {
      this.busquedaFallida = null;
      this.sugerenciasProducto = [];
      this.indiceProducto = -1;
      this.refrescarVista();
      return;
    }
    this.errorBusquedaProducto = '';
    this.busquedaFallida = null;
    this.buscarProducto$.next(this.textoProducto);
  }

  /**
   * Si el usuario enfoca el buscador con texto ya cargado, se activa la búsqueda
   * de inmediato para que la sugerencia aparezca sin depender de Enter o click.
   */
  alEnfocarProducto(): void {
    const texto = this.textoProducto.trim();
    if (!texto) return;
    this.busquedaFallida = null;
    this.buscarProducto$.next(texto);
  }

  /**
   * Enter del lector USB (escribe código + Enter) o del teclado.
   * Prioridad: sugerencia resaltada → código/SKU exacto → 1 sugerencia por nombre.
   * No salta a emitir: solo agrega al carrito.
   */
  alPresionarEnProducto(evento: KeyboardEvent): void {
    if (evento.key === 'F2') {
      // Alta rápida: solo si el rol puede crear productos; para caja la tecla no hace nada.
      if (this.puedeCrearRapido) {
        evento.preventDefault();
        this.abrirAltaRapida();
      }
      return;
    }
    if (evento.key === 'ArrowDown') {
      evento.preventDefault();
      this.indiceProducto = Math.min(this.indiceProducto + 1, this.sugerenciasProducto.length - 1);
      return;
    }
    if (evento.key === 'ArrowUp') {
      evento.preventDefault();
      this.indiceProducto = Math.max(this.indiceProducto - 1, 0);
      return;
    }
    if (evento.key === 'Escape') {
      this.sugerenciasProducto = [];
      this.busquedaFallida = null;
      return;
    }
    if (evento.key !== 'Enter') return;

    evento.preventDefault();

    if (this.indiceProducto >= 0 && this.sugerenciasProducto[this.indiceProducto]) {
      this.agregarProducto(this.sugerenciasProducto[this.indiceProducto]);
      return;
    }

    // Orden fijo: normalizar → multiplicador (`5*código`) → ¿parece código?
    const texto = normalizarCodigo(this.textoProducto);
    if (!texto) return;
    const { cantidad, codigo } = extraerMultiplicador(texto);

    // Lector USB / SKU: lookup exacto. Nombres ("acero") van por búsqueda, no por barcode.
    if (pareceCodigoExacto(codigo)) {
      this.encolarEscaneo({ codigo, cantidad });
      return;
    }

    this.resolverBusquedaPorNombre(texto);
  }

  /**
   * Captura el código, vacía el campo en el acto (el siguiente escaneo no se concatena) y lo
   * encola. Se procesa de a uno, en orden: local o servidor; un fallo no detiene los siguientes.
   */
  private encolarEscaneo(escaneo: EscaneoPendiente): void {
    this.busquedaProductoId++; // descarta una búsqueda por texto en vuelo: ya no hay texto que mostrar
    this.textoProducto = '';
    this.sugerenciasProducto = [];
    this.indiceProducto = -1;
    this.busquedaFallida = null;
    this.colaEscaneos.encolar(escaneo);
    this.refrescarVista();
  }

  /** Resuelve un código de la cola. Nunca falla: cada resultado avisa por separado. */
  private resolverEscaneo({ codigo, cantidad }: EscaneoPendiente): Observable<void> | void {
    const local = this.puntoVenta.porCodigoLocal(codigo);
    if (local) {
      this.agregarDeEscaneo(local, cantidad);
      this.refrescarVista();
      return;
    }

    this.buscandoProducto = true;
    this.refrescarVista();
    return this.puntoVenta.porCodigoBarras(codigo, this.idAlmacen).pipe(
      takeUntil(this.destruir$),
      tap((producto) => {
        this.agregarDeEscaneo(producto, cantidad);
        this.refrescarVista();
      }),
      catchError((error) => {
        // Solo un 404 prueba que el código no existe; con un corte de red no se ofrece crearlo.
        this.sonido.error();
        if (error?.status === 404) {
          this.alerta.toast({ type: 'warning', title: `No hay producto con el código ${codigo}` });
          // Con el campo ya libre para el siguiente escaneo, la tarjeta «Crear producto» sale del propio fallo.
          if (!this.textoProducto.trim()) this.marcarBusquedaFallida(codigo, true);
        } else if (error?.status === 409) {
          // Producto inactivo (PRODUCTO_INACTIVO) u otro conflicto: el código SÍ existe, así que se
          // muestra el mensaje del servidor y no se ofrece «Crear producto» ni «Reintentar».
          this.busquedaFallida = null;
          this.alerta.toast({
            type: 'warning',
            title: error?.error?.message || `El código ${codigo} tiene un conflicto`,
          });
        } else {
          this.errorBusquedaProducto = `${mensajeDeError(error, 'No se pudo verificar el código')} (código ${codigo})`;
          this.codigoParaReintentar = { codigo, cantidad };
          this.alerta.toast({ type: 'error', title: this.errorBusquedaProducto });
        }
        this.refrescarVista();
        this.enfocarBuscadorProducto();
        return EMPTY;
      }),
      map(() => undefined),
    );
  }

  /**
   * Agrega el producto leído por el lector y avisa: toast con el nombre (y «· ahora N» si la línea
   * ya estaba) y pitido (`aviso` si la línea queda por encima del stock, `ok` si no).
   */
  private agregarDeEscaneo(producto: ProductoVenta, cantidad: number): void {
    const antes = this.lineas.find((l) => l.id_producto === producto.id_producto)?.cantidad;
    this.agregarProducto(producto, false, cantidad);
    const linea = this.lineas.find((l) => l.id_producto === producto.id_producto);
    if (!linea || linea.cantidad === antes) {
      // agregarProducto() sale sin cambios si hay un cobro en curso: no se simula un éxito.
      this.sonido.aviso();
      this.alerta.toast({ type: 'warning', title: 'No se agregó el producto: hay un cobro en curso' });
      return;
    }
    if (this.sobreStock(linea)) {
      // Ya salió el aviso grande de stock: un «listo» verde al lado lo contradiría.
      this.sonido.aviso();
      return;
    }
    this.sonido.ok();
    const titulo = antes !== undefined ? `${producto.nombre} · ahora ${linea.cantidad}` : producto.nombre;
    this.alerta.toast({ type: 'success', title: titulo, timer: 1200 });
  }

  /** «Reintentar» del aviso de error de búsqueda: repite el último código que falló por red. */
  reintentarBusquedaProducto(): void {
    const codigo = this.codigoParaReintentar;
    if (codigo && !this.textoProducto.trim()) {
      this.codigoParaReintentar = null;
      this.errorBusquedaProducto = '';
      this.encolarEscaneo(codigo);
      return;
    }
    this.alEnfocarProducto();
  }

  private resolverBusquedaPorNombre(termino: string): void {
    const lista = this.puntoVenta.tieneCatalogo
      ? this.puntoVenta.filtrarLocal(termino)
      : this.sugerenciasProducto;

    if (lista.length === 1) {
      this.agregarProducto(lista[0]);
      return;
    }
    if (lista.length > 1) {
      this.sugerenciasProducto = lista;
      this.indiceProducto = 0;
      this.alerta.toast({ type: 'warning', title: 'Elija el producto de la lista' });
      return;
    }

    // Sin coincidencia local: confirmar siempre contra el servidor, incluso si
    // la caché ya cargó, porque puede estar desactualizada.
    const busquedaId = ++this.busquedaProductoId;
    this.buscandoProducto = true;
    this.errorBusquedaProducto = '';
    this.refrescarVista();
    this.puntoVenta.buscarProductos(termino, 12, this.idAlmacen).pipe(takeUntil(this.destruir$)).subscribe({
      next: (productos) => {
        if (busquedaId !== this.busquedaProductoId) return;
        this.buscandoProducto = false;
        this.sugerenciasProducto = productos;
        this.indiceProducto = -1;
        this.refrescarVista();
        if (productos.length === 1) {
          this.agregarProducto(productos[0]);
          return;
        }
        if (productos.length > 1) {
          this.indiceProducto = 0;
          this.alerta.toast({ type: 'warning', title: 'Elija el producto de la lista' });
          return;
        }
        this.alerta.toast({ type: 'warning', title: `No se encontró "${termino}"` });
        this.marcarBusquedaFallida(termino);
        this.enfocarBuscadorProducto();
      },
      error: (error) => {
        if (busquedaId !== this.busquedaProductoId) return;
        this.buscandoProducto = false;
        this.errorBusquedaProducto = mensajeDeError(error, 'No se pudo buscar el producto');
        this.refrescarVista();
        this.alerta.toast({ type: 'error', title: this.errorBusquedaProducto });
      },
    });
  }

  alPresionarEnReceptor(evento: KeyboardEvent): void {
    if (evento.key === 'ArrowDown') {
      evento.preventDefault();
      this.indiceReceptor = Math.min(this.indiceReceptor + 1, this.sugerenciasReceptor.length - 1);
      return;
    }
    if (evento.key === 'ArrowUp') {
      evento.preventDefault();
      this.indiceReceptor = Math.max(this.indiceReceptor - 1, 0);
      return;
    }
    if (evento.key !== 'Enter') return;

    evento.preventDefault();

    if (this.indiceReceptor >= 0 && this.sugerenciasReceptor[this.indiceReceptor]) {
      this.elegirSugerenciaReceptor(this.sugerenciasReceptor[this.indiceReceptor]);
    } else if (this.documentoCompleto) {
      this.buscarDocumento();
    }
  }

  /**
   * `limpiarBuscador = false` lo usa la cola del lector: la respuesta puede llegar cuando el campo ya
   * trae el principio del siguiente escaneo y no debe borrarlo. `cantidad` (multiplicador `5*código`)
   * se suma una sola vez; por defecto 1.
   */
  agregarProducto(producto: ProductoVenta, limpiarBuscador = true, cantidad = 1): void {
    if (this.emitiendo) return;
    if (limpiarBuscador) {
      this.busquedaFallida = null;
      this.textoProducto = '';
      this.sugerenciasProducto = [];
      this.indiceProducto = -1;
    }

    const existente = this.lineas.find((l) => l.id_producto === producto.id_producto);

    if (existente) {
      existente.cantidad += cantidad;
      this.avisarStock(existente);
    } else {
      this.lineas = [
        ...this.lineas,
        {
          id_producto: producto.id_producto,
          descripcion: producto.nombre,
          sku: producto.sku,
          unidad_medida: producto.unidad_medida,
          cantidad,
          precio_unitario: producto.precio_venta,
          descuento: Number(producto.descuento) || 0,
          stock_disponible: producto.stock_disponible,
          permite_fraccion: producto.permite_fraccion,
          decimales_cantidad: producto.decimales_cantidad,
        },
      ];
      this.avisarStock(this.lineas[this.lineas.length - 1]);
    }

    this.pedirRecalculo();
    this.enfocarBuscadorProducto();
  }

  private enfocarBuscadorProducto(): void {
    queueMicrotask(() => this.inputProducto?.nativeElement?.focus());
  }

  cambiarCantidad(linea: LineaVenta, valor: number | string, campo?: HTMLInputElement): void {
    if (this.emitiendo) return;
    const n = Number(valor);
    const admiteFraccion = linea.permite_fraccion === true;

    if (!Number.isFinite(n) || n <= 0) {
      // Vacío, 0 o negativo. Producto entero: como siempre, queda en 1.
      // Con fracción (desde T09): se deja como estaba, para poder escribir «0.» camino de «0.5».
      if (admiteFraccion) return;
      linea.cantidad = 1;
    } else if (!admiteFraccion) {
      if (!Number.isInteger(n)) {
        // T02: el stock no guarda fracciones. La línea no cambia, se avisa arriba y la casilla
        // vuelve a mostrar la cantidad real (Angular no la repinta si el modelo no cambió).
        if (campo) campo.value = String(linea.cantidad);
        this.alerta.toast({
          type: 'warning',
          destacado: true,
          clave: `pos-cantidad-${linea.id_producto}`,
          title: `«${linea.descripcion}» se vende por unidades enteras`,
          message: 'Escriba una cantidad sin decimales.',
          timer: 6000,
        });
        return;
      }
      linea.cantidad = n;
    } else {
      const decimales = Math.min(3, Math.max(0, Math.trunc(Number(linea.decimales_cantidad ?? 3))));
      const factor = 10 ** decimales;
      const redondeada = Math.round((n + Number.EPSILON) * factor) / factor;
      if (!(redondeada > 0)) return;
      linea.cantidad = redondeada;
    }
    this.avisarStock(linea);
    this.pedirRecalculo();
  }

  /** «Dejar en N»: baja la línea al stock que hay en este almacén. */
  ajustarAlStock(linea: LineaVenta): void {
    if (!(Number(linea.stock_disponible) > 0)) return;
    this.cambiarCantidad(linea, linea.stock_disponible);
    this.refrescarVista();
  }

  sumarCantidad(linea: LineaVenta, delta: number): void {
    this.cambiarCantidad(linea, linea.cantidad + delta);
  }

  cambiarPrecio(linea: LineaVenta, valor: number | string): void {
    if (this.emitiendo) return;
    const precio = Number(valor);
    linea.precio_unitario = Number.isFinite(precio) && precio >= 0 ? precio : 0;
    this.pedirRecalculo();
  }

  cambiarDescuento(linea: LineaVenta, valor: number | string | null): void {
    if (this.emitiendo) return;
    const descuento = Number(valor ?? 0);
    linea.descuento = Number.isFinite(descuento) && descuento >= 0 ? descuento : 0;
    this.pedirRecalculo();
  }

  quitarLinea(linea: LineaVenta): void {
    if (this.emitiendo) return;
    this.lineas = this.lineas.filter((l) => l !== linea);
    this.pedirRecalculo();
  }

  vaciarCarrito(): void {
    if (!this.lineas.length) return;

    this.alerta
      .confirmarPeligro({
        verbo: 'Vaciar',
        objeto: 'carrito',
        articulo: 'el',
        unico: true,
        mensaje: 'Se quitarán todos los productos.',
        conservar: 'Mantener el carrito',
      })
      .then((confirmado) => {
        if (!confirmado) return;
        this.lineas = [];
        this.pedirRecalculo();
        this.refrescarVista();
      });
  }

  // ── Stock antes de cobrar ────────────────────────────────────

  /** El stock del catálogo es una referencia fiable: hay catálogo cargado y no se está cambiando de almacén. */
  get stockConfiable(): boolean {
    return this.puntoVenta.tieneCatalogo && !this.cambiandoAlmacen;
  }

  /** La cantidad supera el stock conocido (con 3 decimales, como el servidor), sin mirar si el catálogo es confiable. */
  private superaStock(linea: LineaVenta): boolean {
    if (this.stockSinVerificar.has(linea.id_producto)) return false;
    return Math.round(Number(linea.cantidad) * 1000) > Math.round(Number(linea.stock_disponible ?? 0) * 1000);
  }

  /** La línea pide más de lo que hay en este almacén. Con el catálogo sin cargar no se bloquea nada: decide el servidor. */
  sobreStock(linea: LineaVenta): boolean {
    return this.stockConfiable && this.superaStock(linea);
  }

  get lineasSobreStock(): LineaVenta[] {
    return this.lineas.filter((l) => this.sobreStock(l));
  }

  get hayLineasSobreStock(): boolean {
    return this.lineas.some((l) => this.sobreStock(l));
  }

  /** El producto de la línea tal como está en el catálogo cargado (para «+ Stock»); null si no vino. */
  productoDeCatalogo(linea: LineaVenta): ProductoVenta | null {
    return this.puntoVenta.productoPorId(linea.id_producto) ?? null;
  }

  /** Cantidad con hasta 3 decimales y sin ceros de más. */
  cantidadLegible(valor: number | string | null | undefined): string {
    const n = Math.round((Number(valor) || 0) * 1000) / 1000;
    return String(n);
  }

  /** Cuánto sobra de la línea respecto del stock (para el texto de la fila de aviso). */
  excesoDeStock(linea: LineaVenta): string {
    return this.cantidadLegible(Number(linea.cantidad) - Number(linea.stock_disponible ?? 0));
  }

  /** Aviso destacado en el momento en que una línea pasa del stock. Devuelve si avisó. */
  private avisarStock(linea: LineaVenta): boolean {
    if (!this.sobreStock(linea)) return false;
    const stock = Number(linea.stock_disponible ?? 0);
    const sinExistencias = stock <= 0;
    this.alerta.toast({
      type: 'warning',
      destacado: true,
      clave: `pos-stock-${linea.id_producto}`,
      title: sinExistencias
        ? `«${linea.descripcion}» no tiene stock en este almacén`
        : `Solo hay ${this.cantidadLegible(stock)} de «${linea.descripcion}»`,
      message: sinExistencias
        ? 'Quítelo del ticket o ingrese stock antes de cobrar.'
        : `El ticket lleva ${this.cantidadLegible(linea.cantidad)}. Baje la cantidad o ingrese stock antes de cobrar.`,
      timer: 6000,
    });
    return true;
  }

  /** Cobrar con productos sin stock: explica el motivo y lleva a la primera línea afectada. */
  private avisarCobroBloqueadoPorStock(): void {
    const n = this.lineasSobreStock.length;
    this.alerta.toast({
      type: 'warning',
      destacado: true,
      clave: 'pos-stock-cobro',
      title: n === 1 ? 'No se puede cobrar: un producto supera el stock' : `No se puede cobrar: ${n} productos superan el stock`,
      message: 'Baje las cantidades marcadas en rojo o ingrese stock.',
      timer: 6000,
    });
    this.irALineaSobreStock();
  }

  /** Lleva la primera línea pasada de stock a la vista y enfoca su cantidad. */
  irALineaSobreStock(): void {
    const linea = this.lineasSobreStock[0];
    if (!linea) return;
    const li = this.host.nativeElement.querySelector<HTMLElement>(`[data-linea="${linea.id_producto}"]`);
    li?.scrollIntoView?.({ block: 'center' });
    li?.querySelector<HTMLInputElement>('.pv-contador__input')?.focus({ preventScroll: true });
  }

  /** Vuelve a pedir el catálogo del almacén y recalcula el stock de cada línea. */
  actualizarStockCarrito(): void {
    if (this.actualizandoStock || !this.idAlmacen) return;
    const habiaPasadas = this.hayLineasSobreStock;
    this.actualizandoStock = true;
    this.refrescarVista();
    this.puntoVenta
      .cargarCatalogo(true, this.idAlmacen)
      .pipe(
        takeUntil(this.destruir$),
        finalize(() => {
          this.actualizandoStock = false;
          this.refrescarVista();
        }),
      )
      .subscribe({
        next: () => {
          this.sincronizarStockCarritoDesdeCatalogo(false);
          if (habiaPasadas && !this.hayLineasSobreStock) {
            this.alerta.toast({ type: 'success', title: 'Stock actualizado: ya puede cobrar', timer: 3000 });
          }
          this.refrescarVista();
        },
        error: (error) => {
          this.alerta.toast({ type: 'error', title: mensajeDeError(error, 'No se pudo actualizar el stock') });
        },
      });
  }

  // ── Vista previa ─────────────────────────────────────────────

  private escucharRecalculo(): void {
    this.recalcular$
      .pipe(
        switchMap(() => timer(220).pipe(
          switchMap(() => {
            if (!this.lineas.length) return of(null);
            this.previewConTarjeta = this.hayPagoTarjeta;
            return this.puntoVenta.preview(this.armarSolicitud(false)).pipe(
              catchError((error) => {
                // Un cálculo fallido no deja a la vista cifras de antes: el cobro queda bloqueado con el motivo.
                this.errorPreview = mensajeDeError(error, 'No se pudo calcular el comprobante');
                this.preview = null;
                this.refrescarVista();
                return of(null);
              }),
            );
          }),
        )),
        takeUntil(this.destruir$),
      )
      .subscribe((preview) => {
        this.calculandoPreview = false;
        if (preview) {
          this.preview = preview;
          this.errorPreview = '';
        }
        this.refrescarVista();
      });
  }

  /**
   * Cada cambio pide un cálculo nuevo al servidor (con una pausa corta para no saturarlo).
   * La vista previa anterior se queda a la vista, atenuada, hasta que llega la nueva, y los
   * totales se muestran al instante con la estimación local: nada parpadea ni desaparece.
   * El cobro sigue bloqueado mientras se recalcula.
   */
  private pedirRecalculo(): void {
    this.errorPreview = '';
    this.calculandoPreview = this.lineas.length > 0;
    if (!this.lineas.length) this.preview = null;
    this.recalcular$.next();
    this.refrescarVista();
  }

  /** Expuesto al template para cuando se completa el nombre a mano. */
  pedirRecalculoPublico(): void {
    this.pedirRecalculo();
  }

  cambiarTipo(idTipo: number): void {
    this.idTipo = Number(idTipo);
    this.aplicarSeriePorTipo();
    this.pedirRecalculo();
  }

  /** Total de los productos con sus descuentos (sin recargo), calculado aquí al instante. */
  get totalLocal(): number {
    return this.redondear(this.lineas.reduce((suma, linea) => suma + this.subtotalLinea(linea), 0));
  }

  private redondear(valor: number): number {
    return Math.round((valor + Number.EPSILON) * 100) / 100;
  }

  private brutoLinea(linea: LineaVenta): number {
    return Math.max(0, Number(linea.cantidad || 0) * Number(linea.precio_unitario || 0));
  }

  /** Descuento por unidad que de verdad se aplica: admite decimales (S/ 0.20) y nunca pasa del precio. */
  descuentoUnitarioEfectivo(linea: LineaVenta): number {
    const unitario = Math.max(0, this.redondear(Number(linea.descuento ?? 0) || 0));
    return Math.min(unitario, Math.max(0, this.redondear(Number(linea.precio_unitario) || 0)));
  }

  /** Descuento de toda la línea: el de cada unidad × la cantidad (2 cementos con S/ 0.20 c/u = S/ 0.40). */
  descuentoTotalLinea(linea: LineaVenta): number {
    return this.redondear(Number(linea.cantidad || 0) * this.descuentoUnitarioEfectivo(linea));
  }

  /** El cajero escribió un descuento mayor que el precio: el sistema lo topa en el precio. */
  descuentoExcede(linea: LineaVenta): boolean {
    return this.redondear(Number(linea.descuento ?? 0) || 0) > this.redondear(Number(linea.precio_unitario) || 0);
  }

  subtotalLinea(linea: LineaVenta): number {
    return this.redondear(this.brutoLinea(linea) - this.descuentoTotalLinea(linea));
  }

  private brutoCarrito(): number {
    return this.lineas.reduce((suma, linea) => suma + this.brutoLinea(linea), 0);
  }


  /**
   * Total a cobrar. Con el cálculo del servidor al día es el suyo (lo mismo que se registra y
   * se emite); mientras se recalcula, la estimación local con descuentos y recargo de tarjeta,
   * para que el cajero vea el cambio en el momento.
   */
  get total(): number {
    if (this.preview && !this.calculandoPreview) return this.preview.totales.total;
    return this.redondear(this.totalLocal + this.recargoEstimado);
  }

  /** Hay un medio de pago de tarjeta elegido. */
  get hayPagoTarjeta(): boolean {
    return this.lineasPago.some((l) => !!l.id_metodo && this.esTarjeta(l.id_metodo));
  }

  /** Misma regla que el servidor: el recargo es solo sobre lo que queda para la tarjeta tras los otros medios. */
  get recargoEstimado(): number {
    const pct = this.recargoTarjetaPct;
    if (!(pct > 0) || !this.lineas.length || !this.hayPagoTarjeta) return 0;
    const otros = this.lineasPago.reduce(
      (suma, l) => (this.esTarjeta(l.id_metodo) ? suma : suma + Math.max(0, Number(l.monto) || 0)),
      0,
    );
    const base = Math.max(0, this.redondear(this.totalLocal - otros));
    return this.redondear((base * pct) / 100);
  }

  /** Recargo por tarjeta a mostrar: el del servidor si está al día; si no, la estimación. */
  get recargoMostrado(): number {
    if (this.preview && !this.calculandoPreview) return this.preview.recargo_tarjeta?.monto ?? 0;
    return this.recargoEstimado;
  }

  get recargoPctMostrado(): number {
    return this.preview?.recargo_tarjeta?.porcentaje ?? this.recargoTarjetaPct;
  }

  /** Descuento total del carrito, siempre al día (se calcula aquí). */
  get descuentoCarrito(): number {
    return this.redondear(this.lineas.reduce((suma, linea) => suma + this.descuentoTotalLinea(linea), 0));
  }

  /** Lo que hay que pasar por la maquinita en una línea de tarjeta (con el recargo incluido). */
  montoACobrarTarjeta(indice: number): number {
    const propio = Number(this.lineasPago[indice]?.monto) || 0;
    if (propio > 0) return propio;
    const otros = this.lineasPago.reduce((suma, l, i) => (i === indice ? suma : suma + (Number(l.monto) || 0)), 0);
    return Math.max(0, this.redondear(this.total - otros));
  }

  /** Cambió un medio de pago o su monto: puede cambiar el recargo de tarjeta, así que se recalcula. */
  alCambiarPago(): void {
    if (this.emitiendo || !this.lineas.length || !(this.recargoTarjetaPct > 0)) return;
    if (!this.hayPagoTarjeta && !this.previewConTarjeta) return;
    this.pedirRecalculo();
  }

  get vuelto(): number {
    const efectivo = this.lineasPago.find((l) => this.esEfectivo(l.id_metodo));
    const recibido = efectivo?.monto_recibido;
    const monto = Number(efectivo?.monto ?? 0);
    if (recibido === null || recibido === undefined) return 0;
    return Math.max(0, Math.round((Number(recibido) - monto + Number.EPSILON) * 100) / 100);
  }

  get sumaPagos(): number {
    return Math.round(
      (this.lineasPago.reduce((s, l) => s + (Number(l.monto) || 0), 0) + Number.EPSILON) * 100,
    ) / 100;
  }

  get restantePago(): number {
    return Math.max(0, Math.round((this.total - this.sumaPagos + Number.EPSILON) * 100) / 100);
  }

  /** Barra «Total a pagar» del teléfono: lleva al bloque de cobro y deja el primer monto vacío listo para escribir. */
  irACobro(): void {
    this.cobro?.nativeElement.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    const monto = document.getElementById('pv-monto-0') as HTMLInputElement | null;
    if (monto && !monto.value) monto.focus({ preventScroll: true });
  }

  get pagoCubierto(): boolean {
    return Math.abs(this.sumaPagos - this.total) <= 0.05;
  }

  /**
   * Un solo medio de pago con el monto vacío significa «todo en este medio»: al cobrar se completa
   * con el total (con el recargo de tarjeta, si lo hay). Es el flujo rápido de la mayoría de ventas.
   */
  get pagoUnicoSinMonto(): boolean {
    return this.lineasPago.length === 1
      && !!this.lineasPago[0].id_metodo
      && !(Number(this.lineasPago[0].monto) > 0);
  }

  /** Correo registrado del cliente elegido (al que llegaría el comprobante). */
  get correoRegistrado(): string {
    return this.receptor?.email?.trim() ?? '';
  }

  /** El comprobante se manda por correo: marcado, con comprobante electrónico y sin correo registrado que baste. */
  get pideCorreoManual(): boolean {
    return this.enviarPorCorreo && this.emitirComprobante && !this.correoRegistrado;
  }

  /** El correo escrito, si lo hay, tiene un formato razonable (vacío es válido: el envío queda omitido). */
  get correoClienteValido(): boolean {
    const texto = this.correoCliente.trim();
    return !texto || (texto.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(texto));
  }

  get puedeEmitir(): boolean {
    // Con escaneos en cola el carrito aún puede cambiar: el cobro espera a que terminen.
    if (this.escaneandoCodigo) return false;
    if (this.pideCorreoManual && !this.correoClienteValido) return false;
    if (!this.lineas.length || this.emitiendo || this.calculandoPreview || this.errorPreview || !this.preview) return false;
    if (this.hayLineasSobreStock) return false;
    if (this.errorReceptorCotizacion) return false;
    if (this.idTipo === TIPO_FACTURA && this.receptor?.tipo_documento !== 6) return false;
    if (
      this.receptor
      && this.receptor.numero_documento !== '00000000'
      && !this.receptor.denominacion?.trim()
    ) {
      return false;
    }
    if (!this.metodosPago.length || !(this.pagoCubierto || this.pagoUnicoSinMonto)) return false;
    if (this.lineasPago.some((linea) => Number(linea.monto) > 0 && !linea.id_metodo)) return false;
    return true;
  }

  get avisoFactura(): string {
    if (this.idTipo !== TIPO_FACTURA) return '';
    if (!this.receptor) return 'Para emitir una factura debe indicar el RUC del cliente.';
    if (this.receptor.tipo_documento !== 6) {
      return 'Este cliente tiene DNI. Con DNI corresponde una boleta, no una factura.';
    }
    return '';
  }

  // ── Emisión ──────────────────────────────────────────────────

  private armarSolicitud(paraRegistrar: boolean): SolicitudVenta {
    const solicitud: SolicitudVenta = {
      id_tipo: this.idTipo,
      serie: this.serie.trim() || undefined,
      emitir_comprobante: this.emitirComprobante,
      enviar_cliente: this.enviarPorCorreo && this.emitirComprobante,
      observaciones: this.observaciones.trim() || undefined,
      items: this.lineas.map((l) => ({
        id_producto: l.id_producto,
        cantidad: l.cantidad,
        precio_unitario: Number(l.precio_unitario) || 0,
        descuento: this.descuentoUnitarioEfectivo(l),
      })),
    };

    if (this.pideCorreoManual && this.correoCliente.trim() && this.correoClienteValido) {
      solicitud.correo_cliente = this.correoCliente.trim();
    }

    if (this.idAlmacen) solicitud.id_almacen = this.idAlmacen;
    if (paraRegistrar && this.idCotizacionCargada) {
      solicitud.id_proforma = this.idCotizacionCargada;
    }

    if (this.receptor?.numero_documento && this.receptor.numero_documento !== '00000000') {
      solicitud.documento = this.receptor.numero_documento;
    }

    if (this.receptor?.id_empresa) solicitud.id_empresa = this.receptor.id_empresa;
    else if (this.receptor?.id_cliente) solicitud.id_cliente = this.receptor.id_cliente;

    if (this.receptor?.denominacion?.trim()) {
      solicitud.cliente_denominacion = this.receptor.denominacion.trim();
    }
    if (this.receptor?.direccion?.trim()) {
      solicitud.cliente_direccion = this.receptor.direccion.trim();
    }

    if (paraRegistrar) {
      solicitud.clave_idempotencia = this.claveIdempotencia;
      const pagos = this.lineasPago
        .filter((l) => l.id_metodo && Number(l.monto) > 0)
        .map((l) => ({
          id_metodo: Number(l.id_metodo),
          monto: Number(l.monto),
          referencia: l.referencia?.trim() || l.voucher_pos?.trim() || undefined,
          monto_recibido: this.esEfectivo(l.id_metodo) && l.monto_recibido != null
            ? Number(l.monto_recibido)
            : undefined,
          vuelto: this.esEfectivo(l.id_metodo) ? this.vueltoDe(l) : undefined,
          id_cuenta_bancaria: this.esTransferencia(l.id_metodo) && l.id_cuenta_bancaria
            ? Number(l.id_cuenta_bancaria)
            : undefined,
          voucher_pos: this.esTarjeta(l.id_metodo) ? (l.voucher_pos || l.referencia || undefined) : undefined,
          validacion: l.validacion || undefined,
          referencia_externa: l.referencia_externa || undefined,
        }));
      if (pagos.length) solicitud.pagos = pagos;
    } else {
      // Para el recargo de tarjeta el servidor necesita saber qué medios se eligieron y cuánto cubren los demás.
      const medios = this.lineasPago
        .filter((l) => !!l.id_metodo)
        .map((l) => ({ id_metodo: Number(l.id_metodo), monto: Math.max(0, Number(l.monto) || 0) }));
      if (medios.length) solicitud.pagos = medios;
    }

    return solicitud;
  }

  tipoMetodo(idMetodo: number | null): string {
    return (this.metodosPago.find((x) => x.id_metodo === idMetodo)?.tipo || '').toLowerCase();
  }

  nombreMetodo(idMetodo: number | null): string {
    return (this.metodosPago.find((x) => x.id_metodo === idMetodo)?.nombre || '').toLowerCase();
  }

  esEfectivo(idMetodo: number | null): boolean {
    return this.tipoMetodo(idMetodo) === 'efectivo' || this.nombreMetodo(idMetodo) === 'efectivo';
  }

  esCredito(idMetodo: number | null): boolean {
    const n = this.nombreMetodo(idMetodo);
    return this.tipoMetodo(idMetodo) === 'credito' || n === 'crédito' || n === 'credito';
  }

  esTransferencia(idMetodo: number | null): boolean {
    return this.tipoMetodo(idMetodo) === 'transferencia' || this.nombreMetodo(idMetodo).includes('transfer');
  }

  esYape(idMetodo: number | null): boolean {
    return this.nombreMetodo(idMetodo).includes('yape');
  }

  esPlin(idMetodo: number | null): boolean {
    return this.nombreMetodo(idMetodo).includes('plin');
  }

  esTarjeta(idMetodo: number | null): boolean {
    return this.tipoMetodo(idMetodo) === 'tarjeta' || this.nombreMetodo(idMetodo).includes('tarjeta');
  }

  vueltoDe(linea: { monto: number | null; monto_recibido: number | null }): number {
    if (linea.monto_recibido == null) return 0;
    return Math.max(0, Math.round((Number(linea.monto_recibido) - Number(linea.monto || 0) + Number.EPSILON) * 100) / 100);
  }

  agregarLineaPago(): void {
    this.lineasPago = [
      ...this.lineasPago,
      {
        ...this.lineaPagoVacia(),
        id_metodo: this.metodosPago[0]?.id_metodo ?? null,
        monto: this.restantePago || null,
      },
    ];
  }

  quitarLineaPago(indice: number): void {
    if (this.lineasPago.length <= 1) return;
    this.lineasPago = this.lineasPago.filter((_, i) => i !== indice);
  }

  completarConRestante(indice: number): void {
    const otros = this.lineasPago.reduce(
      (s, l, i) => (i === indice ? s : s + (Number(l.monto) || 0)),
      0,
    );
    const resto = Math.max(0, Math.round((this.total - otros + Number.EPSILON) * 100) / 100);
    this.lineasPago[indice].monto = resto;
    this.alCambiarPago();
  }

  iniciarYape(indice: number): void {
    const linea = this.lineasPago[indice];
    const monto = Number(linea.monto) || this.restantePago || this.total;
    if (!(monto > 0)) {
      this.alerta.toast({ type: 'warning', title: 'Indique el monto Yape primero' });
      return;
    }
    linea.monto = monto;
    this.yapeCargando = true;
    this.refrescarVista();
    this.puntoVenta.iniciarYape({
      monto,
      email: this.receptor?.email || undefined,
    }).pipe(takeUntil(this.destruir$)).subscribe({
      next: (resp) => {
        this.yapeCargando = false;
        if (resp?.modo === 'manual' || !resp?.order_id) {
          this.alerta.toast({
            type: 'info',
            title: resp?.mensaje || 'Use N° de operación manual',
            timer: 4500,
          });
          linea.validacion = 'manual';
          this.refrescarVista();
          return;
        }
        linea.yape_orden_id = resp.order_id;
        linea.referencia_externa = resp.order_id;
        linea.yape_estado = 'pendiente';
        linea.validacion = '';
        this.alerta.toast({ type: 'success', title: 'Orden Yape creada. Pida el pago y verifique.' });
        this.refrescarVista();
      },
      error: (e) => {
        this.yapeCargando = false;
        this.refrescarVista();
        this.alerta.toast({ type: 'error', title: mensajeDeError(e, 'No se pudo iniciar Yape') });
      },
    });
  }

  verificarYape(indice: number): void {
    const linea = this.lineasPago[indice];
    if (!linea.yape_orden_id) return;
    this.yapeCargando = true;
    this.refrescarVista();
    this.puntoVenta.verificarYape(linea.yape_orden_id).pipe(takeUntil(this.destruir$)).subscribe({
      next: (resp) => {
        this.yapeCargando = false;
        if (resp?.pagado) {
          linea.validacion = 'culqi';
          linea.referencia_externa = resp.order_id || linea.yape_orden_id;
          linea.referencia = linea.referencia || linea.referencia_externa;
          linea.yape_estado = 'pagado';
          this.alerta.toast({ type: 'success', title: 'Yape confirmado' });
        } else {
          linea.yape_estado = 'pendiente';
          this.alerta.toast({ type: 'warning', title: resp?.mensaje || 'Aún pendiente' });
        }
        this.refrescarVista();
      },
      error: (e) => {
        this.yapeCargando = false;
        this.refrescarVista();
        this.alerta.toast({ type: 'error', title: mensajeDeError(e) });
      },
    });
  }

  cargarLineaCredito(): void {
    this.lineaCredito = null;
    this.errorLineaCredito = '';
    this.cargandoLineaCredito = false;
    this.refrescarVista();
    const idCliente = this.receptor?.id_cliente;
    const idEmpresa = this.receptor?.id_empresa;
    if (!idCliente && !idEmpresa) return;

    this.cargandoLineaCredito = true;
    this.puntoVenta.lineaCredito({ id_cliente: idCliente, id_empresa: idEmpresa })
      .pipe(
        takeUntil(this.destruir$),
        finalize(() => {
          this.cargandoLineaCredito = false;
          this.refrescarVista();
        }),
      )
      .subscribe({
        next: (linea) => {
          this.lineaCredito = linea;
          this.refrescarVista();
        },
        error: (error) => {
          this.errorLineaCredito = mensajeDeError(error, 'No se pudo consultar la línea de crédito');
          this.refrescarVista();
        },
      });
  }

  reintentarLineaCredito(): void {
    if (this.cargandoLineaCredito) return;
    this.cargarLineaCredito();
  }

  cobrar(): void {
    if (this.hayLineasSobreStock && !this.emitiendo) {
      this.avisarCobroBloqueadoPorStock();
      return;
    }
    if (this.errorReceptorCotizacion) {
      void this.alerta.error({
        title: 'No se pudo verificar el cliente',
        message: `${this.errorReceptorCotizacion}. Busque y seleccione manualmente al cliente antes de cobrar.`,
      });
      return;
    }
    if (this.errorPreview) {
      void this.alerta.error({
        title: 'Comprobante inválido',
        message: this.errorPreview,
      });
      return;
    }
    if (!this.puedeEmitir) return;

    // Una sola línea sin monto → asume el total (flujo rápido). Solo vale para este intento: si se
    // cancela o el cobro falla se deshace, para no dejar un monto fijo con un total que puede
    // cambiar al elegir otro medio de pago (p. ej. por el recargo de la tarjeta).
    if (this.pagoUnicoSinMonto) {
      this.lineasPago[0].monto = this.total;
      this.montoUnicoAutocompletado = true;
    }

    if (!this.pagoCubierto) {
      this.deshacerMontoAutocompletado();
      this.alerta.toast({ type: 'warning', title: 'Los pagos deben cubrir el total' });
      return;
    }

    const bloqueoCredito = this.validarCreditoAntesDeCobrar();
    if (bloqueoCredito) {
      this.deshacerMontoAutocompletado();
      void this.alerta.error({
        title: 'No se puede cobrar a crédito',
        message: bloqueoCredito,
      });
      return;
    }

    const resumen = `
      <div style="text-align:left;font-size:14px">
        <div><strong>${escapeHtmlAlerta(this.preview?.tipo_nombre ?? 'Comprobante')}</strong> ${escapeHtmlAlerta(this.preview?.numero_formateado ?? '')}</div>
        <div>Cliente: ${escapeHtmlAlerta(this.receptor?.denominacion ?? 'CLIENTES VARIOS')}</div>
        ${this.recargoMostrado > 0
          ? `<div>Incluye recargo por tarjeta (${this.recargoPctMostrado}%): S/ ${this.recargoMostrado.toFixed(2)}</div>`
          : ''}
        <div>IGV (${this.preview?.porcentaje_igv ?? 18}%): S/ ${(this.preview?.totales.igv ?? 0).toFixed(2)}</div>
        <div style="margin-top:6px;font-size:18px"><strong>Total: S/ ${this.total.toFixed(2)}</strong></div>
      </div>`;

    this.alerta
      .confirm({ title: '¿Confirmar la venta?', message: resumen, confirmText: 'Cobrar venta', cancelText: 'Volver', allowHtml: true })
      .then((resultado) => {
        if (resultado.isConfirmed) this.registrar();
        else this.deshacerMontoAutocompletado();
      });
  }

  /** Deshace el «todo en este medio» que `cobrar()` puso al confirmar, si el cobro no llegó a hacerse. */
  private deshacerMontoAutocompletado(): void {
    if (!this.montoUnicoAutocompletado) return;
    this.montoUnicoAutocompletado = false;
    if (this.lineasPago.length === 1) this.lineasPago[0].monto = null;
    this.refrescarVista();
  }

  /** Misma reglas que el backend, para avisar antes del POST /venta. */
  private validarCreditoAntesDeCobrar(): string | null {
    const montoCredito = this.lineasPago.reduce((suma, pago) => {
      if (!this.esCredito(pago.id_metodo)) return suma;
      return suma + (Number(pago.monto) || 0);
    }, 0);
    if (montoCredito <= 0) return null;
    if (this.cargandoLineaCredito) return 'Espere a que termine la verificación de crédito antes de cobrar.';
    if (this.errorLineaCredito) return `No se pudo verificar el crédito: ${this.errorLineaCredito}. Reintente la consulta.`;

    if (!this.receptor?.id_cliente && !this.receptor?.id_empresa) {
      return 'El crédito solo aplica a clientes o empresas registradas. Busque DNI/RUC antes de cobrar.';
    }
    if (!this.lineaCredito?.credito_activo) {
      return 'Este cliente/empresa no tiene crédito activo. Actívelo en Cuentas por cobrar (límite y días).';
    }
    const disponible = Number(this.lineaCredito.disponible) || 0;
    if (montoCredito > disponible + 0.05) {
      return `Crédito insuficiente. Disponible S/ ${disponible.toFixed(2)} (límite ${Number(this.lineaCredito.limite_credito).toFixed(2)}, deuda ${Number(this.lineaCredito.saldo_pendiente).toFixed(2)}).`;
    }
    return null;
  }

  private registrar(): void {
    this.emitiendo = true;
    // Si la pantalla se cierra o se cae la red a mitad del cobro, el borrador lo recuerda y conserva la clave.
    this.cobroEnCurso = true;
    this.guardarBorradorAhora();
    this.refrescarVista();
    const lineasRegistradas = this.lineas.map((linea) => ({
      id_producto: linea.id_producto,
      cantidad: linea.cantidad,
    }));
    const solicitud = this.armarSolicitud(true);
    // El vuelto sale de lo que escribió el cajero: se guarda antes de enviar, porque al éxito la pantalla se limpia.
    const vueltoCobro = this.vuelto;

    this.puntoVenta
      .registrar(solicitud)
      .pipe(takeUntil(this.destruir$))
      .subscribe({
        next: (venta) => {
          this.emitiendo = false;
          this.cobroEnCurso = false;
          this.ultimaVenta = venta;
          this.ultimaVentaVuelto = vueltoCobro > 0 ? vueltoCobro : null;

          if (venta.comprobante_error) {
            // La venta quedó registrada aunque la emisión SUNAT directa falle.
            this.alerta.warning({
              title: 'Venta registrada, comprobante pendiente',
              allowHtml: true,
              message: `${escapeHtmlAlerta(venta.comprobante_error)}<br><br>Revise el estado del comprobante en la pantalla de Documentos.`,
            });
          } else {
            this.avisarVentaCobrada(venta);
            // El envío sigue en segundo plano: se vigila hasta que SUNAT conteste y se avisa (aceptada o rechazada).
            const comprobante = venta.comprobante;
            if (comprobante?.envio_diferido && !comprobante.por_resumen && comprobante.id_comprobante) {
              this.seguimiento.seguir(comprobante.id_comprobante, comprobante.numero_formateado ?? `#${comprobante.id_comprobante}`);
            }
          }

          this.puntoVenta.descontarStockLocal(
            lineasRegistradas,
          );
          // Sin forzar: el stock de lo vendido ya se descontó arriba. Así no se bajan hasta 5 000 productos
          // después de cada venta; el catálogo se renueva solo cuando vence su caché (3 min) o cambia el almacén.
          this.puntoVenta
            .cargarCatalogo(false, this.idAlmacen)
            .pipe(
              takeUntil(this.destruir$),
              catchError(() => EMPTY),
              finalize(() => this.refrescarVista()),
            )
            .subscribe();
          this.limpiarParaSiguienteVenta();
          this.guardarBorradorAhora(); // carrito vacío: borra el borrador sin esperar
          this.refrescarVista();
        },
        error: (error) => {
          this.emitiendo = false;
          this.deshacerMontoAutocompletado();
          // Con respuesta del servidor (4xx) se sabe que no se registró; con un corte de red o un 5xx no, y la
          // clave se conserva: repetir el mismo ticket no lo duplica (el servidor devuelve la venta ya registrada).
          const estado = Number(error?.status);
          if (estado >= 400 && estado < 500) this.cobroEnCurso = false;
          this.refrescarVista();
          const op = errorOperativo(error, 'No se pudo registrar la venta');
          this.alerta.error({
            title: op.title,
            message: op.message,
            allowHtml: op.allowHtml,
          });
          // Otro cajero vendió antes: se renueva el stock para que la línea afectada quede marcada.
          if (op.codigo === 'STOCK_INSUFICIENTE') this.actualizarStockCarrito();
          // La clave ya quedó ligada a otro carrito: el siguiente intento necesita una nueva (nunca tras un fallo de red).
          if (op.codigo === 'VENTA_CLAVE_REUTILIZADA') this.claveIdempotencia = this.puntoVenta.nuevaClaveIdempotencia();
          this.guardarBorradorAhora();
        },
      });
  }

  /** Aviso grande de «venta cobrada» (arriba, 7 s): total, comprobante, vuelto, estado en SUNAT y botón de ticket. */
  private avisarVentaCobrada(venta: VentaRegistrada): void {
    const comprobante = venta.comprobante;
    const partes: string[] = [comprobante?.numero_formateado || `Venta #${venta.id_venta}`];
    if (this.ultimaVentaVuelto) partes.push(`Vuelto S/ ${this.ultimaVentaVuelto.toFixed(2)}`);
    if (comprobante?.por_resumen) partes.push('va a SUNAT en el resumen diario');
    else if (comprobante?.envio_diferido) partes.push('SUNAT la confirma en segundos');
    else if (comprobante) partes.push('comprobante emitido');

    this.avisos.mostrar({
      tipo: 'exito',
      destacado: true,
      clave: 'pos-venta-cobrada',
      duracion: 7000,
      titulo: `Venta cobrada · S/ ${Number(venta.total ?? 0).toFixed(2)}`,
      mensaje: partes.join(' · '),
      accion: comprobante?.id_comprobante
        ? { etiqueta: 'Imprimir ticket', icono: 'bi-printer', alHacer: () => this.imprimirTicketDe(venta) }
        : undefined,
    });
    this.sonido.ok();
  }

  /**
   * Deja la pantalla lista para la siguiente venta sin que el cajero tenga que
   * borrar nada a mano. El comprobante recién emitido se mantiene a la vista.
   */
  private limpiarParaSiguienteVenta(): void {
    this.lineas = [];
    this.preview = null;
    this.errorPreview = '';
    this.receptor = null;
    this.textoReceptor = '';
    this.textoProducto = '';
    this.observaciones = '';
    this.correoCliente = '';
    this.idCotizacionCargada = null;
    this.codigoCotizacionCargada = '';
    this.idAlmacenCotizacion = null;
    this.montoRecibido = null;
    this.lineasPago = [{
      ...this.lineaPagoVacia(),
      id_metodo: this.metodosPago[0]?.id_metodo ?? null,
    }];
    this.montoUnicoAutocompletado = false;
    this.lineaCredito = null;
    this.idTipo = TIPO_BOLETA;
    this.aplicarSeriePorTipo();
    this.claveIdempotencia = this.puntoVenta.nuevaClaveIdempotencia();
    this.cobroEnCurso = false;

    this.refrescarVista();
    setTimeout(() => document.getElementById('adm-buscar-producto')?.focus(), 60);
  }

  cerrarUltimaVenta(): void {
    this.ultimaVenta = null;
    this.ultimaVentaVuelto = null;
    this.refrescarVista();
  }

  /** Mientras se pide y se manda a imprimir el ticket. */
  imprimiendoTicket = false;

  /** Imprime el ticket de 80 mm de la venta recién cobrada. Si el navegador no deja imprimir, lo descarga. */
  imprimirTicket(): void {
    this.imprimirTicketDe(this.ultimaVenta);
  }

  /** El aviso de «venta cobrada» imprime SU venta aunque ya se haya cobrado otra después. */
  private imprimirTicketDe(venta: VentaRegistrada | null): void {
    const comprobante = venta?.comprobante;
    const id = comprobante?.id_comprobante;
    if (!id || this.imprimiendoTicket) return;

    this.imprimiendoTicket = true;
    this.refrescarVista();
    this.comprobantes
      .descargarPdf(id, 'ticket')
      .pipe(
        // La bandera no se baja al llegar el PDF sino cuando el navegador abre la impresión o se rinde
        // (hasta 8 s): el botón sigue en «Preparando…» y un segundo clic no pide otro ticket.
        switchMap((blob) => from(this.imprimirDocumento(blob)).pipe(map((impreso) => ({ blob, impreso })))),
        takeUntil(this.destruir$),
        finalize(() => {
          this.imprimiendoTicket = false;
          this.refrescarVista();
        }),
      )
      .subscribe({
        next: ({ blob, impreso }) => {
          if (impreso) return;
          descargarArchivo(blob, nombreDescarga(comprobante?.numero_formateado ?? '', 'pdf_ticket'));
          this.alerta.toast({ type: 'warning', title: 'No se pudo abrir la impresión: el ticket se descargó.' });
        },
        error: async (e) =>
          this.alerta.error(errorOperativo(await normalizarErrorBlob(e), 'No se pudo generar el ticket')),
      });
  }

  abrirComprobante(): void {
    const enlace = this.ultimaVenta?.comprobante?.enlace_pdf ?? this.ultimaVenta?.comprobante?.enlace;
    if (enlace) window.open(enlace, '_blank', 'noopener');
  }

  private cargarMetodosPago(): void {
    this.errorMetodosPago = '';
    this.puntoVenta
      .metodosPago()
      .pipe(
        takeUntil(this.destruir$),
        catchError((error) => {
          this.errorMetodosPago = mensajeDeError(error, 'No se pudieron cargar los métodos de pago');
          this.refrescarVista();
          return of([]);
        }),
      )
      .subscribe((metodos) => {
        this.metodosPago = metodos as any;
        if (metodos.length && !this.lineasPago[0]?.id_metodo) {
          this.lineasPago[0].id_metodo = metodos[0].id_metodo;
        }
        this.refrescarVista();
      });

    this.cargarCuentasBancarias();
    this.cargarPasarelaCaja();
  }

  private cargarCuentasBancarias(): void {
    this.errorCuentasBancarias = '';
    this.puntoVenta.cuentasBancarias(false)
      .pipe(
        takeUntil(this.destruir$),
        catchError((error) => {
          this.errorCuentasBancarias = mensajeDeError(error, 'No se pudieron cargar las cuentas bancarias');
          this.refrescarVista();
          return of([]);
        }),
      )
      .subscribe((cuentas) => {
        this.cuentasBancarias = cuentas || [];
        this.refrescarVista();
      });
  }

  private cargarPasarelaCaja(): void {
    this.errorPasarelaCaja = '';
    this.puntoVenta.pasarelaCaja()
      .pipe(
        takeUntil(this.destruir$),
        catchError((error) => {
          this.errorPasarelaCaja = mensajeDeError(error, 'No se pudo consultar la pasarela de pago');
          this.refrescarVista();
          return of(null);
        }),
      )
      .subscribe((info) => {
        this.pasarelaInfo = info;
        this.refrescarVista();
      });
  }

  reintentarMetodosPago(): void {
    if (this.emitiendo) return;
    this.cargarMetodosPago();
  }

  reintentarCuentasBancarias(): void {
    if (this.emitiendo) return;
    this.cargarCuentasBancarias();
  }

  reintentarPasarelaCaja(): void {
    if (this.emitiendo) return;
    this.cargarPasarelaCaja();
  }

  // ── Alta rápida de producto ──────────────────────────────────

  /** Admin/vendedor con un almacén activo. Para caja no existe ningún disparador ni botón. */
  get puedeCrearRapido(): boolean {
    return this.editaCatalogo && this.idAlmacen != null;
  }

  /**
   * La tarjeta «Sin resultados» solo sale tras un intento fallido explícito (Enter o
   * lector, los mismos puntos del toast «No se encontró…»). En vivo parpadearía en
   * cada tecla mientras se escribe «perno 1/2».
   */
  get mostrarBotonAltaProductoEnBusqueda(): boolean {
    const texto = this.textoProducto.trim();
    return !!texto
      && this.puedeCrearRapido
      && !this.panelAltaRapida
      && !this.emitiendo
      && !this.buscandoProducto
      && !this.cambiandoAlmacen
      && !this.cargandoContextoPos
      && !this.sugerenciasProducto.length;
  }

  get mostrarTarjetaSinResultados(): boolean {
    const texto = this.textoProducto.trim();
    const fallida = this.busquedaFallida;
    const tieneBusquedaActiva = !!texto && !this.sugerenciasProducto.length;
    // Código del lector que no existe: el campo quedó vacío para el siguiente escaneo.
    const fallidoPorLector = !!fallida?.desdeLector && !texto && !this.escaneandoCodigo;
    return !!fallida
      && this.puedeCrearRapido
      && !this.panelAltaRapida
      && !this.emitiendo
      && !this.buscandoProducto
      && !this.cambiandoAlmacen
      && !this.cargandoContextoPos
      && (fallidoPorLector || (tieneBusquedaActiva && texto === fallida.texto));
  }

  sinStock(producto: ProductoVenta): boolean {
    return Number(producto.stock_disponible ?? 0) <= 0;
  }

  private marcarBusquedaFallida(texto: string, desdeLector = false): void {
    this.busquedaFallida = { texto, esCodigo: pareceCodigoExacto(texto), ...(desdeLector ? { desdeLector } : {}) };
    this.refrescarVista();
  }

  /** Abre el alta rápida con lo que haya en el buscador (botón de la tarjeta o F2). */
  abrirAltaRapida(): void {
    if (!this.puedeCrearRapido || this.panelAltaRapida) return;
    // Mientras hay una consulta en curso, su respuesta volvería a enfocar el buscador y le robaría el foco al panel.
    if (this.emitiendo || this.cambiandoAlmacen || this.buscandoProducto || this.escaneandoCodigo) return;

    // Se captura ANTES de nada: agregarProducto() limpia el texto del buscador.
    const texto = this.textoProducto.trim()
      || (this.busquedaFallida?.desdeLector ? this.busquedaFallida.texto : '');
    const esCodigo = !!texto && pareceCodigoExacto(texto);
    this.modoAltaRapida = 'crear';
    this.productoIngresoAlta = null;
    this.textoInicialAlta = esCodigo ? '' : texto;
    this.codigoInicialAlta = esCodigo ? texto : '';
    this.busquedaFallida = null;
    this.panelAltaRapida = true;
    this.refrescarVista();
  }

  /** «+ Stock» de una sugerencia sin existencias: ingresa unidades a un producto que ya existe. */
  abrirIngresoStock(producto: ProductoVenta, evento: Event): void {
    evento.stopPropagation(); // no debe agregar la fila al carrito
    if (!this.puedeCrearRapido || this.panelAltaRapida) return;
    if (this.emitiendo || this.cambiandoAlmacen) return;

    this.modoAltaRapida = 'ingresar';
    this.productoIngresoAlta = producto;
    this.textoInicialAlta = '';
    this.codigoInicialAlta = '';
    this.busquedaFallida = null;
    this.panelAltaRapida = true;
    this.refrescarVista();
  }

  /** El panel se cerró sin agregar nada: el foco vuelve al buscador con el texto intacto. */
  alCerrarAltaRapida(): void {
    this.panelAltaRapida = false;
    this.refrescarVista();
    this.enfocarBuscadorProducto();
  }

  /** El producto ya tiene stock en el almacén: se pone en el carrito con lo que se lleva el cliente. */
  alAgregarDesdeAltaRapida(resultado: ResultadoAltaRapida): void {
    const { producto, cantidadCarrito, creado } = resultado;
    this.panelAltaRapida = false;

    // La caché local ya conoce el producto; esto solo la pone al día con el servidor (no es crítico).
    this.puntoVenta
      .cargarCatalogo(true, this.idAlmacen)
      .pipe(
        takeUntil(this.destruir$),
        catchError(() => EMPTY),
        finalize(() => this.refrescarVista()),
      )
      .subscribe();

    // agregarProducto() sale si hay un cobro en curso: no se pierde lo hecho, solo se avisa.
    if (this.emitiendo) {
      const unidades = Number(producto.stock_disponible ?? 0);
      this.alerta.toast({
        type: 'info',
        title: `«${escapeHtmlAlerta(producto.nombre)}» listo`,
        message: `El producto quedó ${creado ? 'creado ' : ''}con ${unidades} ${unidades === 1 ? 'unidad' : 'unidades'}; `
          + 'agréguelo cuando termine el cobro',
        timer: 6000,
      });
      this.enfocarBuscadorProducto();
      this.refrescarVista();
      return;
    }

    const existente = this.lineas.find((l) => l.id_producto === producto.id_producto);
    if (existente) {
      // La línea ya estaba con el stock de antes: se pone al día antes de fijar la cantidad.
      existente.stock_disponible = Number(producto.stock_disponible ?? 0);
      this.textoProducto = '';
      this.sugerenciasProducto = [];
      this.indiceProducto = -1;
      this.busquedaFallida = null;
    } else {
      this.agregarProducto(producto);
    }

    const linea = this.lineas.find((l) => l.id_producto === producto.id_producto);
    if (linea) {
      // Misma lógica de cantidad del carrito; la línea queda con lo que se lleva el cliente.
      if (linea.cantidad !== cantidadCarrito) this.cambiarCantidad(linea, cantidadCarrito);
      else if (existente) this.avisarStock(linea);
      this.destacarLinea(linea.id_producto);
    }
    this.pedirRecalculo();
    this.enfocarBuscadorProducto();
    this.refrescarVista();
  }

  private destacarLinea(idProducto: number): void {
    this.idLineaDestacada = idProducto;
    this.refrescarVista();
    timer(2600)
      .pipe(takeUntil(this.destruir$))
      .subscribe(() => {
        if (this.idLineaDestacada === idProducto) this.idLineaDestacada = null;
        this.refrescarVista();
      });
  }

  identificarLinea(_indice: number, linea: LineaVenta): number {
    return linea.id_producto;
  }

  identificarProductoSugerido(_i: number, p: ProductoVenta): number {
    return p.id_producto;
  }

  // ── Tiles de frecuentes (solo lectura del catálogo ya cacheado) ──────────

  /** Referencia del catálogo con el que se calculó `frecuentes`: si no cambia, no se recalcula. */
  private frecuentesBase: readonly ProductoVenta[] | null = null;
  private frecuentesCalculados: ProductoVenta[] = [];

  /**
   * Hasta 7 productos para los tiles del panel izquierdo. Sale del catálogo que el servicio
   * ya tiene en memoria (no hace ninguna petición): primero los marcados `destacado` si la API
   * los trae, y si no, los primeros 7 con stock. Vacío mientras el catálogo no haya cargado.
   */
  get frecuentes(): ProductoVenta[] {
    if (!this.puntoVenta.tieneCatalogo) return [];
    const catalogo = this.puntoVenta.catalogoCacheado;
    if (!Array.isArray(catalogo) || !catalogo.length) return [];
    if (catalogo !== this.frecuentesBase) {
      this.frecuentesBase = catalogo;
      const conStock = catalogo.filter((p) => Number(p.stock_disponible) > 0);
      const destacados = conStock.filter((p) => p.destacado === true);
      this.frecuentesCalculados = (destacados.length ? destacados : conStock).slice(0, 7);
    }
    return this.frecuentesCalculados;
  }

  // ── Chips de categoría (solo si el catálogo trae `categoria`) ──────────

  /** Categoría elegida; null = «Frecuentes». */
  categoriaActiva: string | null = null;
  private categoriasBase: readonly ProductoVenta[] | null = null;
  private categoriasCalculadas: string[] = [];
  private tilesCategoriaBase: readonly ProductoVenta[] | null = null;
  private tilesCategoriaClave = '';
  private tilesCategoriaCalculados: ProductoVenta[] = [];

  /** Categorías con al menos un producto con stock, de más a menos productos. Vacía si el servidor no envía `categoria`. */
  get categorias(): string[] {
    if (!this.puntoVenta.tieneCatalogo) return [];
    const catalogo = this.puntoVenta.catalogoCacheado;
    if (!Array.isArray(catalogo) || !catalogo.length) return [];
    if (catalogo !== this.categoriasBase) {
      this.categoriasBase = catalogo;
      const cuenta = new Map<string, number>();
      for (const p of catalogo) {
        const nombre = typeof p.categoria === 'string' ? p.categoria.trim() : '';
        if (!nombre || !(Number(p.stock_disponible) > 0)) continue;
        cuenta.set(nombre, (cuenta.get(nombre) ?? 0) + 1);
      }
      this.categoriasCalculadas = [...cuenta.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'))
        .map(([nombre]) => nombre);
    }
    return this.categoriasCalculadas;
  }

  /** Productos de los tiles: los de la categoría elegida (hasta 12 con stock) o, sin elegir, «Frecuentes». */
  get tiles(): ProductoVenta[] {
    const activa = this.categoriaActiva;
    if (!activa || !this.categorias.includes(activa)) return this.frecuentes;
    const catalogo = this.puntoVenta.catalogoCacheado;
    if (catalogo !== this.tilesCategoriaBase || activa !== this.tilesCategoriaClave) {
      this.tilesCategoriaBase = catalogo;
      this.tilesCategoriaClave = activa;
      this.tilesCategoriaCalculados = catalogo
        .filter((p) => (p.categoria ?? '').trim() === activa && Number(p.stock_disponible) > 0)
        .slice(0, MAX_TILES_CATEGORIA);
    }
    return this.tilesCategoriaCalculados;
  }

  elegirCategoria(categoria: string | null): void {
    this.categoriaActiva = categoria;
    this.refrescarVista();
  }

  // ── Borrador del ticket en armado ──────────────────────────────────

  /** Hay borrador para este usuario (la pista «se guarda solo en este equipo» solo sale si es cierto). */
  get guardaBorrador(): boolean {
    return this.borradorActivo && this.idUsuario > 0;
  }

  /** Pone en pantalla el ticket que quedó guardado y avisa. Al terminar (haya o no borrador) activa el guardado. */
  private restaurarBorrador(): void {
    this.idUsuario = Number(this.auth.getSesion().idUsuario) || 0;
    const borrador = this.idUsuario ? leerBorrador(this.idUsuario) : null;
    if (borrador) {
      this.aplicarBorrador(borrador);
      this.ultimoBorradorJson = this.contenidoBorrador(borrador);
      this.avisarBorradorRecuperado(borrador);
    }
    this.borradorActivo = true;
  }

  private aplicarBorrador(borrador: BorradorTicket): void {
    this.lineas = borrador.lineas.map((l) => ({ ...l }));
    this.receptor = borrador.receptor ? { ...borrador.receptor } : null;
    this.idTipo = borrador.tipo === TIPO_FACTURA ? TIPO_FACTURA : TIPO_BOLETA;
    this.aplicarSeriePorTipo(); // si las series fiscales llegan después, vuelven a aplicarse según este tipo
    this.observaciones = borrador.observaciones;
    this.correoCliente = borrador.correo;
    if (borrador.cotizacion) {
      this.idCotizacionCargada = borrador.cotizacion.id;
      this.codigoCotizacionCargada = borrador.cotizacion.codigo;
      this.idAlmacenCotizacion = borrador.cotizacion.id_almacen;
    }
    this.claveIdempotencia = borrador.clave;
    this.cobroEnCurso = borrador.cobro_en_curso;
    this.almacenDelBorrador = borrador.id_almacen;
    if (borrador.id_almacen) {
      // cargarContextoPos lo valida contra la lista de almacenes del usuario.
      try { localStorage.setItem(LS_ALMACEN, String(borrador.id_almacen)); } catch { /* sin almacenamiento */ }
    }
    // El stock se pone al día solo cuando carga el catálogo del almacén.
    this.cargarLineaCredito();
    this.pedirRecalculo();
  }

  private avisarBorradorRecuperado(borrador: BorradorTicket): void {
    if (borrador.cobro_en_curso) {
      void this.alerta.warning({
        title: 'El cobro de este ticket quedó a medias',
        message: 'La pantalla se cerró mientras se cobraba. Antes de cobrar otra vez, revise en Historial de ventas '
          + 'si la venta ya quedó registrada. Si cobra este mismo ticket sin cambiarlo, el sistema no lo duplica.',
      });
      return;
    }
    this.avisos.mostrar({
      tipo: 'info',
      destacado: true,
      icono: 'bi-receipt',
      clave: 'pos-ticket-recuperado',
      titulo: 'Ticket recuperado',
      mensaje: `${this.resumenLineas(borrador.lineas)} · guardado ${this.cuandoSeGuardo(borrador.guardado)}`,
      duracion: 9000,
      accion: { etiqueta: 'Descartar', icono: 'bi-trash3', alHacer: () => this.descartarTicketRecuperado() },
    });
  }

  /** «hoy 15:42», «ayer 18:10» o «el 12/11 09:30». */
  private cuandoSeGuardo(iso: string): string {
    const fecha = new Date(iso);
    if (Number.isNaN(fecha.getTime())) return '';
    const hora = fecha.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false });
    const mismoDia = (a: Date, b: Date) =>
      a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    const hoy = new Date();
    if (mismoDia(fecha, hoy)) return `hoy ${hora}`;
    const ayer = new Date(hoy);
    ayer.setDate(hoy.getDate() - 1);
    if (mismoDia(fecha, ayer)) return `ayer ${hora}`;
    const dia = String(fecha.getDate()).padStart(2, '0');
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    return `el ${dia}/${mes} ${hora}`;
  }

  /** «Descartar» del aviso: confirma y deja la pantalla limpia. */
  private async descartarTicketRecuperado(): Promise<void> {
    const descartar = await this.alerta.confirmarPeligro({
      verbo: 'Descartar',
      objeto: 'ticket recuperado',
      articulo: 'el',
      unico: true,
      mensaje: 'Se quitarán los productos y el cliente que estaban guardados.',
    });
    if (!descartar) return;
    this.limpiarParaSiguienteVenta();
    this.guardarBorradorAhora();
    this.refrescarVista();
  }

  /** Lo que se guarda, sin la hora (para detectar si algo cambió). */
  private contenidoBorrador(borrador: BorradorTicket): string {
    return JSON.stringify({ ...borrador, guardado: '' });
  }

  /**
   * Guarda el ticket actual (o borra el borrador si ya no hay productos). Se llama con un retardo de 400 ms
   * tras cada cambio de pantalla y, sin retardo, al salir, ocultar la pestaña y cobrar.
   */
  private guardarBorradorAhora(): void {
    if (!this.borradorActivo || !this.idUsuario) return;
    if (!this.lineas.length) {
      this.ultimoBorradorJson = '';
      borrarBorrador(this.idUsuario);
      return;
    }
    const borrador: BorradorTicket = {
      v: 1,
      id_usuario: this.idUsuario,
      guardado: new Date().toISOString(),
      id_almacen: this.idAlmacen ?? this.almacenDelBorrador,
      lineas: this.lineas.map((l) => ({ ...l })),
      receptor: this.receptor ? { ...this.receptor } : null,
      tipo: this.idTipo,
      observaciones: this.observaciones,
      correo: this.correoCliente,
      cotizacion: this.idCotizacionCargada
        ? { id: this.idCotizacionCargada, codigo: this.codigoCotizacionCargada, id_almacen: this.idAlmacenCotizacion }
        : null,
      clave: this.claveIdempotencia,
      cobro_en_curso: this.cobroEnCurso,
    };
    const contenido = this.contenidoBorrador(borrador);
    if (contenido === this.ultimoBorradorJson) return;
    if (guardarBorrador(borrador)) this.ultimoBorradorJson = contenido;
  }

  // ── Ventas en espera ───────────────────────────────────────────────

  private leerEspera(): VentaEnEspera[] {
    try {
      const crudo = localStorage.getItem(LS_ESPERA);
      const lista = crudo ? JSON.parse(crudo) : [];
      if (!Array.isArray(lista)) return [];
      return lista
        .filter((v) => v && typeof v.id === 'string' && Array.isArray(v.lineas) && v.lineas.length > 0)
        .slice(0, MAX_EN_ESPERA);
    } catch {
      return [];
    }
  }

  private guardarEspera(): void {
    try {
      if (this.enEspera.length) localStorage.setItem(LS_ESPERA, JSON.stringify(this.enEspera));
      else localStorage.removeItem(LS_ESPERA);
    } catch { /* sin almacenamiento: la lista vive solo en esta pantalla */ }
  }

  /** Guarda el carrito actual y deja la pantalla lista para otro cliente. No toca el cobro. */
  ponerEnEspera(): void {
    if (!this.lineas.length || this.emitiendo) return;
    if (this.enEspera.length >= MAX_EN_ESPERA) {
      this.alerta.toast({
        type: 'warning',
        title: `Ya hay ${MAX_EN_ESPERA} ventas en espera`,
        message: 'Retome o descarte una antes de guardar otra.',
        timer: 3500,
      });
      return;
    }
    this.apartarEnEspera();
    this.alerta.toast({ type: 'info', title: 'Venta en espera', timer: 2500 });
    this.refrescarVista();
  }

  /** Guarda el carrito actual en la lista de espera y deja la pantalla limpia (sin avisos ni comprobar el tope). */
  private apartarEnEspera(): void {
    const venta: VentaEnEspera = {
      id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      fecha: new Date().toISOString(),
      lineas: this.lineas.map((l) => ({ ...l })),
      receptor: this.receptor ? { ...this.receptor } : null,
      tipo: this.idTipo,
      observaciones: this.observaciones,
    };
    this.enEspera = [...this.enEspera, venta];
    this.guardarEspera();
    this.limpiarParaSiguienteVenta();
  }

  /** Trae de vuelta una venta en espera; si el carrito actual tiene productos, pregunta antes de reemplazarlo. */
  async retomarEspera(venta: VentaEnEspera): Promise<void> {
    if (this.emitiendo) return;
    if (this.lineas.length) {
      const retomar = await this.alerta.confirmar({
        title: '¿Reemplazar el carrito actual?',
        message: 'Los productos del carrito actual se quitarán para retomar la venta en espera.',
        confirmText: 'Retomar la venta',
        cancelText: 'Mantener el carrito',
      });
      if (!retomar) return;
    }
    this.limpiarParaSiguienteVenta();
    this.lineas = venta.lineas.map((l) => ({ ...l }));
    this.receptor = venta.receptor ? { ...venta.receptor } : null;
    this.idTipo = venta.tipo === TIPO_FACTURA ? TIPO_FACTURA : TIPO_BOLETA;
    this.aplicarSeriePorTipo();
    this.observaciones = venta.observaciones || '';
    this.enEspera = this.enEspera.filter((v) => v.id !== venta.id);
    this.guardarEspera();
    if (!this.enEspera.length) this.panelEspera = false;
    if (this.puntoVenta.tieneCatalogo) this.sincronizarStockCarritoDesdeCatalogo(false);
    this.cargarLineaCredito();
    this.pedirRecalculo();
    this.refrescarVista();
  }

  async descartarEspera(venta: VentaEnEspera): Promise<void> {
    const descartar = await this.alerta.confirmarPeligro({
      verbo: 'Descartar',
      objeto: 'venta en espera',
      articulo: 'la',
      unico: true,
      mensaje: 'Se perderán los productos guardados.',
    });
    if (!descartar) return;
    this.enEspera = this.enEspera.filter((v) => v.id !== venta.id);
    this.guardarEspera();
    if (!this.enEspera.length) this.panelEspera = false;
    this.refrescarVista();
  }

  alternarPanelEspera(): void {
    this.panelEspera = !this.panelEspera;
    this.refrescarVista();
  }

  nombreEspera(venta: VentaEnEspera): string {
    const nombre = venta.receptor?.denominacion?.trim();
    return nombre && venta.receptor?.numero_documento !== '00000000' ? nombre : 'Sin identificar';
  }

  horaEspera(venta: VentaEnEspera): string {
    const f = new Date(venta.fecha);
    if (Number.isNaN(f.getTime())) return '';
    return f.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false });
  }

  resumenEspera(venta: VentaEnEspera): string {
    return this.resumenLineas(venta.lineas);
  }

  /** «3 productos · S/ 45.00»: productos y total aproximado (cantidad × precio con descuento) de unas líneas. */
  private resumenLineas(lineas: readonly LineaVenta[]): string {
    const productos = lineas.length;
    const total = lineas.reduce(
      (suma, l) => suma + Math.max(0, Number(l.cantidad) * (Number(l.precio_unitario) - Number(l.descuento || 0))),
      0,
    );
    return `${productos} ${productos === 1 ? 'producto' : 'productos'} · S/ ${total.toFixed(2)}`;
  }

  identificarEspera(_i: number, venta: VentaEnEspera): string {
    return venta.id;
  }

  identificarReceptorSugerido(_i: number, r: SugerenciaReceptor): string {
    return String(r.id_cliente ?? r.id_empresa ?? r.numero_documento ?? _i);
  }

  identificarPago(_i: number): number {
    return _i;
  }

  /** URL de la foto; con `ancho` se pide ya reducida (la tarjeta no necesita la de 1600 px). */
  urlDe(ruta?: string | null, ancho?: number): string {
    return ancho ? urlImagenAncho(ruta, ancho) : urlMedia(ruta);
  }
}
