import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnDestroy,
  OnInit,
  inject,
  viewChild,
  viewChildren,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable, catchError, finalize, firstValueFrom, of, tap } from 'rxjs';
import { VisorImagenComponent } from '../../../../shared/components/visor-imagen/visor-imagen.component';
import { AlertService } from '../../../../shared/services/alert.service';
import { NotificationService } from '../../../../shared/services/notification.service';
import { SonidoCajaService } from '../../../../shared/services/sonido-caja.service';
import { extraerMultiplicador, normalizarCodigo, pareceCodigoExacto } from '../../../../shared/utils/codigo-barras.util';
import { ColaEscaneos } from '../../../../shared/utils/cola-escaneos';
import { urlMedia } from '../../../../shared/utils/media-url.util';
import { CountUpDirective } from '../../../../shared/ui/count-up.directive';
import { esErrorDeRed } from '../../../../shared/utils/errores-http.util';
import { mensajeDeError, escapeHtmlAlerta } from '../../../service/api-base.service';
import { PuntoVentaService } from '../../../service/punto-venta.service';
import { RecepcionService } from '../../../service/recepcion.service';
import { GestionService } from '../../service/gestion.service';
import { BandaErrorComponent } from '../../../../shared/components/banda-error/banda-error.component';
import { ComboBusquedaComponent } from '../../../../shared/components/combo-busqueda/combo-busqueda.component';
import { CampoDirective } from '../../../../shared/ficha';
import { RecientesService } from '../../../../shared/services/recientes.service';
import { Regla, cuando, obligatorio } from '../../../../shared/utils/campo-errores.util';
import { SugerenciaPrecio, porcentaje, precioSugeridoRecepcion, soles } from '../../../../shared/utils/precio-margen.util';
import { ProductoAdminService } from '../../../service/producto-admin.service';
import { ProductoVenta } from '../../../models/admin.models';
import {
  AvisoGuia, almacenInicial, conflictoGuiaRepetida, decidirEnter, formatearGuia, ordenarPorRecientes,
} from './recepcion-ayuda.util';

interface LineaRecepcion {
  id_producto: number;
  nombre: string;
  sku: string;
  codigo_barras: string;
  cantidad_ok: number;
  cantidad_observada: number;
  motivo_observacion: string;
  /** Costo de la línea: llega precargado con el último costo del producto (2.2). */
  precio_compra: number | null;
  /** Último costo, precio de venta y descuento del producto al agregarlo (para el precio sugerido, D9). */
  costo_anterior?: number | null;
  precio_venta?: number | null;
  descuento?: number | null;
  /** Regla del motivo (obligatorio solo si hay unidades observadas). */
  reglasMotivo?: Regla[];
  foto?: File | null;
  fotoPreview?: string;
}

/** Código ya normalizado y cantidad del multiplicador (`5*código`), esperando turno. */
interface EscaneoRecepcion {
  codigo: string;
  cantidad: number;
}

@Component({
  selector: 'app-recepcion',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule, FormsModule, RouterLink, VisorImagenComponent, CountUpDirective,
    ComboBusquedaComponent, CampoDirective, BandaErrorComponent,
  ],
  templateUrl: './recepcion.component.html',
  styleUrl: './recepcion.component.css',
})
export class RecepcionComponent implements OnInit, OnDestroy {
  private readonly buscador = viewChild(ComboBusquedaComponent);
  private readonly campos = viewChildren(CampoDirective);

  pestana: 'nueva' | 'historial' | 'observaciones' = 'nueva';

  proveedores: any[] = [];
  almacenes: any[] = [];
  historial: any[] = [];
  observaciones: any[] = [];

  idProveedor: number | null = null;
  idAlmacen: number | null = null;
  nroGuia = '';
  nroDocumento = '';
  observacionesCabecera = '';

  textoProducto = '';
  lineas: LineaRecepcion[] = [];
  confirmando = false;

  /** Estados de carga y error de las listas (solo para mostrarlos en pantalla). */
  cargandoHistorial = false;
  errorHistorial = false;
  cargandoObs = false;
  errorObs = false;

  filtroObs: 'pendiente' | 'todas' = 'pendiente';
  vistaImagen: string | null = null;
  detalleAbierto: any | null = null;
  cargandoDetalle = false;
  actualizarPrecios = false;

  /**
   * Observación con una revisión en curso (visto bueno o rechazo). Mientras tanto los botones
   * quedan deshabilitados: un doble clic ya no manda dos peticiones.
   */
  revisandoObs: number | null = null;

  /**
   * Clave de idempotencia atada al contenido del formulario: si la respuesta se pierde y se
   * vuelve a confirmar lo mismo, el servidor devuelve la recepción ya registrada en vez de
   * duplicarla (y sumar el stock dos veces). Si el formulario cambia, la clave es otra.
   */
  private intento: { contenido: string; clave: string } | null = null;

  /** Aviso de guía repetida al salir del campo (null = sin aviso; back viejo = nunca). */
  avisoGuia: AvisoGuia | null = null;
  private consultaGuia = 0;
  /** Error al confirmar: banda en la página con «Reintentar» (no ventana). */
  errorConfirmar = '';

  /* Reglas junto a cada campo (appCampo) */
  readonly reglasProveedor: Regla[] = [obligatorio('Seleccione el proveedor.')];
  readonly reglasAlmacen: Regla[] = [obligatorio('Seleccione el almacén de destino.')];
  readonly reglasGuia: Regla[] = [obligatorio('Ingrese el número de guía de remisión.')];

  /** Búsqueda por nombre, SKU o código (2.1): el catálogo en memoria del punto de venta y, si aún no está, el servidor. */
  readonly buscarProductos = (texto: string): Observable<readonly ProductoVenta[]> | readonly ProductoVenta[] =>
    this.puntoVenta.tieneCatalogo
      ? this.puntoVenta.filtrarLocal(texto, 8)
      : this.puntoVenta.buscarProductos(texto, 8, this.idAlmacen).pipe(catchError(() => of([] as ProductoVenta[])));
  readonly nombreProducto = (p: ProductoVenta) => p.nombre;
  readonly detalleProducto = (p: ProductoVenta) =>
    [p.sku || 'sin SKU', p.codigo_barras, `stock ${Number(p.stock_disponible) || 0}`].filter(Boolean).join(' · ');

  get totalOk(): number {
    return this.lineas.reduce((s, l) => s + (Number(l.cantidad_ok) || 0), 0);
  }

  get totalObs(): number {
    return this.lineas.reduce((s, l) => s + (Number(l.cantidad_observada) || 0), 0);
  }

  /** Proveedor, almacén y guía completos: marca el primer paso de la pantalla. */
  get cabeceraLista(): boolean {
    return !!this.idProveedor && !!this.idAlmacen && !!this.nroGuia.trim();
  }

  /** Lo que falta de la cabecera, en palabras («proveedor, almacén y guía»). */
  get textoFaltantes(): string {
    const falta: string[] = [];
    if (!this.idProveedor) falta.push('proveedor');
    if (!this.idAlmacen) falta.push('almacén');
    if (!this.nroGuia.trim()) falta.push('guía');
    return falta.length > 1 ? `${falta.slice(0, -1).join(', ')} y ${falta[falta.length - 1]}` : falta.join('');
  }

  /** Parte de lo recibido que queda en observación (0–100): barra del resumen. */
  get pctObservado(): number {
    const total = this.totalOk + this.totalObs;
    return total > 0 ? (this.totalObs / total) * 100 : 0;
  }

  /** Líneas con unidades observadas. */
  get lineasObservadas(): number {
    return this.lineas.filter((l) => Number(l.cantidad_observada) > 0).length;
  }

  /** Totales del historial y de las observaciones (chips de resumen). */
  get historialOk(): number {
    return this.historial.reduce((s, r) => s + (Number(r.unidades_ok) || 0), 0);
  }

  get historialObs(): number {
    return this.historial.reduce((s, r) => s + (Number(r.unidades_obs) || 0), 0);
  }

  get aprobadasObs(): number {
    return this.observaciones.filter((o) => o.estado === 'aprobado').length;
  }

  get rechazadasObs(): number {
    return this.observaciones.filter((o) => o.estado === 'rechazado').length;
  }

  /** Totales del detalle abierto. */
  get detalleOk(): number {
    return (this.detalleAbierto?.items ?? []).reduce((s: number, it: any) => s + (Number(it.cantidad_ok) || 0), 0);
  }

  get detalleObs(): number {
    return (this.detalleAbierto?.items ?? []).reduce((s: number, it: any) => s + (Number(it.cantidad_observada) || 0), 0);
  }

  private readonly cdr = inject(ChangeDetectorRef);
  private readonly sonido = inject(SonidoCajaService);
  private readonly destroyRef = inject(DestroyRef);

  /**
   * Cola serial de escaneos (igual que el POS): el Enter vacía el campo y encola el código, así dos
   * productos seguidos no se concatenan ni se pierden aunque el primero espere al servidor.
   */
  private readonly colaEscaneos = new ColaEscaneos<EscaneoRecepcion>(
    (escaneo) => this.resolverEscaneo(escaneo),
    () => this.cdr.markForCheck(),
  );

  /** Verdadero mientras haya un escaneo en curso o esperando turno (lo mira la plantilla). */
  get escaneando(): boolean {
    return this.colaEscaneos.ocupada;
  }

  ngOnDestroy(): void {
    this.colaEscaneos.vaciar();
  }

  constructor(
    private readonly api: RecepcionService,
    private readonly puntoVenta: PuntoVentaService,
    private readonly gestion: GestionService,
    private readonly alerta: AlertService,
    private readonly ns: NotificationService,
  ) {}

  private readonly recientes = inject(RecientesService);
  private readonly productosAdmin = inject(ProductoAdminService);

  ngOnInit(): void {
    this.cargarCatalogos();
    // El catálogo del punto de venta (caché compartida de 3 min) alimenta la búsqueda por nombre sin red.
    this.puntoVenta.cargarCatalogo(false).pipe(catchError(() => of([]))).subscribe();
    this.cargarHistorial();
    this.cargarObservaciones();
  }

  identificarLinea(_i: number, l: LineaRecepcion): number {
    return l.id_producto;
  }

  identificarHistorial(_i: number, r: any): number | string {
    return r.id_recepcion ?? r.id ?? _i;
  }

  identificarObservacion(_i: number, o: any): number {
    return o.id_observacion;
  }

  identificarAdjunto(_i: number, a: any): string | number {
    return a?.url ?? a?.ruta ?? _i;
  }

  abrirDetalle(r: any): void {
    const id = Number(r?.id_recepcion);
    if (!id) return;
    this.cargandoDetalle = true;
    this.detalleAbierto = null;
    this.cdr.markForCheck();
    this.api.detalle(id).subscribe({
      next: (det) => {
        this.detalleAbierto = det;
        this.cargandoDetalle = false;
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.cargandoDetalle = false;
        this.cdr.markForCheck();
        this.alerta.error({ title: 'No se pudo abrir el detalle', message: mensajeDeError(e) });
      },
    });
  }

  cerrarDetalle(): void {
    this.detalleAbierto = null;
  }

  urlDe(ruta?: string): string {
    return urlMedia(ruta);
  }

  abrirVistaImagen(ruta?: string | null): void {
    if (!ruta) return;
    // Preview local (data URL) o ruta del servidor
    this.vistaImagen = ruta.startsWith('data:') ? ruta : this.urlDe(ruta);
  }

  cerrarVistaImagen(): void {
    this.vistaImagen = null;
  }

  quitarFoto(linea: LineaRecepcion): void {
    linea.foto = null;
    linea.fotoPreview = undefined;
  }

  get pendientesObs(): number {
    return this.observaciones.filter((o) => o.estado === 'pendiente').length;
  }

  cambiarPestana(p: 'nueva' | 'historial' | 'observaciones'): void {
    this.pestana = p;
    if (p === 'historial' && this.historial.length === 0) this.cargarHistorial();
    if (p === 'observaciones' && this.observaciones.length === 0) this.cargarObservaciones();
  }

  private cargarCatalogos(): void {
    this.api.listarProveedores().subscribe({
      next: (lista) => {
        // El proveedor usado más recientemente, primero (2.3).
        this.proveedores = ordenarPorRecientes(Array.isArray(lista) ? lista : [], this.recientes.listar('proveedor'), (p: any) => p.id_proveedor);
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.cdr.markForCheck();
        this.ns.error(mensajeDeError(e, 'No se cargaron proveedores'));
      },
    });
    this.gestion.getAlmacenesAdmin().subscribe({
      next: (lista: any[]) => {
        this.almacenes = Array.isArray(lista) ? lista : [];
        // Almacén = el último usado aquí; si no hay, el del punto de venta; si no, el primero (2.3).
        if (!this.idAlmacen && this.almacenes.length) {
          this.idAlmacen = almacenInicial(this.almacenes, [...this.recientes.listar('almacen'), this.almacenDelPos()], (a: any) => a.id_almacen);
        }
        this.cdr.markForCheck();
      },
      error: (e: unknown) => {
        this.cdr.markForCheck();
        this.ns.error(mensajeDeError(e, 'No se cargaron almacenes'));
      },
    });
  }

  cargarHistorial(): void {
    this.cargandoHistorial = true;
    this.errorHistorial = false;
    this.cdr.markForCheck();
    this.api.listarRecepciones().subscribe({
      next: (lista) => {
        this.historial = Array.isArray(lista) ? lista : [];
        this.cargandoHistorial = false;
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.cargandoHistorial = false;
        this.errorHistorial = true;
        this.cdr.markForCheck();
        this.ns.error(mensajeDeError(e));
      },
    });
  }

  cargarObservaciones(): void {
    const estado = this.filtroObs === 'pendiente' ? 'pendiente' : undefined;
    this.cargandoObs = true;
    this.errorObs = false;
    this.cdr.markForCheck();
    this.api.observaciones(estado).subscribe({
      next: (lista) => {
        this.observaciones = (Array.isArray(lista) ? lista : []).map((o) => ({
          ...o,
          adjuntos: typeof o.adjuntos === 'string' ? JSON.parse(o.adjuntos) : (o.adjuntos || []),
        }));
        this.cargandoObs = false;
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.cargandoObs = false;
        this.errorObs = true;
        this.cdr.markForCheck();
        this.ns.error(mensajeDeError(e));
      },
    });
  }

  /**
   * Enter en el buscador sin elegir con flechas (2.1). Lo que parece código va a la cola del escáner como
   * siempre (normalizar → multiplicador `5*código` → ¿parece código?); un nombre agrega el primer resultado.
   */
  alEnterBuscador(evento: { texto: string; primero: ProductoVenta | null }): void {
    const texto = normalizarCodigo(evento.texto);
    if (!texto) return;
    const { cantidad, codigo } = extraerMultiplicador(texto);
    const primero = evento.primero ?? this.puntoVenta.filtrarLocal(evento.texto, 1)[0] ?? null;
    switch (decidirEnter(texto, pareceCodigoExacto(codigo), primero ? 1 : 0)) {
      case 'escaner':
        // Se vacía el campo en el acto (DOM incluido) para que el siguiente escaneo no se concatene.
        this.textoProducto = '';
        this.buscador()?.limpiar();
        this.colaEscaneos.encolar({ codigo, cantidad });
        break;
      case 'elegir-primero':
        this.agregarDesdeBusqueda(primero!);
        break;
      case 'sin-resultados':
        this.sonido.aviso();
        this.alerta.toast({ type: 'info', title: `No hay productos con «${evento.texto.trim()}»` });
        this.enfocar();
        break;
    }
    this.cdr.markForCheck();
  }

  /** Enter con el texto del campo (lo que hacía el `(keydown)` de antes; lo conservan los specs del escáner). */
  alPresionarProducto(evento: KeyboardEvent): void {
    if (evento.key !== 'Enter') return;
    evento.preventDefault();
    this.alEnterBuscador({ texto: this.textoProducto, primero: null });
  }

  /** Elegido en la lista (flechas + Enter, clic, o el primero con Enter): suma una unidad. */
  agregarDesdeBusqueda(p: ProductoVenta): void {
    const antes = this.lineas.find((l) => l.id_producto === p.id_producto)?.cantidad_ok;
    this.agregarProducto({ id_producto: p.id_producto, nombre: p.nombre, sku: p.sku, codigo_barras: p.codigo_barras }, 1);
    const ahora = this.lineas.find((l) => l.id_producto === p.id_producto)?.cantidad_ok;
    this.textoProducto = '';
    this.buscador()?.limpiar();
    this.sonido.ok();
    this.alerta.toast({ type: 'success', title: antes !== undefined ? `${p.nombre} · ahora ${ahora}` : p.nombre, timer: 1000 });
    this.cdr.markForCheck();
    this.enfocar();
  }

  /** Resuelve un código de la cola. Nunca falla: cada resultado avisa por separado. */
  private resolverEscaneo({ codigo, cantidad }: EscaneoRecepcion): Observable<unknown> {
    return this.puntoVenta.resolverCodigo(codigo, this.idAlmacen).pipe(
      takeUntilDestroyed(this.destroyRef),
      tap((r) => {
        if (r.estado === 'ok' && r.producto) {
          const producto = r.producto;
          const antes = this.lineas.find((l) => l.id_producto === producto.id_producto)?.cantidad_ok;
          this.agregarProducto(
            {
              id_producto: producto.id_producto,
              nombre: producto.nombre,
              sku: producto.sku,
              codigo_barras: producto.codigo_barras,
            },
            cantidad,
          );
          const ahora = this.lineas.find((l) => l.id_producto === producto.id_producto)?.cantidad_ok;
          this.sonido.ok();
          this.alerta.toast({
            type: 'success',
            title: antes !== undefined ? `${producto.nombre} · ahora ${ahora}` : producto.nombre,
            timer: 1000,
          });
        } else if (r.estado === 'inactivo') {
          this.sonido.error();
          this.alerta.toast({
            type: 'warning',
            title: r.mensaje || `El producto con el código ${codigo} está inactivo`,
          });
        } else if (r.estado === 'no_existe') {
          this.sonido.error();
          this.alerta.toast({ type: 'warning', title: `No hay producto con el código ${codigo}` });
        } else {
          this.sonido.error();
          this.alerta.toast({
            type: 'error',
            title: `No se pudo verificar el código ${codigo}: ${r.mensaje || 'error de conexión'}`,
          });
        }
        this.cdr.markForCheck();
        this.enfocar();
      }),
    );
  }

  private agregarProducto(
    p: { id_producto: number; nombre: string; sku: string; codigo_barras: string },
    cantidad = 1,
  ): void {
    const existente = this.lineas.find((l) => l.id_producto === p.id_producto);
    if (existente) {
      existente.cantidad_ok += cantidad;
      return;
    }
    const linea: LineaRecepcion = {
        id_producto: p.id_producto,
        nombre: p.nombre,
        sku: p.sku,
        codigo_barras: p.codigo_barras,
        cantidad_ok: cantidad,
        cantidad_observada: 0,
        motivo_observacion: '',
        precio_compra: null,
        foto: null,
      };
    linea.reglasMotivo = [cuando(() => Number(linea.cantidad_observada) > 0, obligatorio(`Indique el motivo de la observación de ${p.nombre}.`))];
    this.lineas = [linea, ...this.lineas];
    this.precargarCosto(linea);
  }

  /** «P. compra» llega con el último costo del producto (2.2). Si la lectura falla, queda vacío como antes. */
  private precargarCosto(linea: LineaRecepcion): void {
    this.productosAdmin.obtener(linea.id_producto).pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef)).subscribe((p) => {
      if (!p) return;
      const costo = Number(p.precio_compra);
      linea.costo_anterior = costo > 0 ? costo : null;
      linea.precio_venta = Number(p.precio_venta) || null;
      linea.descuento = Number(p.descuento) || 0;
      if (linea.precio_compra === null && costo > 0) linea.precio_compra = costo;
      this.cdr.markForCheck();
    });
  }

  /** «margen actual X % → precio sugerido S/ Y» cuando el costo de la línea cambió (D9). Solo informa. */
  sugerencia(linea: LineaRecepcion): SugerenciaPrecio | null {
    return precioSugeridoRecepcion(linea.costo_anterior, linea.precio_compra, linea.precio_venta, linea.descuento);
  }

  textoSugerencia(s: SugerenciaPrecio): string {
    return `Margen actual ${porcentaje(s.margenActual)} → precio sugerido ${soles(s.precioSugerido)} (hoy ${soles(s.precioActual)})`;
  }

  /** Cambiar el costo de una línea enciende «Actualizar precios de compra» (solo se envían las líneas que cambiaron). */
  alCambiarCosto(linea: LineaRecepcion): void {
    if (this.costoCambiado(linea)) this.actualizarPrecios = true;
  }

  private costoCambiado(l: LineaRecepcion): boolean {
    if (l.precio_compra === null || l.precio_compra === undefined || String(l.precio_compra) === '') return false;
    const nuevo = Number(l.precio_compra);
    return Number.isFinite(nuevo) && nuevo >= 0 && Math.round(nuevo * 100) !== Math.round(Number(l.costo_anterior ?? -1) * 100);
  }

  /* ── Guía: formato y aviso de repetida (2.3) ─────────────────────────────────────────── */

  alSalirGuia(): void {
    const formateada = formatearGuia(this.nroGuia);
    if (formateada !== this.nroGuia) this.nroGuia = formateada;
    this.consultarGuia();
  }

  /** Pregunta al servidor si esa guía de ese proveedor ya se recibió. Back viejo o fallo: sin aviso. */
  consultarGuia(): void {
    const pedido = ++this.consultaGuia;
    const guia = this.nroGuia.trim();
    if (!this.idProveedor || !guia) {
      this.avisoGuia = null;
      return;
    }
    this.api.guiaRepetida(Number(this.idProveedor), guia).pipe(takeUntilDestroyed(this.destroyRef)).subscribe((r) => {
      if (pedido !== this.consultaGuia) return;
      this.avisoGuia = r?.repetida ? r : null;
      this.cdr.markForCheck();
    });
  }

  private almacenDelPos(): number | null {
    try {
      const v = Number(localStorage.getItem('pos_id_almacen'));
      return Number.isFinite(v) && v > 0 ? v : null;
    } catch {
      return null;
    }
  }

  /** Valida la cabecera y las líneas junto a cada campo; foco en el primero con error. */
  private validarCampos(): boolean {
    const campos = this.campos();
    campos.forEach((c) => c.evento('guardar'));
    const primero = campos.find((c) => c.error());
    primero?.enfocar();
    return !primero;
  }

  quitarLinea(linea: LineaRecepcion): void {
    this.lineas = this.lineas.filter((l) => l !== linea);
  }

  onFoto(linea: LineaRecepcion, event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    linea.foto = file;
    const reader = new FileReader();
    reader.onload = () => {
      linea.fotoPreview = String(reader.result || '');
      this.cdr.markForCheck();
    };
    reader.readAsDataURL(file);
  }

  async confirmar(): Promise<void> {
    if (this.confirmando) return;
    this.nroGuia = formatearGuia(this.nroGuia);
    if (!this.validarCampos()) return;
    if (!this.lineas.length) {
      this.alerta.toast({ type: 'warning', title: 'Agregue al menos un producto' });
      this.enfocar();
      return;
    }

    const conCosto = this.actualizarPrecios ? this.lineas.filter((l) => this.costoCambiado(l)).length : 0;
    const ok = await this.alerta.confirmar({
      title: '¿Confirmar la recepción?',
      allowHtml: true,
      message:
        `OK: <strong>${this.totalOk}</strong> · Observado: <strong>${this.totalObs}</strong>.<br>` +
        'Lo OK entra al inventario. Lo observado espera visto bueno.' +
        (conCosto ? `<br>También se actualizará el costo de ${conCosto} ${conCosto === 1 ? 'producto' : 'productos'}.` : ''),
      confirmText: 'Confirmar recepción',
      cancelText: 'Volver',
    });
    if (!ok) return;
    this.enviarRecepcion(false);
  }

  /** Envía la recepción. `confirmarGuia` = el usuario eligió «Recibir de todos modos» tras el 409 de guía repetida. */
  private enviarRecepcion(confirmarGuia: boolean): void {
    const payload: any = {
      id_proveedor: this.idProveedor,
      id_almacen: this.idAlmacen,
      nro_guia: this.nroGuia.trim(),
      nro_documento: this.nroDocumento.trim(),
      observaciones: this.observacionesCabecera.trim(),
      items: this.lineas.map((l) => ({
        id_producto: l.id_producto,
        cantidad_ok: Number(l.cantidad_ok) || 0,
        cantidad_observada: Number(l.cantidad_observada) || 0,
        motivo_observacion: l.motivo_observacion,
        nota: l.motivo_observacion,
        // Solo el costo que cambió (el precargado igual al de hoy no se reescribe).
        precio_compra: this.actualizarPrecios && this.costoCambiado(l) ? Number(l.precio_compra) : undefined,
      })),
    };

    const contenido = JSON.stringify(payload);
    if (this.intento?.contenido !== contenido) {
      this.intento = {
        contenido,
        clave:
          globalThis.crypto?.randomUUID?.() ??
          `recepcion-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      };
    }
    if (confirmarGuia) payload.confirmar_guia_repetida = true;

    this.confirmando = true;
    this.errorConfirmar = '';
    this.cdr.markForCheck();
    this.alerta.loading('Confirmando recepción…');
    this.api.confirmar({ ...payload, clave_idempotencia: this.intento.clave }).subscribe({
      next: async (resp) => {
        this.intento = null;
        this.recientes.agregar('proveedor', Number(this.idProveedor));
        this.recientes.agregar('almacen', Number(this.idAlmacen));
        const fotosPendientes = this.lineas.filter((l) => l.cantidad_observada > 0 && l.foto);
        const mapaObs = new Map<number, number>(
          (resp?.observaciones ?? []).map((o: any) => [Number(o.id_producto), Number(o.id_observacion)]),
        );

        let fotosFallidas = 0;
        for (const linea of fotosPendientes) {
          const idObs = mapaObs.get(linea.id_producto);
          if (idObs && linea.foto) {
            try {
              await firstValueFrom(this.api.subirFoto(idObs, linea.foto));
            } catch {
              fotosFallidas += 1;
            }
          }
        }

        this.alerta.close();
        this.confirmando = false;
        this.cdr.markForCheck();
        const fallosStock = Array.isArray(resp?.stock_fallido) ? resp.stock_fallido.length : 0;
        let mensaje = resp?.mensaje || 'Listo';
        if (resp?.guia_repetida?.mensaje) mensaje += ` ${resp.guia_repetida.mensaje}`;
        if (fotosFallidas) {
          mensaje += ` ${fotosFallidas} foto(s) no se subieron; puede adjuntarlas luego en Observaciones.`;
        }
        if (fallosStock || resp?.guia_repetida) {
          void this.alerta.warning({
            title: fallosStock ? 'Recepción con alertas de stock' : 'Recepción registrada: la guía ya se había recibido',
            message: mensaje,
          });
        } else {
          this.alerta.success({
            title: resp?.repetida ? 'Recepción ya registrada' : 'Recepción registrada',
            message: mensaje,
            timer: 2500,
          });
        }
        if (fotosFallidas && !fallosStock) {
          this.alerta.toast({
            type: 'warning',
            title: `${fotosFallidas} foto(s) no se subieron`,
          });
        }
        this.limpiarFormulario();
        this.cargarHistorial();
        this.cargarObservaciones();
        if ((resp?.observaciones ?? []).length) {
          this.pestana = 'observaciones';
        }
        this.cdr.markForCheck();
      },
      error: async (e) => {
        this.alerta.close();
        this.confirmando = false;
        this.cdr.markForCheck();
        const repetida = conflictoGuiaRepetida(e);
        if (repetida) {
          // 409 RECEPCION_GUIA_REPETIDA: el servidor no escribió nada. Se muestra la recepción previa.
          const previa = repetida.idPrevia
            ? `<br><br>Recepción anterior: <strong>#${repetida.idPrevia}</strong>` +
              (repetida.fecha ? ` del ${escapeHtmlAlerta(repetida.fecha)}` : '') +
              (repetida.almacen ? ` · ${escapeHtmlAlerta(repetida.almacen)}` : '') + '.'
            : '';
          const seguir = await this.alerta.confirmar({
            title: 'Esta guía ya se recibió',
            allowHtml: true,
            type: 'warning',
            message: escapeHtmlAlerta(repetida.mensaje) + previa,
            confirmText: 'Recibir de todos modos',
            cancelText: 'Volver',
          });
          if (seguir) this.enviarRecepcion(true);
          return;
        }
        // La recepción es todo o nada. Si la respuesta no llegó, el servidor pudo haberla
        // registrado: al reintentar con la misma clave no se duplica.
        this.errorConfirmar = `${mensajeDeError(e)} ${
          esErrorDeRed(e)
            ? 'Vuelva a confirmar: si ya se había registrado, no se duplicará.'
            : 'No se registró la recepción ni se movió el stock.'
        }`;
        this.cdr.markForCheck();
      },
    });
  }

  /** «Reintentar» de la banda: reenvía lo mismo (misma clave si nada cambió: nunca duplica). */
  reintentarConfirmar(): void {
    if (this.confirmando) return;
    this.enviarRecepcion(false);
  }

  private limpiarFormulario(): void {
    this.nroGuia = '';
    this.nroDocumento = '';
    this.observacionesCabecera = '';
    this.lineas = [];
    this.textoProducto = '';
    this.avisoGuia = null;
    this.errorConfirmar = '';
    this.enfocar();
  }

  async aprobar(obs: any): Promise<void> {
    const id = Number(obs?.id_observacion);
    if (!id || !this.tomarRevision(id)) return;
    const ok = await this.alerta.confirmar({
      title: '¿Dar visto bueno?',
      allowHtml: true,
      message: `Se ingresarán <strong>${escapeHtmlAlerta(String(obs.cantidad))}</strong> de <strong>${escapeHtmlAlerta(obs.producto)}</strong> al inventario.`,
      confirmText: 'Dar visto bueno',
    });
    if (!ok) {
      this.soltarRevision();
      return;
    }

    this.api.aprobar(id).pipe(finalize(() => this.soltarRevision())).subscribe({
      next: () => {
        this.alerta.toast({ type: 'success', title: 'Stock ingresado' });
        this.cargarObservaciones();
      },
      error: (e) => {
        this.alerta.error({ title: 'No se pudo dar el visto bueno', message: mensajeDeError(e) });
        // Otro usuario pudo revisarla antes: la lista muestra el estado real.
        this.cargarObservaciones();
      },
    });
  }

  async rechazar(obs: any): Promise<void> {
    const id = Number(obs?.id_observacion);
    if (!id || !this.tomarRevision(id)) return;
    const ok = await this.alerta.confirmarPeligro({
      verbo: 'Rechazar',
      objeto: 'observación',
      articulo: 'la',
      nombre: String(obs.producto ?? ''),
      mensaje: 'No entrará al inventario. Quedará en el historial.',
    });
    if (!ok) {
      this.soltarRevision();
      return;
    }

    this.api.rechazar(id, 'Rechazado en revisión').pipe(finalize(() => this.soltarRevision())).subscribe({
      next: () => {
        this.alerta.toast({ type: 'success', title: 'Observación rechazada' });
        this.cargarObservaciones();
      },
      error: (e) => {
        this.alerta.error({ title: 'No se pudo rechazar', message: mensajeDeError(e) });
        this.cargarObservaciones();
      },
    });
  }

  /** Una revisión a la vez: el segundo clic (o el otro botón) no hace nada mientras dure. */
  private tomarRevision(id: number): boolean {
    if (this.revisandoObs !== null) return false;
    this.revisandoObs = id;
    this.cdr.markForCheck();
    return true;
  }

  private soltarRevision(): void {
    this.revisandoObs = null;
    this.cdr.markForCheck();
  }

  private enfocar(): void {
    queueMicrotask(() => this.buscador()?.enfocar());
  }
}
