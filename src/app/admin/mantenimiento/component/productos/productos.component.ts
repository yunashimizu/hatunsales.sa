import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  OnDestroy,
  OnInit,
  inject,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, Subject, Subscription, catchError, concatMap, defer, finalize, from, map, of, takeUntil, tap, timeout } from 'rxjs';

import { OrdenMovilComponent, ColumnaOrdenable } from '../../../../shared/components/orden-movil/orden-movil.component';
import { PiePaginacionComponent } from '../../../../shared/components/pie-paginacion/pie-paginacion.component';
import { VisorImagenComponent } from '../../../../shared/components/visor-imagen/visor-imagen.component';
import { CountUpDirective } from '../../../../shared/ui/count-up.directive';
import { RevealDirective } from '../../../../shared/ui/reveal.directive';
import { AuthService } from '../../../../auth/service/auth.service';
import { AlertService } from '../../../../shared/services/alert.service';
import { exportarCsv, ColumnaCsv } from '../../../../shared/utils/exportar-csv';
import { EscritorFiltrosUrl, EsquemaFiltros, leerFiltros } from '../../../../shared/utils/filtros-url';
import { prepararImagen, partirEnLotes } from '../../../../shared/utils/imagen-cliente.util';
import {
  EstadoOrden, alternarOrden, ariaSort, guardarOrden, iconoOrden, leerOrdenGuardado, ordenarLista,
} from '../../../../shared/utils/orden-lista';
import {
  PaginaLocal, guardarFilasPorPagina, leerFilasPorPagina, paginar,
} from '../../../../shared/utils/paginacion-local';
import { urlImagenAncho } from '../../../../shared/utils/media-url.util';
import { codigoDeError, mensajeDeError } from '../../../service/api-base.service';
import { ProductoAdminService, ProductoFormulario } from '../../../service/producto-admin.service';
import { ProductoImagenService } from '../../../service/producto-imagen.service';
import { InventarioAdminService, StockPorAlmacen } from '../../../service/inventario-admin.service';
import { PuntoVentaService } from '../../../service/punto-venta.service';
import { UnidadMedidaService } from '../../../service/unidad-medida.service';
import { SelectorUnidadComponent } from '../../../../shared/components/selector-unidad/selector-unidad.component';
import { UnidadMedidaPipe } from '../../../../shared/ui/unidad-medida.pipe';
import { contienePalabras, normalizarBusqueda } from '../../../../shared/utils/texto-busqueda';
import { BandaErrorComponent } from '../../../../shared/components/banda-error/banda-error.component';
import { ComboBusquedaComponent } from '../../../../shared/components/combo-busqueda/combo-busqueda.component';
import { FilaParecido, ParecidosComponent } from '../../../../shared/components/parecidos/parecidos.component';
import { FICHA, FichaDirective, despedirFila, mostrarFila, trasDescartar } from '../../../../shared/ficha';
import { RecientesService } from '../../../../shared/services/recientes.service';
import { NotificationService } from '../../../../shared/services/notification.service';
import {
  Regla, ResultadoRegla, cuando, largoMaximo, numeroEntre, obligatorio, patron,
} from '../../../../shared/utils/campo-errores.util';
import { avisoCreado, modeloParaOtro } from '../../../../shared/utils/crear-otro.util';
import { Resaltado, quitarFila, reflejarFila, selectorFila } from '../../../../shared/utils/reflejo-lista.util';
import {
  buscarParecidos, codigoEnUso, limpiarNombre, nombreTieneContenido, skuEnUso,
} from '../../../../shared/utils/parecidos.util';
import {
  CampoPrecio, leerNumero, margenDe, porcentaje, precioParaMargen, recalcularPrecio, soles,
} from '../../../../shared/utils/precio-margen.util';
import { ClaseCatalogo25 } from '../../../template/facturacion-sunat/productos-sin-codigo/catalogo-sunat-25';
import { GestionService } from '../../service/gestion.service';
import { CatalogoService } from '../../../../store/service/catalogo.service';
import {
  MargenCategoria, SugerenciaSunat, copiaDeProducto, margenRecordado, sugerirCodigoSunat,
} from './productos-ficha.util';
import { EtiquetasProductoComponent } from './etiquetas/etiquetas-producto.component';
import {
  ImagenProducto, MejoraFotoResumen, OpcionCategoria, OpcionMarca, ProductoAdmin,
} from '../../../models/admin.models';
import {
  AvisoTamano, BandaFotos, MarcasFoto, avisoPorTamano, bandaDeAvisos, marcasDeFoto, situacionDeFoto, sufijoDeSubida,
  unirGaleria,
} from '../../../../shared/utils/mejora-foto.util';
import { AntesDespuesComponent } from './antes-despues/antes-despues.component';
import { CalidadFotosComponent } from './calidad-fotos/calidad-fotos.component';

/** Lo que se espera a saber cómo quedaron las fotos antes de seguir sin ese dato. */
const ESPERA_MEJORAS_MS = 5_000;

/** Foto elegida que aún no está en el servidor. */
export interface FotoPendiente {
  archivo: File;
  /** objectURL de la miniatura; se libera con URL.revokeObjectURL. */
  vista: string;
  /** Motivo por el que no se pudo subir (queda en la cola para reintentar). */
  error?: string;
  /** Aviso por tamaño medido en el navegador (foto chica); no impide subirla. */
  tamano?: AvisoTamano | null;
}

type FiltroEstado = '' | 'activos' | 'inactivos' | 'sin_stock' | 'sin_imagen';

/** Qué se guarda en la URL del listado: se puede copiar el enlace o recargar con F5. */
const ESQUEMA_URL: EsquemaFiltros = {
  q: { tipo: 'texto' },
  categoria: { tipo: 'numero', min: 1 },
  estado: { tipo: 'opcion', opciones: ['activos', 'inactivos', 'sin_stock', 'sin_imagen'], defecto: '' },
  pagina: { tipo: 'numero', defecto: 1, min: 1 },
};

/** Columnas del listado que se pueden ordenar. */
const COLUMNAS_ORDEN: ColumnaOrdenable[] = [
  { clave: 'nombre', titulo: 'Producto', tipo: 'texto' },
  { clave: 'categoria', titulo: 'Categoría', tipo: 'texto' },
  { clave: 'precio', titulo: 'Precio', tipo: 'numero' },
  { clave: 'stock', titulo: 'Stock', tipo: 'numero' },
  { clave: 'estado', titulo: 'Estado', tipo: 'texto' },
];

/** Ficha en blanco: precios y stock vacíos (no «0»), para que la regla de secciones sepa qué falta. */
const FORMULARIO_VACIO: ProductoFormulario = {
  nombre: '',
  descripcion: '',
  descripcion_corta: '',
  codigo_barras: '',
  sku: '',
  codigo_sunat: '',
  precio_compra: undefined,
  precio_venta: undefined,
  descuento: 0,
  unidad_medida: 'NIU',
  id_categoria: undefined,
  id_marca: undefined,
  estado: true,
  destacado: false,
  stock: undefined,
};

/** «Crear otro al guardar» conserva lo que se repite al cargar en serie. */
const CONSERVAR_AL_CREAR_OTRO: (keyof ProductoFormulario)[] = ['id_categoria', 'id_marca', 'unidad_medida'];

@Component({
  selector: 'app-productos',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule, FormsModule, VisorImagenComponent, CountUpDirective, RevealDirective,
    SelectorUnidadComponent, UnidadMedidaPipe, EtiquetasProductoComponent, PiePaginacionComponent, OrdenMovilComponent,
    FICHA, BandaErrorComponent, ComboBusquedaComponent, ParecidosComponent, AntesDespuesComponent,
    CalidadFotosComponent,
  ],
  templateUrl: './productos.component.html',
  styleUrl: './productos.component.css',
})
export class ProductosComponent implements OnInit, OnDestroy {

  productos: ProductoAdmin[] = [];
  categorias: OpcionCategoria[] = [];
  marcas: OpcionMarca[] = [];
  cargando = false;
  /** Mensaje de la última carga fallida de la lista (solo para mostrar el estado de error en pantalla). */
  errorCarga = '';
  /** URL abierta en el visor moderado (null = cerrado). */
  vistaImagen: string | null = null;
  urlsVista: string[] = [];
  miniaturasVista: string[] = [];
  piesVista: string[] = [];
  indiceVista = 0;

  // Los filtros son propiedades con setter: cambiarlos (a mano, con un chip o al limpiar) vuelve a la
  // página 1 y los deja en la URL.
  private filtroTexto = '';
  private filtroCat: number | '' = '';
  private filtroEst: FiltroEstado = '';

  get filtro(): string { return this.filtroTexto; }
  set filtro(valor: string) {
    if (valor === this.filtroTexto) return;
    this.filtroTexto = valor;
    this.alCambiarFiltros(true);
  }

  get filtroCategoria(): number | '' { return this.filtroCat; }
  set filtroCategoria(valor: number | '') {
    if (valor === this.filtroCat) return;
    this.filtroCat = valor;
    this.alCambiarFiltros(false);
  }

  get filtroEstado(): FiltroEstado { return this.filtroEst; }
  set filtroEstado(valor: FiltroEstado) {
    if (valor === this.filtroEst) return;
    this.filtroEst = valor;
    this.alCambiarFiltros(false);
  }

  /** Orden de la tabla; se recuerda mientras la pestaña siga abierta. */
  orden: EstadoOrden = leerOrdenGuardado('productos', COLUMNAS_ORDEN.map((c) => c.clave));
  readonly columnasOrden = COLUMNAS_ORDEN;
  pagina = 1;
  porPagina = leerFilasPorPagina();

  panelAbierto = false;
  editando: ProductoAdmin | null = null;
  formulario: ProductoFormulario = { ...FORMULARIO_VACIO };
  guardando = false;
  cargandoStock = false;
  errorStock = '';
  almacenes: { id_almacen: number; nombre: string; sucursal: string }[] = [];
  idAlmacenStock: number | null = null;
  stockActualEdicion = 0;
  /**
   * true solo cuando stockActualEdicion es el stock leído de ESTE producto en ESTE almacén.
   * Sin eso no se guarda: el ajuste se calcula contra este valor y nunca se asume 0.
   */
  stockVerificado = false;
  /** El producto no tiene fila de inventario en el almacén elegido (su stock ahí es 0). */
  sinStockRegistrado = false;
  /** Stock de este producto en todos los almacenes (una sola lectura al abrir la ficha). */
  stockPorAlmacen: StockPorAlmacen[] = [];
  private consultaStock?: Subscription;
  /** Productos cuyo estado se está cambiando desde la lista (evita el doble clic). */
  readonly cambiandoEstado = new Set<number>();

  /** Se está pidiendo un código interno al servidor (deshabilita «Generar código»). */
  generandoCodigo = false;
  /** Producto cuyas etiquetas están abiertas en el panel de impresión (null = cerrado). */
  etiquetasProducto: ProductoAdmin | null = null;

  imagenes: ImagenProducto[] = [];
  cargandoImagenes = false;
  subiendo = false;
  zonaActiva = false;
  indiceArrastrado: number | null = null;

  /**
   * Fotos elegidas que todavía no están en el servidor. En «Nuevo producto» esperan a que se cree
   * el producto; si la subida falla, siguen aquí (con `error`) para reintentar sin duplicar nada.
   * La primera es la principal. `vista` es un objectURL que hay que liberar al quitarla.
   */
  fotosPendientes: FotoPendiente[] = [];
  /** Comprimiendo/validando las fotos recién elegidas. */
  preparandoFotos = false;
  /** Avance de la subida en lotes: «Subiendo 2 de 5…». null cuando no se está subiendo. */
  progresoSubida: { desde: number; hasta: number; total: number } | null = null;
  /** Imagen de la galería cuyo archivo se está cambiando. */
  reemplazandoId: number | null = null;
  indiceFotoArrastrada: number | null = null;
  private destruido = false;

  /* Mejora automática de fotos. Todo queda vacío si el servidor no la ofrece: la pantalla se ve como siempre. */
  mejoras = new Map<number, MejoraFotoResumen>();
  marcasFotos = new Map<number, MarcasFoto>();
  /** Foto abierta en el panel «Antes y después» (null = cerrado). */
  comparando: number | null = null;
  cambiandoVersion = false;
  private pedidoMejoras = 0;
  private memoBanda?: { imagenes: ImagenProducto[]; mejoras: Map<number, MejoraFotoResumen>; banda: BandaFotos | null };

  /** Fila que acaba de guardarse: se resalta en oro unos segundos (V2). */
  readonly resaltado = new Resaltado(() => this.cdr.markForCheck());
  /** La ficha abierta (foco, Esc, guardia de cambios, errores por campo, guardado, «Crear otro»). */
  readonly ficha = viewChild(FichaDirective);

  /** Margen % ligado a costo y precio (2.6). Vive fuera de `formulario`: es un dato derivado, no se guarda. */
  margenFicha: number | null = null;
  /** Redondear el precio calculado a S/ 0,10 (hacia arriba). */
  redondeo10 = false;
  /** Margen recordado de la categoría elegida (o null). */
  margenCategoria: number | null = null;
  /** Panel «Parecidos» (2.4). */
  parecidos: FilaParecido[] = [];
  private relojParecidos: ReturnType<typeof setTimeout> | null = null;
  /** Código SUNAT sugerido (2.5): null = no se ha pedido. */
  sugerenciaSunat: (SugerenciaSunat & { manual: boolean }) | null = null;
  cargandoSunat = false;
  private clasesSunat: ClaseCatalogo25[] | null = null;
  /** SKU sugerido por el servidor (2.8); null si la ruta no existe todavía o falló. */
  skuSugerido: string | null = null;
  private pedidoSku = 0;
  creandoCategoria = false;
  creandoMarca = false;
  /** Recién creado y la ficha sigue abierta para subir fotos: el foco va a la zona de fotos. */
  recienCreado = false;

  private readonly destruir$ = new Subject<void>();
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly urlFiltros = new EscritorFiltrosUrl(this.router, this.route, ESQUEMA_URL);
  private memoFiltrados?: {
    productos: ProductoAdmin[]; texto: string; categoria: number | ''; estado: FiltroEstado;
    orden: EstadoOrden; resultado: ProductoAdmin[];
  };
  private memoPagina?: { lista: ProductoAdmin[]; pagina: number; porPagina: number; resultado: PaginaLocal<ProductoAdmin> };

  constructor(
    private readonly service: ProductoAdminService,
    private readonly imagenService: ProductoImagenService,
    private readonly inventario: InventarioAdminService,
    private readonly alerta: AlertService,
    private readonly auth: AuthService,
    private readonly puntoVenta: PuntoVentaService,
    private readonly unidadesMedida: UnidadMedidaService,
  ) {}

  private readonly gestion = inject(GestionService);
  private readonly catalogoTienda = inject(CatalogoService);
  private readonly recientes = inject(RecientesService);
  private readonly ns = inject(NotificationService);

  /* ── Reglas de la ficha (error junto a cada campo, ver appCampo) ─────────────────────────── */

  readonly reglasNombre: Regla[] = [
    obligatorio('Ingrese el nombre del producto.'),
    (v: unknown) => (nombreTieneContenido(String(v ?? '')) ? null : 'El nombre debe tener letras o números.'),
    largoMaximo(200),
  ];
  readonly reglasSku: Regla[] = [
    largoMaximo(60),
    (v: unknown) => {
      const otro = skuEnUso(String(v ?? ''), this.productos, this.editando?.id_producto);
      return otro ? `Ese SKU ya lo usa «${otro.nombre}».` : null;
    },
  ];
  readonly reglasBarras: Regla[] = [
    largoMaximo(60),
    (v: unknown) => {
      const otro = codigoEnUso(String(v ?? ''), this.productos, this.editando?.id_producto);
      return otro ? `Ese código de barras ya lo usa «${otro.nombre}».` : null;
    },
  ];
  readonly reglasSunat: Regla[] = [patron(/^\d{8}$/, 'El código SUNAT lleva 8 dígitos.')];
  readonly reglasCompra: Regla[] = [numeroEntre(0, 99_999_999.99, 'El precio de compra no puede ser negativo.')];
  readonly reglasMargen: Regla[] = [numeroEntre(-99, 99.9, 'Use un margen entre −99 % y 99,9 %.')];
  readonly reglasVenta: Regla[] = [
    Object.defineProperty(
      ((v: unknown): ResultadoRegla => (leerNumero(v) > 0 || (typeof v === 'number' && v > 0) ? null : this.textoFaltaPrecio(v))) as Regla,
      'obligatoria', { value: true },
    ),
  ];
  readonly reglasDescuento: Regla[] = [
    numeroEntre(0, 99_999_999.99, 'El descuento no puede ser negativo.'),
    (v: unknown) => {
      const d = leerNumero(v);
      const p = leerNumero(this.formulario.precio_venta);
      return d > 0 && p > 0 && d >= p ? 'El descuento no puede igualar ni pasar el precio de venta.' : null;
    },
  ];
  readonly reglasUnidad: Regla[] = [
    obligatorio('Elija la unidad de medida.'),
    (v: unknown) => {
      const u = this.unidadesMedida.resolver(String(v ?? ''));
      return u.estado === 'invalida' ? `La unidad «${u.original}» no es válida: elija una de la lista.` : null;
    },
  ];
  readonly reglasStock: Regla[] = [
    numeroEntre(0, 999_999_999, 'El stock no puede ser negativo.'),
    (v: unknown) => (leerNumero(v) % 1 ? 'El stock va en unidades enteras.' : null),
    cuando(() => !!this.editando, () => (this.stockVerificado ? null : this.errorStock || 'Espere a que cargue el stock del almacén.')),
  ];

  /** «Ingrese el precio de venta» y, si se puede, a cuánto saldría con el margen de la categoría. */
  private textoFaltaPrecio(v: unknown): string {
    const vacio = v === null || v === undefined || String(v).trim() === '';
    const base = vacio ? 'Ingrese el precio de venta.' : 'El precio de venta debe ser mayor a cero.';
    const m = this.margenCategoria;
    const precio = m !== null ? precioParaMargen(this.formulario.precio_compra, m, this.formulario.descuento) : null;
    return precio !== null ? `${base} Con el margen de la categoría (${porcentaje(m!)}) sería ${soles(precio)}.` : base;
  }

  /* ── Combos de categoría y marca ────────────────────────────────────────────────────────── */

  readonly nombreDe = (x: { nombre: string }) => x.nombre;
  readonly idCategoriaDe = (c: OpcionCategoria) => c.id_categoria;
  readonly idMarcaDe = (m: OpcionMarca) => m.id_marca;

  /* ── «Calidad de fotos» (las ya subidas): solo administrador, como en el servidor ──────── */

  calidadAbierta = false;

  get puedeVerCalidad(): boolean {
    return this.auth.puedeVer?.(['admin']) ?? false; // `?.`: hay dobles de prueba sin ese método
  }

  abrirCalidadFotos(abrir = true): void {
    this.calidadAbierta = abrir;
    this.cdr.markForCheck();
  }

  /** Cambiaron fotos publicadas: se vuelve a leer la lista y el catálogo del POS. */
  recargarTrasCalidad(): void {
    this.puntoVenta.invalidarCatalogo();
    this.cargar();
  }

  /** Desde una foto de ejemplo: se cierra el panel y se abre la ficha de su producto. */
  abrirProductoDeCalidad(idProducto: number): void {
    if (!this.productos.some((p) => Number(p.id_producto) === Number(idProducto))) {
      this.ns.advertencia('Ese producto no está en la lista: pulse «Actualizar».');
      return;
    }
    this.abrirCalidadFotos(false);
    this.abrirPorId(idProducto);
  }

  /** false = rol consulta (solo lectura). */
  get puedeEditar(): boolean {
    return this.auth.puedeEditarCatalogo();
  }

  ngOnInit(): void {
    // La URL manda antes de la primera carga: un enlace con filtros abre ya filtrado. Después, si la
    // ruta cambia desde fuera (menú o paleta hacia /productos limpio), los filtros se vacían.
    this.route.queryParamMap.pipe(takeUntil(this.destruir$)).subscribe(() => this.aplicarFiltrosDeUrl());
    this.cargar();
    this.cargarCatalogos();
    this.inventario.almacenes().pipe(
      catchError(() => of([])),
      takeUntil(this.destruir$),
    ).subscribe((almacenes) => {
      this.almacenes = almacenes;
      if (!this.idAlmacenStock) this.idAlmacenStock = almacenes[0]?.id_almacen ?? null;
      // Si la ficha se abrió antes de que llegaran los almacenes, recién ahora se puede leer su stock.
      if (this.panelAbierto && this.editando && !this.stockVerificado && !this.cargandoStock) {
        this.cargarStockEdicion();
      }
      this.cdr.markForCheck();
    });
  }

  ngOnDestroy(): void {
    this.urlFiltros.cancelar();
    this.destruido = true;
    this.liberarFotosPendientes();
    this.resaltado.destruir();
    if (this.relojParecidos) clearTimeout(this.relojParecidos);
    this.destruir$.next();
    this.destruir$.complete();
  }

  // ── Datos ────────────────────────────────────────────────────

  cargar(): void {
    this.cargando = true;
    this.errorCarga = '';
    this.cdr.markForCheck();

    this.service.listar().pipe(takeUntil(this.destruir$)).subscribe({
      next: (productos) => {
        this.cargando = false;
        this.productos = productos;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.cargando = false;
        // Banda en la página con «Reintentar» (regla de avisos V3): sin ventana ni toast.
        this.errorCarga = mensajeDeError(error, 'Revise la conexión e intente de nuevo.');
        this.cdr.markForCheck();
      },
    });
  }

  private cargarCatalogos(): void {
    this.service.categorias().pipe(takeUntil(this.destruir$))
      .subscribe({
        next: (lista) => {
          this.categorias = lista;
          this.cdr.markForCheck();
        },
        error: () => {
          this.categorias = [];
          this.cdr.markForCheck();
        },
      });

    this.cargarMarcas();
  }

  /** Recarga marcas activas; si el producto tiene una inactiva, la conserva en el select. */
  private cargarMarcas(marcaActual?: { id_marca?: number; nombre?: string }): void {
    this.service.marcas().pipe(takeUntil(this.destruir$)).subscribe({
      next: (lista) => {
        this.marcas = [...lista];
        const id = marcaActual?.id_marca ? Number(marcaActual.id_marca) : 0;
        if (id && !this.marcas.some((m) => Number(m.id_marca) === id)) {
          this.marcas = [
            ...this.marcas,
            {
              id_marca: id,
              nombre: `${marcaActual?.nombre?.trim() || 'Marca'} (inactiva)`,
            },
          ];
        }
        this.cdr.markForCheck();
      },
      error: () => {
        if (!this.marcas.length) this.marcas = [];
        this.cdr.markForCheck();
      },
    });
  }

  /** Productos que cumplen los filtros, ya ordenados. Se recalcula solo cuando algo cambió. */
  get productosFiltrados(): ProductoAdmin[] {
    const m = this.memoFiltrados;
    if (m && m.productos === this.productos && m.texto === this.filtroTexto && m.categoria === this.filtroCat
      && m.estado === this.filtroEst && m.orden === this.orden) {
      return m.resultado;
    }
    const texto = normalizarBusqueda(this.filtroTexto);

    const filtrados = this.productos.filter((p) => {
      if (texto) {
        const buscable = normalizarBusqueda(`${p.nombre} ${p.sku} ${p.codigo_barras} ${p.categoria} ${p.marca}`);
        if (!contienePalabras(buscable, texto)) return false;
      }

      if (this.filtroCat !== '' && p.id_categoria !== Number(this.filtroCat)) return false;

      switch (this.filtroEst) {
        case 'activos': return p.estado;
        case 'inactivos': return !p.estado;
        case 'sin_stock': return Number(p.stock_total) <= 0;
        case 'sin_imagen': return Number(p.total_imagenes) === 0;
        default: return true;
      }
    });

    const resultado = this.orden.clave
      ? ordenarLista(filtrados, (p) => this.valorDeOrden(p, this.orden.clave!), this.orden.dir)
      : filtrados;
    this.memoFiltrados = {
      productos: this.productos, texto: this.filtroTexto, categoria: this.filtroCat, estado: this.filtroEst,
      orden: this.orden, resultado,
    };
    return resultado;
  }

  private valorDeOrden(p: ProductoAdmin, clave: string): unknown {
    switch (clave) {
      case 'nombre': return p.nombre;
      case 'categoria': return p.categoria;
      case 'precio': return this.precioFinal(p);
      case 'stock': return Number(p.stock_total);
      case 'estado': return p.estado ? 'Activo' : 'Inactivo';
      default: return null;
    }
  }

  /** La página de la tabla: orden → filtro → paginación. */
  get paginaProductos(): PaginaLocal<ProductoAdmin> {
    const lista = this.productosFiltrados;
    const m = this.memoPagina;
    if (m && m.lista === lista && m.pagina === this.pagina && m.porPagina === this.porPagina) return m.resultado;
    const resultado = paginar(lista, this.pagina, this.porPagina);
    this.memoPagina = { lista, pagina: this.pagina, porPagina: this.porPagina, resultado };
    return resultado;
  }

  // ── Orden, páginas, CSV y URL del listado ────────────────────

  ordenar(clave: string): void {
    this.fijarOrden(alternarOrden(this.orden, clave));
  }

  fijarOrden(orden: EstadoOrden): void {
    this.orden = orden;
    guardarOrden('productos', orden);
    this.pagina = 1;
    this.escribirUrl(false);
  }

  ariaSort(clave: string): 'ascending' | 'descending' | 'none' { return ariaSort(this.orden, clave); }
  iconoOrden(clave: string): string { return iconoOrden(this.orden, clave); }

  irAPagina(pagina: number): void {
    this.pagina = pagina;
    this.escribirUrl(false);
  }

  cambiarFilasPorPagina(porPagina: number): void {
    this.porPagina = porPagina;
    guardarFilasPorPagina(porPagina);
    this.pagina = 1;
    this.escribirUrl(false);
  }

  limpiarFiltros(): void {
    this.filtroTexto = '';
    this.filtroCat = '';
    this.filtroEst = '';
    this.alCambiarFiltros(false);
  }

  /** Descarga la lista filtrada y ordenada completa (no solo la página que se ve). */
  exportarCsv(): void {
    const filas = this.productosFiltrados;
    if (!filas.length) return;
    const columnas: ColumnaCsv<ProductoAdmin>[] = [
      { titulo: 'Producto', valor: (p) => p.nombre },
      { titulo: 'SKU', valor: (p) => p.sku },
      { titulo: 'Código de barras', valor: (p) => p.codigo_barras },
      { titulo: 'Categoría', valor: (p) => p.categoria },
      { titulo: 'Marca', valor: (p) => p.marca },
      { titulo: 'Unidad', valor: (p) => p.unidad_medida },
      { titulo: 'Precio de compra', valor: (p) => Number(p.precio_compra) || 0 },
      { titulo: 'Precio de venta', valor: (p) => Number(p.precio_venta) || 0 },
      { titulo: 'Descuento', valor: (p) => Number(p.descuento) || 0 },
      { titulo: 'Precio final', valor: (p) => this.precioFinal(p) },
      { titulo: 'Stock', valor: (p) => Number(p.stock_total) || 0 },
      { titulo: 'Estado', valor: (p) => (p.estado ? 'Activo' : 'Inactivo') },
      { titulo: 'Destacado', valor: (p) => (p.destacado ? 'Sí' : 'No') },
      { titulo: 'Fotos', valor: (p) => Number(p.total_imagenes) || 0 },
      { titulo: 'Código SUNAT', valor: (p) => p.codigo_sunat },
    ];
    const total = exportarCsv('productos', columnas, filas);
    this.alerta.toast({ type: 'success', title: `CSV descargado: ${total} ${total === 1 ? 'fila' : 'filas'}` });
  }

  private alCambiarFiltros(teclando: boolean): void {
    this.pagina = 1;
    this.escribirUrl(teclando);
  }

  private escribirUrl(retardar: boolean): void {
    this.urlFiltros.escribir({
      q: this.filtroTexto,
      categoria: this.filtroCat === '' ? null : this.filtroCat,
      estado: this.filtroEst,
      pagina: this.pagina,
    }, { retardar });
  }

  /** Lleva a pantalla lo que dice la URL (sin volver a escribirla). */
  private aplicarFiltrosDeUrl(): void {
    if (this.urlFiltros.ocupado) return; // es el eco de lo que acabamos de escribir
    const f = leerFiltros(this.route, ESQUEMA_URL);
    this.filtroTexto = String(f['q'] ?? '');
    this.filtroCat = typeof f['categoria'] === 'number' ? f['categoria'] : '';
    this.filtroEst = String(f['estado'] ?? '') as FiltroEstado;
    this.pagina = Number(f['pagina']) || 1;
    this.cdr.markForCheck();
  }

  /** Hay algún filtro aplicado (para mostrar «Limpiar»). */
  get hayFiltros(): boolean {
    return !!this.filtroTexto.trim() || this.filtroCat !== '' || this.filtroEst !== '';
  }

  get totalActivos(): number {
    return this.productos.filter((p) => p.estado).length;
  }

  get totalInactivos(): number {
    return this.productos.filter((p) => !p.estado).length;
  }

  get totalDestacados(): number {
    return this.productos.filter((p) => p.destacado).length;
  }

  get totalSinImagen(): number {
    return this.productos.filter((p) => Number(p.total_imagenes) === 0).length;
  }

  get totalSinStock(): number {
    return this.productos.filter((p) => Number(p.stock_total) <= 0).length;
  }

  // ── Formulario ───────────────────────────────────────────────

  /** «Nuevo producto»: si hay otra ficha con cambios, pregunta antes (≥ 1200 px la lista sigue a la vista). */
  abrirNuevo(): void {
    if (!this.puedeEditar) return;
    trasDescartar(this.ficha(), () => this.prepararAlta({ ...FORMULARIO_VACIO }));
  }

  /** «Duplicar» (2.7): ficha nueva con lo del producto, sin SKU, sin código de barras, sin stock ni fotos. */
  duplicar(producto: ProductoAdmin): void {
    if (!this.puedeEditar) return;
    trasDescartar(this.ficha(), () => {
      this.prepararAlta(copiaDeProducto(producto) as ProductoFormulario);
      this.margenFicha = margenDe(this.formulario.precio_compra, this.formulario.precio_venta, this.formulario.descuento);
      this.recalcularParecidos(true);
      this.pedirSkuSugerido();
    });
  }

  private prepararAlta(formulario: ProductoFormulario): void {
    this.consultaStock?.unsubscribe();
    this.editando = null;
    this.formulario = formulario;
    this.idAlmacenStock = this.almacenes[0]?.id_almacen ?? null;
    this.stockActualEdicion = 0;
    this.stockVerificado = false;
    this.sinStockRegistrado = false;
    this.stockPorAlmacen = [];
    this.cargandoStock = false;
    this.errorStock = '';
    this.imagenes = [];
    this.liberarFotosPendientes();
    this.reiniciarAyudas();
    this.margenCategoria = margenRecordado(this.recientes.listar('margen_categoria'), formulario.id_categoria);
    this.panelAbierto = true;
    this.cargarMarcas();
    this.cargarCatalogoSunat();
    this.cdr.markForCheck();
  }

  abrirEdicion(producto: ProductoAdmin): void {
    trasDescartar(this.ficha(), () => this.prepararEdicion(producto));
  }

  /** Abre por id (botón «Abrir» del panel «Parecidos»). */
  abrirPorId(id: number): void {
    const p = this.productos.find((x) => Number(x.id_producto) === Number(id));
    if (p) this.abrirEdicion(p);
  }

  private prepararEdicion(producto: ProductoAdmin): void {
    this.liberarFotosPendientes();
    this.editando = producto;
    this.formulario = {
      nombre: producto.nombre,
      descripcion: producto.descripcion,
      descripcion_corta: producto.descripcion_corta,
      codigo_barras: producto.codigo_barras,
      sku: producto.sku,
      codigo_sunat: producto.codigo_sunat ?? '',
      precio_compra: Number(producto.precio_compra),
      precio_venta: Number(producto.precio_venta),
      descuento: Number(producto.descuento),
      unidad_medida: producto.unidad_medida || 'NIU',
      id_categoria: producto.id_categoria,
      id_marca: producto.id_marca,
      estado: producto.estado,
      destacado: producto.destacado,
      stock: Number(producto.stock_total) || 0,
    };
    this.idAlmacenStock = this.almacenes[0]?.id_almacen ?? null;
    this.stockActualEdicion = Number(producto.stock_total) || 0;
    this.errorStock = '';
    this.reiniciarAyudas();
    this.margenFicha = margenDe(producto.precio_compra, producto.precio_venta, producto.descuento);
    this.margenCategoria = margenRecordado(this.recientes.listar('margen_categoria'), producto.id_categoria);
    this.panelAbierto = true;
    this.cargarMarcas({ id_marca: producto.id_marca, nombre: producto.marca });
    this.cargarImagenes(producto.id_producto);
    this.cargarStockEdicion();
    this.cargarCatalogoSunat();
    this.cdr.markForCheck();
  }

  private reiniciarAyudas(): void {
    this.margenFicha = null;
    this.parecidos = [];
    this.sugerenciaSunat = null;
    this.skuSugerido = null;
    this.pedidoSku++;
    this.recienCreado = false;
    this.reiniciarMejoras();
  }

  /**
   * Lee de una vez el stock de ESTE producto en todos los almacenes (`/inventario/stock-producto`).
   * Cambiar de almacén después no pide nada: solo elige la fila (`aplicarAlmacenStock`). Antes se
   * pedían las 200 primeras filas del almacén y, si el producto no estaba entre ellas, se mostraba 0:
   * al guardar, el ajuste se calculaba contra 0 y dejaba mal el stock.
   */
  private cargarStockEdicion(): void {
    this.consultaStock?.unsubscribe();
    this.stockVerificado = false;
    this.sinStockRegistrado = false;
    this.stockPorAlmacen = [];
    if (!this.idAlmacenStock || !this.editando) {
      this.cargandoStock = false;
      this.errorStock = this.almacenes.length ? '' : 'No hay almacenes disponibles.';
      return;
    }
    const idProducto = Number(this.editando.id_producto);
    this.cargandoStock = true;
    this.errorStock = '';
    this.cdr.markForCheck();
    this.consultaStock = this.inventario.stockPorProducto(idProducto).pipe(
      takeUntil(this.destruir$),
    ).subscribe({
      next: (filas) => {
        this.cargandoStock = false;
        this.stockPorAlmacen = Array.isArray(filas) ? filas : [];
        // Se aplica el almacén elegido AHORA (pudo cambiar mientras la lectura estaba en vuelo).
        this.aplicarAlmacenStock(this.idAlmacenStock);
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.cargandoStock = false;
        this.errorStock = mensajeDeError(error, 'No se pudo consultar el stock del almacén');
        this.cdr.markForCheck();
      },
    });
  }

  /** Toma de `stockPorAlmacen` el stock del almacén elegido; si no viene, el stock real se desconoce. */
  private aplicarAlmacenStock(idAlmacen: number | null): void {
    const fila = this.stockPorAlmacen.find((item) => Number(item.id_almacen) === Number(idAlmacen));
    if (!fila) {
      this.errorStock = 'No se pudo leer el stock de este producto en el almacén. Recargue la página e intente de nuevo.';
      this.stockVerificado = false;
      this.sinStockRegistrado = false;
      return;
    }
    this.errorStock = '';
    // Sin fila de inventario, el producto nunca tuvo stock ahí: su stock en ese almacén es 0 de verdad.
    this.sinStockRegistrado = !fila.registrado;
    this.stockActualEdicion = Number(fila.stock) || 0;
    const sinCambios = !this.ficha()?.hayCambios();
    this.formulario.stock = this.stockActualEdicion;
    this.stockVerificado = true;
    // El stock leído no es un cambio del usuario: si aún no escribió nada, la ficha vuelve a tomar su huella.
    if (sinCambios) this.formulario = { ...this.formulario };
  }

  /** Cambiar de almacén no pide nada al servidor: el stock de todos ya está en memoria. */
  cambiarAlmacenStock(id: number | string): void {
    const almacen = Number(id);
    if (!Number.isInteger(almacen) || almacen <= 0 || almacen === this.idAlmacenStock || !this.editando) return;
    this.idAlmacenStock = almacen;
    if (this.stockPorAlmacen.length) {
      this.aplicarAlmacenStock(almacen);
    } else if (!this.cargandoStock) {
      // La lectura anterior falló o nunca llegó: no hay nada en memoria, se reintenta.
      this.cargarStockEdicion();
    }
  }

  /** Pide al servidor un código EAN-13 interno y lo deja en el campo de barras (solo si está vacío). */
  generarCodigoInterno(): void {
    if (this.generandoCodigo || String(this.formulario.codigo_barras ?? '').trim()) return;
    this.generandoCodigo = true;
    this.cdr.markForCheck();
    this.service.generarCodigoInterno().pipe(
      finalize(() => {
        this.generandoCodigo = false;
        this.cdr.markForCheck();
      }),
      takeUntil(this.destruir$),
    ).subscribe({
      next: ({ codigo }) => {
        // El usuario pudo escribir o escanear algo mientras tanto: no se lo pisamos.
        if (!String(this.formulario.codigo_barras ?? '').trim()) this.formulario.codigo_barras = codigo;
      },
      error: (error) => this.alerta.error({
        title: 'No se pudo generar el código',
        message: mensajeDeError(error),
      }),
    });
  }

  abrirEtiquetas(producto: ProductoAdmin): void {
    this.etiquetasProducto = producto;
    this.cdr.markForCheck();
  }

  cerrarEtiquetas(): void {
    this.etiquetasProducto = null;
    this.cdr.markForCheck();
  }

  /** Velo o ✕: la ficha pregunta si hay cambios sin guardar (Esc lo atiende la propia ficha). */
  cancelar(): void {
    const ficha = this.ficha();
    if (ficha) void ficha.pedirCierre();
    else this.cerrarPanel();
  }

  cerrarPanel(): void {
    if (this.guardando || this.subiendo || this.reemplazandoId !== null) return;
    this.consultaStock?.unsubscribe();
    this.cargandoStock = false;
    this.stockPorAlmacen = [];
    this.panelAbierto = false;
    this.editando = null;
    this.imagenes = [];
    this.liberarFotosPendientes();
    this.reiniciarAyudas();
    this.cdr.markForCheck();
  }

  /** Enter o «Crear producto» / «Guardar producto»: valida junto a cada campo y guarda sin recargar la lista. */
  guardar(): void {
    if (!this.puedeEditar) return;
    const ficha = this.ficha();
    if (!ficha) return;
    if (this.preparandoFotos) {
      this.alerta.toast({ type: 'warning', title: 'Espere a que terminen de prepararse las fotos' });
      return;
    }
    this.formulario.nombre = limpiarNombre(this.formulario.nombre);
    if (!ficha.validar()) return;

    const unidad = this.unidadesMedida.resolver(this.formulario.unidad_medida);
    // Cadena vacía = quitar el código (el servidor lo deja en null).
    const codigoSunat = String(this.formulario.codigo_sunat ?? '').trim();
    const datos: ProductoFormulario = {
      ...this.formulario,
      nombre: limpiarNombre(this.formulario.nombre),
      codigo_sunat: codigoSunat,
      unidad_medida: unidad.codigo,
      codigo_barras: this.formulario.codigo_barras?.trim() || undefined,
      sku: this.formulario.sku?.trim() || undefined,
      precio_compra: Number(this.formulario.precio_compra) || 0,
      precio_venta: Number(this.formulario.precio_venta) || 0,
      descuento: Number(this.formulario.descuento) || 0,
      id_categoria: this.formulario.id_categoria ? Number(this.formulario.id_categoria) : undefined,
      id_marca: this.formulario.id_marca ? Number(this.formulario.id_marca) : undefined,
    };

    // El stock inicial solo se fija al crear; al editar, un cambio de stock viaja en el mismo PUT
    // como `ajuste_stock` y el servidor lo aplica junto con los demás campos, todo o nada.
    const editando = this.editando;
    if (editando) {
      delete datos.stock;
      const stockNuevo = Math.trunc(Number(this.formulario.stock));
      if (this.idAlmacenStock && Number.isFinite(stockNuevo) && stockNuevo !== this.stockActualEdicion) {
        datos.ajuste_stock = {
          id_almacen: this.idAlmacenStock,
          stock_nuevo: stockNuevo,
          stock_anterior: this.stockActualEdicion,
        };
      }
    } else {
      datos.stock = Math.max(0, Math.trunc(Number(this.formulario.stock) || 0));
    }

    ficha.enviar(
      () => (editando ? this.service.actualizar(editando.id_producto, datos) : this.service.crear(datos)),
      {
        motivo: (error) => {
          if (codigoDeError(error) === 'STOCK_DESACTUALIZADO') {
            // Alguien movió el stock mientras se editaba: el servidor no escribió nada. Se vuelve a leer
            // el stock real para que el usuario decida con el dato nuevo.
            this.cargarStockEdicion();
            return `${mensajeDeError(error)} Se volvió a leer el stock del almacén: revise la cantidad y guarde otra vez.`;
          }
          return mensajeDeError(error, 'Intente de nuevo en unos segundos.');
        },
        exito: (producto) => this.trasGuardar(producto, datos, !editando, ficha),
      },
    );
  }

  private trasGuardar(producto: ProductoAdmin, datos: ProductoFormulario, esNuevo: boolean, ficha: FichaDirective): void {
    // El producto ya quedó guardado: el catálogo del POS (caché de 3 min) debe recargarse.
    this.puntoVenta.invalidarCatalogo();
    this.recordarMargen(datos);
    const id = Number(producto?.id_producto);
    if (!id) {
      // Servidor antiguo que no devuelve la fila: única vez en que se pide la lista entera.
      this.cerrarPanel();
      this.cargar();
      this.alerta.toast({ type: 'success', title: esNuevo ? 'Producto creado' : 'Cambios guardados' });
      return;
    }
    const fila = { ...producto, id_producto: id };
    this.reflejarEnLista(fila);
    this.asegurarVisibleEnLista(id);
    this.resaltado.marcar(id);
    this.cdr.markForCheck();

    const crearOtro = esNuevo && ficha.crearOtro();
    if (esNuevo && this.fotosPendientes.length) {
      // Con fotos en cola el guardado sigue hasta que termine la subida (bloquea cerrar y reintentar «Crear»).
      this.guardando = true;
      this.subirFotosPendientes(fila, { alCrear: true, sinStock: datos.stock === 0, crearOtro });
      return;
    }
    if (crearOtro) {
      this.prepararOtro(fila, ficha);
      if (datos.stock === 0) this.alerta.toast({ type: 'info', title: 'Creado sin stock: no se podrá vender hasta ingresar stock' });
      return;
    }
    if (esNuevo && datos.stock === 0) {
      this.alerta.toast({ type: 'info', title: 'Creado sin stock: no se podrá vender hasta ingresar stock' });
    } else {
      this.alerta.toast({
        type: 'success',
        title: esNuevo ? 'Producto creado' : datos.ajuste_stock ? 'Cambios y stock guardados' : 'Cambios guardados',
      });
    }
    if (esNuevo) {
      // Tras crearlo se queda abierto en modo edición para subir las fotos, que es lo que sigue casi siempre.
      this.editando = fila;
      this.recienCreado = true;
      this.formulario = { ...this.formulario, stock: datos.stock };
      this.parecidos = [];
      this.cargarImagenes(id);
      this.cargarStockEdicion();
      mostrarFila(selectorFila(id));
    } else {
      this.cerrarPanel();
    }
  }

  /** «Crear otro al guardar»: ficha nueva que conserva categoría, marca y unidad. */
  private prepararOtro(creado: ProductoAdmin, ficha: FichaDirective): void {
    this.formulario = modeloParaOtro(this.formulario, { ...FORMULARIO_VACIO }, CONSERVAR_AL_CREAR_OTRO);
    this.editando = null;
    this.imagenes = [];
    this.liberarFotosPendientes();
    this.reiniciarAyudas();
    this.margenCategoria = margenRecordado(this.recientes.listar('margen_categoria'), this.formulario.id_categoria);
    this.margenFicha = this.margenCategoria;
    this.pedirSkuSugerido();
    ficha.avisarCreado(avisoCreado(creado.nombre, 'el siguiente producto'));
    mostrarFila(selectorFila(creado.id_producto));
    this.cdr.markForCheck();
  }

  /** Recuerda el margen con que se guardó, para proponerlo la próxima vez en esa categoría (2.6). */
  private recordarMargen(datos: ProductoFormulario): void {
    const m = margenDe(datos.precio_compra, datos.precio_venta, datos.descuento);
    if (!datos.id_categoria || m === null || m <= -99 || m >= 100) return;
    this.recientes.agregar<MargenCategoria>('margen_categoria', { id: Number(datos.id_categoria), margen: m }, (x) => x.id, 60);
  }

  /* ── Ayudas de la ficha: margen ↔ precio, parecidos, SUNAT, SKU, crear categoría o marca ──── */

  /** El usuario tocó costo, margen, precio, descuento o el redondeo: se recalcula el campo que corresponde. */
  alCambiarPrecio(campo: CampoPrecio): void {
    const f = this.formulario;
    const antes = { costo: f.precio_compra ?? null, margen: this.margenFicha, precio: f.precio_venta ?? null, descuento: f.descuento ?? null };
    const r = recalcularPrecio(campo, antes, this.redondeo10);
    if (campo !== 'precio' && r.precio !== null && r.precio !== leerNumero(f.precio_venta)) f.precio_venta = r.precio;
    if (campo !== 'margen' && campo !== 'redondeo' && r.margen !== this.margenFicha && r.margen !== null) this.margenFicha = r.margen;
    this.cdr.markForCheck();
  }

  /** Nombre, SKU o código cambiaron: «Parecidos» se recalcula tras una pausa breve. */
  alEscribirIdentidad(): void {
    if (this.relojParecidos) clearTimeout(this.relojParecidos);
    this.relojParecidos = setTimeout(() => {
      this.relojParecidos = null;
      this.recalcularParecidos(false);
      this.cdr.markForCheck();
    }, 200);
  }

  /** Al salir del nombre: sin espacios de sobra (el slug de la tienda sale de aquí). */
  alSalirNombre(): void {
    const limpio = limpiarNombre(this.formulario.nombre);
    if (limpio !== this.formulario.nombre) this.formulario.nombre = limpio;
  }

  private recalcularParecidos(_inmediato: boolean): void {
    if (!this.panelAbierto) return;
    const lista = buscarParecidos(
      {
        nombre: this.formulario.nombre,
        sku: this.formulario.sku,
        codigo_barras: this.formulario.codigo_barras,
        excluir: this.editando?.id_producto ?? null,
      },
      this.productos,
      3,
    );
    this.parecidos = lista.map(({ producto: p, motivo }) => ({
      id: p.id_producto,
      nombre: p.nombre,
      detalle: [p.sku || 'sin SKU', p.codigo_barras, `S/ ${this.precioFinal(p).toFixed(2)}`, `stock ${Number(p.stock_total) || 0}`]
        .filter(Boolean)
        .join(' · '),
      motivo,
    }));
  }

  /** Categoría elegida: código SUNAT sugerido (si está vacío), margen recordado y SKU sugerido. */
  alCambiarCategoria(): void {
    this.margenCategoria = margenRecordado(this.recientes.listar('margen_categoria'), this.formulario.id_categoria);
    if (this.margenCategoria !== null && this.margenFicha === null) {
      this.margenFicha = this.margenCategoria;
      if (!(leerNumero(this.formulario.precio_venta) > 0)) this.alCambiarPrecio('margen');
    }
    if (!String(this.formulario.codigo_sunat ?? '').trim()) this.sugerirSunat(false);
    this.pedirSkuSugerido();
  }

  private cargarCatalogoSunat(alCargar?: () => void): void {
    if (this.clasesSunat) {
      alCargar?.();
      return;
    }
    this.cargandoSunat = true;
    this.service.catalogoSunat25().pipe(takeUntil(this.destruir$)).subscribe((clases) => {
      this.cargandoSunat = false;
      if (clases.length) this.clasesSunat = clases;
      alCargar?.();
      this.cdr.markForCheck();
    });
  }

  /** Botón «Sugerir» (manual) o al elegir categoría (automático, solo con el campo vacío). Nunca escribe en el campo. */
  sugerirSunat(manual: boolean): void {
    this.cargarCatalogoSunat(() => {
      const categoria = this.categorias.find((c) => Number(c.id_categoria) === Number(this.formulario.id_categoria))?.nombre ?? null;
      const s = sugerirCodigoSunat(this.clasesSunat ?? [], this.formulario.nombre, categoria, 3);
      this.sugerenciaSunat = { ...s, manual };
      this.cdr.markForCheck();
    });
  }

  /** «Usar» una sugerencia: solo si el campo sigue vacío (nunca se sobrescribe un código escrito). */
  usarCodigoSunat(clase: ClaseCatalogo25): void {
    if (String(this.formulario.codigo_sunat ?? '').trim()) return;
    this.formulario.codigo_sunat = clase.codigo;
    this.sugerenciaSunat = null;
    this.cdr.markForCheck();
  }

  get codigoSunatEscrito(): boolean {
    return !!String(this.formulario.codigo_sunat ?? '').trim();
  }

  /** SKU sugerido para la categoría (2.8). Tolerante: sin ruta o con error, no se muestra nada. */
  private pedirSkuSugerido(): void {
    const pedido = ++this.pedidoSku;
    this.skuSugerido = null;
    const id = Number(this.formulario.id_categoria);
    if (this.editando || !id || String(this.formulario.sku ?? '').trim()) return;
    this.service.siguienteSku(id).pipe(takeUntil(this.destruir$)).subscribe((sku) => {
      if (pedido !== this.pedidoSku || String(this.formulario.sku ?? '').trim()) return;
      this.skuSugerido = sku;
      this.cdr.markForCheck();
    });
  }

  usarSkuSugerido(): void {
    if (!this.skuSugerido || String(this.formulario.sku ?? '').trim()) return;
    this.formulario.sku = this.skuSugerido;
    this.skuSugerido = null;
    this.alEscribirIdentidad();
  }

  /** «Crear “X”» en el combo de categoría: la crea con el endpoint de Categorías y queda elegida. */
  crearCategoria(nombre: string): void {
    if (this.creandoCategoria || !nombre) return;
    this.creandoCategoria = true;
    this.cdr.markForCheck();
    this.gestion.crearCategoria({ nombre, descripcion: '' }).pipe(
      finalize(() => {
        this.creandoCategoria = false;
        this.cdr.markForCheck();
      }),
      takeUntil(this.destruir$),
    ).subscribe({
      next: (c: any) => {
        const id = Number(c?.id_categoria);
        if (!id) {
          this.ns.error('El servidor no devolvió la categoría creada. Actualice la página para verla.');
          return;
        }
        this.categorias = reflejarFila(this.categorias, { id_categoria: id, nombre: c?.nombre ?? nombre }, (x) => x.id_categoria).lista;
        this.service.invalidarCatalogos();
        this.catalogoTienda.invalidarCatalogos();
        this.formulario.id_categoria = id;
        this.alerta.toast({ type: 'success', title: `Categoría «${c?.nombre ?? nombre}» creada` });
        this.alCambiarCategoria();
      },
      error: (e) => this.ns.error('No se pudo crear la categoría', { mensaje: mensajeDeError(e) }),
    });
  }

  /** «Crear “X”» en el combo de marca: la crea con el endpoint de Marcas y queda elegida. */
  crearMarca(nombre: string): void {
    if (this.creandoMarca || !nombre) return;
    this.creandoMarca = true;
    this.cdr.markForCheck();
    this.gestion.crearMarca({ nombre, logo_url: '', activo: true }).pipe(
      finalize(() => {
        this.creandoMarca = false;
        this.cdr.markForCheck();
      }),
      takeUntil(this.destruir$),
    ).subscribe({
      next: (m: any) => {
        const id = Number(m?.id_marca);
        if (!id) {
          this.ns.error('El servidor no devolvió la marca creada. Actualice la página para verla.');
          return;
        }
        this.marcas = reflejarFila(this.marcas, { id_marca: id, nombre: m?.nombre ?? nombre }, (x) => x.id_marca).lista;
        this.service.invalidarCatalogos();
        this.catalogoTienda.invalidarCatalogos();
        this.formulario.id_marca = id;
        this.alerta.toast({ type: 'success', title: `Marca «${m?.nombre ?? nombre}» creada` });
      },
      error: (e) => this.ns.error('No se pudo crear la marca', { mensaje: mensajeDeError(e) }),
    });
  }

  async eliminar(producto: ProductoAdmin): Promise<void> {
    if (!this.puedeEditar) return;
    const ok = await this.alerta.confirmarPeligro({
      verbo: 'Eliminar',
      objeto: 'producto',
      nombre: producto.nombre,
      mensaje: 'Se quitará del catálogo. Si ya tiene ventas registradas, conviene desactivarlo en lugar de borrarlo.',
    });
    if (!ok) return;

    this.service.eliminar(producto.id_producto).pipe(takeUntil(this.destruir$)).subscribe({
      next: () => {
        despedirFila(selectorFila(producto.id_producto));
        this.productos = quitarFila(this.productos, producto.id_producto, (p) => p.id_producto);
        if (this.panelAbierto && this.editando?.id_producto === producto.id_producto) {
          this.guardando = false;
          this.cerrarPanel();
        }
        this.puntoVenta.invalidarCatalogo();
        this.cdr.markForCheck();
        this.alerta.toast({ type: 'success', title: 'Producto eliminado' });
      },
      error: (error) => {
        this.cdr.markForCheck();
        this.alerta.error({
          title: 'No se pudo eliminar',
          message: mensajeDeError(error, 'Puede que tenga ventas o inventario asociado. Desactívelo en su lugar.'),
        });
      },
    });
  }

  /**
   * Optimista: la fila cambia al instante, se deja como responda el servidor y se revierte si falla.
   * Mientras la petición está en vuelo el botón queda deshabilitado (`cambiandoEstado`).
   */
  alternarEstado(producto: ProductoAdmin): void {
    if (!this.puedeEditar || this.cambiandoEstado.has(producto.id_producto)) return;
    this.cambiandoEstado.add(producto.id_producto);
    this.reflejarEnLista({ ...producto, estado: !producto.estado });
    this.cdr.markForCheck();
    this.service
      .actualizar(producto.id_producto, { nombre: producto.nombre, estado: !producto.estado })
      .pipe(
        takeUntil(this.destruir$),
        finalize(() => {
          this.cambiandoEstado.delete(producto.id_producto);
          this.cdr.markForCheck();
        }),
      )
      .subscribe({
        next: (actualizado) => {
          this.reflejarEnLista(actualizado);
          this.puntoVenta.invalidarCatalogo();
          this.cdr.markForCheck();
          this.alerta.toast({
            type: 'success',
            title: actualizado.estado ? 'Producto activado' : 'Producto desactivado',
          });
        },
        error: (error) => {
          this.reflejarEnLista(producto);
          this.cdr.markForCheck();
          this.alerta.error({ message: mensajeDeError(error) });
        },
      });
  }

  // ── Imágenes ─────────────────────────────────────────────────

  private cargarImagenes(idProducto: number, alCargar?: () => void): void {
    this.cargandoImagenes = true;
    this.cdr.markForCheck();
    this.cargarMejoras(idProducto);

    this.imagenService.listar(idProducto).pipe(takeUntil(this.destruir$)).subscribe({
      next: (imagenes) => {
        this.cargandoImagenes = false;
        this.imagenes = imagenes;
        alCargar?.();
        this.cdr.markForCheck();
      },
      error: () => {
        this.cargandoImagenes = false;
        this.imagenes = [];
        this.cdr.markForCheck();
      },
    });
  }

  alSeleccionarArchivos(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    this.recibirArchivos(Array.from(entrada.files ?? []));
    entrada.value = '';
  }

  alArrastrarSobreZona(evento: DragEvent, activa: boolean): void {
    evento.preventDefault();
    this.zonaActiva = activa;
  }

  alSoltarArchivos(evento: DragEvent): void {
    evento.preventDefault();
    this.zonaActiva = false;
    this.recibirArchivos(Array.from(evento.dataTransfer?.files ?? []));
  }

  /** Producto ya guardado: sube de inmediato. Producto nuevo: las deja en cola hasta crearlo. */
  private recibirArchivos(archivos: File[]): void {
    if (!this.puedeEditar || this.guardando || !archivos.length) return;
    if (this.editando) {
      void this.subirArchivos(archivos);
    } else {
      void this.agregarFotosPendientes(archivos);
    }
  }

  // ── Fotos en cola (producto nuevo) ───────────────────────────

  /** Valida y comprime cada foto; las que no sirven se avisan por nombre y no entran a la cola. */
  async agregarFotosPendientes(archivos: File[]): Promise<void> {
    if (!archivos.length) return;
    this.preparandoFotos = true;
    this.cdr.markForCheck();

    const { listas, rechazos, tamanos } = await this.prepararFotos(archivos);
    if (this.destruido) return;

    this.fotosPendientes = [
      ...this.fotosPendientes,
      ...listas.map((archivo) => ({ archivo, vista: URL.createObjectURL(archivo), tamano: tamanos.get(archivo) })),
    ];
    this.preparandoFotos = false;
    this.cdr.markForCheck();
    this.avisarRechazos(rechazos);
  }

  /** Pasa cada archivo por validar + comprimir; devuelve los que sirven y los motivos de los que no. */
  private async prepararFotos(archivos: File[]): Promise<{ listas: File[]; rechazos: string[]; tamanos: Map<File, AvisoTamano> }> {
    const listas: File[] = [];
    const rechazos: string[] = [];
    const tamanos = new Map<File, AvisoTamano>();
    for (const archivo of archivos) {
      const resultado = await prepararImagen(archivo);
      if (this.destruido) break;
      if (resultado.archivo) {
        listas.push(resultado.archivo);
        const aviso = avisoPorTamano(resultado.ancho, resultado.alto);
        if (aviso) tamanos.set(resultado.archivo, aviso);
      } else if (resultado.error) rechazos.push(resultado.error);
    }
    return { listas, rechazos, tamanos };
  }

  private avisarRechazos(rechazos: string[]): void {
    if (!rechazos.length) return;
    const resto = rechazos.length - 2;
    this.alerta.toast({
      type: 'warning',
      title: rechazos.slice(0, 2).join(' · ') + (resto > 0 ? ` · y ${resto} más` : ''),
    });
  }

  quitarFotoPendiente(indice: number): void {
    if (this.guardando || this.subiendo) return;
    const [quitada] = this.fotosPendientes.splice(indice, 1);
    if (quitada) URL.revokeObjectURL(quitada.vista);
    this.fotosPendientes = [...this.fotosPendientes];
  }

  /** La principal es la primera de la cola: se sube primero y el backend la marca principal. */
  hacerPrincipalPendiente(indice: number): void {
    if (this.guardando || this.subiendo || indice <= 0) return;
    this.moverFotoPendiente(indice, 0);
  }

  alIniciarArrastreFoto(indice: number): void {
    this.indiceFotoArrastrada = indice;
  }

  alSoltarFotoEn(indice: number): void {
    const origen = this.indiceFotoArrastrada;
    this.indiceFotoArrastrada = null;
    if (origen === null || origen === indice || this.guardando || this.subiendo) return;
    this.moverFotoPendiente(origen, indice);
  }

  private moverFotoPendiente(origen: number, destino: number): void {
    const lista = [...this.fotosPendientes];
    const [movida] = lista.splice(origen, 1);
    if (!movida) return;
    lista.splice(destino, 0, movida);
    this.fotosPendientes = lista;
  }

  /** Reintenta subir las fotos que quedaron en cola (el producto ya existe). */
  reintentarFotosPendientes(): void {
    if (!this.editando || this.guardando || this.subiendo || !this.fotosPendientes.length) return;
    this.subirFotosPendientes(this.editando, { alCrear: false, sinStock: false });
  }

  /**
   * Sube la cola en trozos de 10 (límite del backend). Cada trozo que llega bien sale de la cola;
   * si uno falla, el resto queda marcado y el panel se queda en modo edición: el producto ya
   * existe y reintentar nunca vuelve a crearlo.
   */
  private subirFotosPendientes(
    producto: ProductoAdmin,
    opciones: { alCrear: boolean; sinStock: boolean; crearOtro?: boolean },
  ): void {
    // Se limpian los errores de un intento anterior ANTES de partir en lotes: los lotes guardan estas mismas referencias.
    this.fotosPendientes = this.fotosPendientes.map((f) => ({ archivo: f.archivo, vista: f.vista, tamano: f.tamano }));
    const lotes = partirEnLotes(this.fotosPendientes);
    const total = this.fotosPendientes.length;
    let subidas = 0;
    /** El servidor devuelve solo las filas recién creadas de cada trozo, no la galería. */
    let nuevas: ImagenProducto[] = [];
    // Lo que este producto ya tenía a la vista (en un alta, nada).
    const galeria = () => unirGaleria(this.editando?.id_producto === producto.id_producto ? this.imagenes : [], nuevas);

    this.subiendo = true;
    this.cdr.markForCheck();

    from(lotes).pipe(
      concatMap((lote) => this.imagenService.subir(producto.id_producto, lote.map((f) => f.archivo)).pipe(
        tap((resultado) => {
          nuevas = [...nuevas, ...resultado];
          subidas += lote.length;
          lote.forEach((f) => URL.revokeObjectURL(f.vista));
          this.fotosPendientes = this.fotosPendientes.filter((f) => !lote.includes(f));
        }),
      )),
      takeUntil(this.destruir$),
    ).subscribe({
      complete: () => {
        if (this.destruido) return;
        this.subiendo = false;
        this.guardando = false;
        // La fila de la lista y el POS pasan a mostrar la foto principal recién subida.
        this.imagenes = galeria();
        this.editando = producto;
        this.sincronizarImagenEnLista();
        this.cdr.markForCheck();
        const etiqueta = `${total} ${total === 1 ? 'foto' : 'fotos'}`;
        if (opciones.alCrear) {
          this.avisarSubida(producto.id_producto, nuevas, (sufijo, suyas) => {
            this.alerta.toast({ type: 'success', title: `Producto creado con ${etiqueta}${sufijo}` });
            // La ficha se cierra: lo que se verá mal se dice aquí, para que no pase inadvertido.
            const banda = bandaDeAvisos(suyas);
            if (banda) this.alerta.toast({ type: 'warning', title: banda.titulo, message: banda.lineas.join(' '), destacado: true });
            if (opciones.sinStock) {
              this.alerta.toast({
                type: 'info',
                title: 'Creado sin stock: no se podrá vender hasta ingresar stock',
              });
            }
          });
          const ficha = this.ficha();
          if (opciones.crearOtro && ficha) {
            this.prepararOtro(producto, ficha);
          } else {
            ficha?.cerrarEnFila(selectorFila(producto.id_producto));
            this.cerrarPanel();
          }
        } else {
          this.avisarSubida(producto.id_producto, nuevas, (sufijo) => {
            this.alerta.toast({ type: 'success', title: `${etiqueta} ${total === 1 ? 'subida' : 'subidas'}${sufijo}` });
          });
        }
      },
      error: (error) => {
        this.subiendo = false;
        this.guardando = false;
        const quedan = this.fotosPendientes.length;
        this.fotosPendientes = this.fotosPendientes.map((f) => ({ ...f, error: mensajeDeError(error) }));
        // El producto existe: el panel pasa a edición con la cola para reintentar (nunca se vuelve a crear).
        const aLaVista = galeria();
        this.editando = producto;
        if (opciones.alCrear) {
          // Ya está guardado: la ficha toma su huella de nuevo (no pregunta «¿Descartar?») y lee el stock real.
          this.formulario = { ...this.formulario };
          this.cargarStockEdicion();
        }
        this.imagenes = aLaVista;
        if (subidas) this.sincronizarImagenEnLista();
        // Lo que sí quedó guardado en el servidor, por si el trozo fallido llegó a medias.
        this.cargarImagenes(producto.id_producto, () => this.sincronizarImagenEnLista());
        this.cdr.markForCheck();
        this.alerta.error({
          title: opciones.alCrear
            ? `Producto creado; ${quedan} ${quedan === 1 ? 'foto no se subió' : 'fotos no se subieron'}`
            : 'No se pudieron subir las fotos',
          message: mensajeDeError(error),
        });
      },
    });
  }

  private liberarFotosPendientes(): void {
    this.fotosPendientes.forEach((f) => URL.revokeObjectURL(f.vista));
    this.fotosPendientes = [];
    this.indiceFotoArrastrada = null;
  }

  /**
   * Producto ya guardado: valida y comprime cada foto, la sube en trozos de 10 (límite del backend)
   * con avance «Subiendo 2 de 5…» y, si algo falla, recarga la galería real: un trozo fallido puede
   * haber llegado a medias y lo que sí quedó guardado tiene que verse.
   */
  async subirArchivos(archivos: File[]): Promise<void> {
    const producto = this.editando;
    if (!producto || !archivos.length || this.subiendo || this.preparandoFotos || this.reemplazandoId !== null) return;

    this.preparandoFotos = true;
    this.cdr.markForCheck();
    const { listas, rechazos } = await this.prepararFotos(archivos);
    if (this.destruido) return;
    this.preparandoFotos = false;
    this.avisarRechazos(rechazos);
    // Si se cerró o cambió el panel mientras se preparaban, no se sube a un producto que ya no se ve.
    if (!listas.length || this.editando !== producto) {
      this.cdr.markForCheck();
      return;
    }

    const lotes = partirEnLotes(listas);
    const total = listas.length;
    let subidas = 0;
    /** El servidor devuelve solo las filas recién creadas de cada trozo, no la galería. */
    let nuevas: ImagenProducto[] = [];

    this.subiendo = true;
    this.progresoSubida = { desde: 1, hasta: Math.min(lotes[0].length, total), total };
    this.cdr.markForCheck();

    from(lotes).pipe(
      concatMap((lote) => {
        this.progresoSubida = { desde: subidas + 1, hasta: subidas + lote.length, total };
        this.cdr.markForCheck();
        return this.imagenService.subir(producto.id_producto, lote).pipe(
          tap((resultado) => {
            nuevas = [...nuevas, ...resultado];
            subidas += lote.length;
          }),
        );
      }),
      takeUntil(this.destruir$),
    ).subscribe({
      complete: () => {
        this.subiendo = false;
        this.progresoSubida = null;
        if (this.editando?.id_producto === producto.id_producto) this.imagenes = unirGaleria(this.imagenes, nuevas);
        this.sincronizarImagenEnLista();
        this.cdr.markForCheck();
        this.avisarSubida(producto.id_producto, nuevas, (sufijo) => {
          this.alerta.toast({
            type: 'success',
            title: `${subidas} ${subidas === 1 ? 'imagen subida' : 'imágenes subidas'}${sufijo}`,
          });
        });
      },
      error: (error) => {
        this.subiendo = false;
        this.progresoSubida = null;
        this.cdr.markForCheck();
        this.alerta.error({
          title: subidas
            ? `Se subieron ${subidas} de ${total}; el resto no`
            : 'No se pudieron subir',
          message: mensajeDeError(error),
        });
        // Refleja lo que sí quedó guardado (y la foto/total de la lista y el POS).
        this.cargarImagenes(producto.id_producto, () => this.sincronizarImagenEnLista());
      },
    });
  }

  /** Texto de la zona de soltar mientras se prepara o se sube. */
  get textoSubida(): string {
    if (this.preparandoFotos) return 'Preparando fotos…';
    const p = this.progresoSubida;
    if (!p) return 'Subiendo…';
    return p.desde === p.hasta
      ? `Subiendo ${p.desde} de ${p.total}…`
      : `Subiendo ${p.desde}–${p.hasta} de ${p.total}…`;
  }

  alElegirReemplazo(imagen: ImagenProducto, evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0];
    entrada.value = '';
    if (archivo) void this.reemplazarImagen(imagen, archivo);
  }

  /**
   * Cambia el archivo de una foto ya subida (por ejemplo una equivocada). Mantiene su posición y si
   * es la principal. Valida/comprime antes de enviar; si falla, la foto vieja sigue ahí.
   */
  async reemplazarImagen(imagen: ImagenProducto, archivo: File): Promise<void> {
    const producto = this.editando;
    if (!producto || !this.puedeEditar || this.subiendo || this.preparandoFotos || this.reemplazandoId !== null) return;

    this.reemplazandoId = imagen.id_imagen;
    this.cdr.markForCheck();

    const resultado = await prepararImagen(archivo);
    if (this.destruido) return;
    if (!resultado.archivo || this.editando !== producto) {
      this.reemplazandoId = null;
      this.cdr.markForCheck();
      if (!resultado.archivo) this.alerta.toast({ type: 'warning', title: resultado.error ?? 'No se pudo preparar la foto' });
      return;
    }

    this.imagenService.reemplazar(producto.id_producto, imagen.id_imagen, resultado.archivo).pipe(
      finalize(() => {
        this.reemplazandoId = null;
        this.cdr.markForCheck();
      }),
      takeUntil(this.destruir$),
    ).subscribe({
      next: (galeria) => {
        this.imagenes = galeria;
        // Pasa por aquí para heredar la invalidación del catálogo del POS y refrescar la fila de la lista.
        this.sincronizarImagenEnLista();
        this.cargarMejoras(producto.id_producto);
        this.cdr.markForCheck();
        this.alerta.toast({ type: 'success', title: 'Foto reemplazada' });
      },
      error: (error) => {
        this.cdr.markForCheck();
        this.alerta.error({ title: 'No se pudo reemplazar la foto', message: mensajeDeError(error) });
        this.cargarImagenes(producto.id_producto, () => this.sincronizarImagenEnLista());
      },
    });
  }

  marcarPrincipal(imagen: ImagenProducto): void {
    if (!this.editando || imagen.is_primary) return;

    this.imagenService.marcarPrincipal(this.editando.id_producto, imagen.id_imagen)
      .pipe(takeUntil(this.destruir$))
      .subscribe({
        next: (galeria) => {
          this.imagenes = galeria;
          this.sincronizarImagenEnLista();
          this.cdr.markForCheck();
          this.alerta.toast({ type: 'success', title: 'Imagen principal actualizada' });
        },
        error: (error) => {
          this.cdr.markForCheck();
          this.alerta.error({ message: mensajeDeError(error) });
        },
      });
  }

  async eliminarImagen(imagen: ImagenProducto): Promise<void> {
    if (!this.editando) return;

    const ok = await this.alerta.confirmarPeligro({
      verbo: 'Eliminar',
      objeto: 'imagen',
      articulo: 'la',
      unico: true,
      mensaje: 'Se borra también del almacenamiento.',
    });
    if (!ok) return;

    this.imagenService.eliminar(this.editando.id_producto, imagen.id_imagen)
      .pipe(takeUntil(this.destruir$))
      .subscribe({
        next: (galeria) => {
          this.imagenes = galeria;
          this.sincronizarImagenEnLista();
          this.cdr.markForCheck();
          this.alerta.toast({ type: 'success', title: 'Imagen eliminada' });
        },
        error: (error) => {
          this.cdr.markForCheck();
          this.alerta.error({ message: mensajeDeError(error) });
        },
      });
  }

  // Reordenamiento por arrastre: el nuevo orden se envía al soltar.
  alIniciarArrastre(indice: number): void {
    this.indiceArrastrado = indice;
  }

  alArrastrarSobre(evento: DragEvent): void {
    evento.preventDefault();
  }

  alSoltarEn(indice: number): void {
    const origen = this.indiceArrastrado;
    this.indiceArrastrado = null;
    if (origen === null || origen === indice) return;
    this.reordenarImagenes(origen, indice);
  }

  /** Botones ‹ › de cada foto: la misma acción que arrastrar, pero con el dedo. */
  moverImagen(indice: number, paso: -1 | 1): void {
    this.reordenarImagenes(indice, indice + paso);
  }

  private reordenarImagenes(origen: number, destino: number): void {
    if (destino < 0 || destino >= this.imagenes.length) return;

    const reordenadas = [...this.imagenes];
    const [movida] = reordenadas.splice(origen, 1);
    reordenadas.splice(destino, 0, movida);
    this.imagenes = reordenadas;

    if (!this.editando) return;

    this.imagenService
      .reordenar(this.editando.id_producto, reordenadas.map((i) => i.id_imagen))
      .pipe(takeUntil(this.destruir$))
      .subscribe({
        next: (galeria) => {
          this.imagenes = galeria;
          this.sincronizarImagenEnLista();
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.cdr.markForCheck();
          this.alerta.error({ message: mensajeDeError(error) });
          this.cargarImagenes(this.editando!.id_producto);
        },
      });
  }

  /** Pone o cambia el texto de una foto («vista lateral»); vacío lo quita. */
  async editarTextoImagen(imagen: ImagenProducto): Promise<void> {
    if (!this.editando) return;

    const actual = imagen.descripcion ?? '';
    const texto = await this.alerta.pedirTexto({
      title: 'Texto de la foto',
      etiqueta: 'Qué muestra esta foto (opcional)',
      placeholder: 'Ej.: vista lateral, etiqueta, empaque',
      valorInicial: actual,
      minimo: 0,
      maximo: 120,
      confirmText: 'Guardar',
    });
    if (texto === null || texto === actual) return;

    this.imagenService.actualizarTexto(this.editando.id_producto, imagen.id_imagen, texto)
      .pipe(takeUntil(this.destruir$))
      .subscribe({
        next: (galeria) => {
          this.imagenes = galeria;
          this.cdr.markForCheck();
          this.alerta.toast({ type: 'success', title: texto ? 'Texto de la foto guardado' : 'Texto de la foto quitado' });
        },
        error: (error) => {
          this.cdr.markForCheck();
          this.alerta.error({ message: mensajeDeError(error) });
        },
      });
  }

  /** Botones ‹ › de las fotos en cola. La primera de la cola es la principal. */
  moverPendiente(indice: number, paso: -1 | 1): void {
    if (this.guardando || this.subiendo) return;
    const destino = indice + paso;
    if (destino < 0 || destino >= this.fotosPendientes.length) return;
    this.moverFotoPendiente(indice, destino);
  }

  // ── Mejora automática de fotos ───────────────────────────────

  /** La banda de arriba del bloque de fotos (solo con avisos fuertes entre las fotos a la vista). */
  get bandaFotos(): BandaFotos | null {
    const m = this.memoBanda;
    if (m && m.imagenes === this.imagenes && m.mejoras === this.mejoras) return m.banda;
    const banda = bandaDeAvisos(
      this.imagenes.map((i) => this.mejoras.get(i.id_imagen)).filter((f): f is MejoraFotoResumen => !!f),
    );
    this.memoBanda = { imagenes: this.imagenes, mejoras: this.mejoras, banda };
    return banda;
  }

  /** La foto del panel «Antes y después»; null si no está abierto o la foto ya no está en la galería. */
  get fotoComparada(): MejoraFotoResumen | null {
    const id = this.comparando;
    if (id === null || !this.imagenes.some((i) => i.id_imagen === id)) return null;
    return this.mejoras.get(id) ?? null;
  }

  get numeroFotoComparada(): number {
    return this.imagenes.findIndex((i) => i.id_imagen === this.comparando) + 1;
  }

  /** Desde la miniatura o desde «Ver» de la banda. */
  abrirAntesDespues(idImagen: number, evento?: Event): void {
    evento?.stopPropagation();
    if (!this.mejoras.has(idImagen)) return;
    this.comparando = idImagen;
    this.cdr.markForCheck();
  }

  cerrarAntesDespues(): void {
    this.comparando = null;
    this.cdr.markForCheck();
  }

  /** «Usar la original» o «Usar la mejorada» (también «Mejorar ahora»): cambia la galería y la fila sin recargar. */
  cambiarVersion(version: 'original' | 'mejorada'): void {
    const producto = this.editando;
    const foto = this.fotoComparada;
    if (!producto || !foto || !this.puedeEditar || this.cambiandoVersion) return;
    const id = producto.id_producto;

    this.cambiandoVersion = true;
    this.cdr.markForCheck();
    const peticion = version === 'original'
      ? this.imagenService.usarOriginal(id, foto.id_imagen)
      : this.imagenService.usarMejorada(id, foto.id_imagen);

    peticion.pipe(
      finalize(() => {
        this.cambiandoVersion = false;
        this.cdr.markForCheck();
      }),
      takeUntil(this.destruir$),
    ).subscribe({
      next: ({ imagenes, mejoras }) => {
        if (this.editando?.id_producto === id) {
          this.pedidoMejoras++; // una lectura anterior que llegue tarde ya no vale
          this.imagenes = imagenes;
          this.fijarMejoras(mejoras);
          this.sincronizarImagenEnLista();
        } else {
          // La ficha ya se cerró o es de otro producto: solo se actualiza su fila y el catálogo del POS.
          this.puntoVenta.invalidarCatalogo();
          this.reflejarFotoEnFila(id, imagenes);
        }
        this.cdr.markForCheck();
        this.avisarCambioDeVersion(version, mejoras.find((m) => m.id_imagen === foto.id_imagen));
      },
      error: (error) => {
        this.alerta.error({
          title: 'No se pudo cambiar la foto',
          message: codigoDeError(error) === 'MEJORA_FOTOS_NO_DISPONIBLE'
            ? 'La mejora de fotos todavía no está activada en el servidor.'
            : mensajeDeError(error),
        });
        // La foto pudo cambiar en otro lado: se vuelve a leer lo que hay de verdad.
        if (this.editando?.id_producto === id) this.cargarImagenes(id, () => this.sincronizarImagenEnLista());
      },
    });
  }

  private avisarCambioDeVersion(pedida: 'original' | 'mejorada', quedo?: MejoraFotoResumen): void {
    if (pedida === 'original') {
      this.alerta.toast({ type: 'success', title: 'Ahora se ve la original' });
    } else if (!quedo || quedo.publicada === 'mejorada') {
      this.alerta.toast({ type: 'success', title: 'Ahora se ve la mejorada' });
    } else {
      // Se pidió mejorar y el servidor dejó la original: ya estaba bien, no se pudo o no se mejora.
      this.alerta.toast({ type: 'info', title: situacionDeFoto(quedo).mensaje });
    }
  }

  /** Nunca falla: sin la ruta, sin el script SQL o con el servidor caído, no hay nada que mostrar. */
  private leerMejoras(idProducto: number): Observable<MejoraFotoResumen[]> {
    return defer(() => this.imagenService.mejoras(idProducto)).pipe(
      timeout(ESPERA_MEJORAS_MS),
      map((r) => (r?.disponible && Array.isArray(r.mejoras) ? r.mejoras : [])),
      catchError(() => of<MejoraFotoResumen[]>([])),
    );
  }

  private cargarMejoras(idProducto: number): void {
    const pedido = ++this.pedidoMejoras;
    this.leerMejoras(idProducto).pipe(takeUntil(this.destruir$)).subscribe((mejoras) => {
      // Otra petición posterior (u otra ficha) manda: esta respuesta ya no vale.
      if (pedido === this.pedidoMejoras) this.fijarMejoras(mejoras);
    });
  }

  /** Tras una subida: lee cómo quedaron las fotos y recién entonces avisa, una sola vez. */
  private avisarSubida(
    idProducto: number,
    subidas: ImagenProducto[],
    avisar: (sufijo: string, suyas: MejoraFotoResumen[]) => void,
  ): void {
    const pedido = ++this.pedidoMejoras;
    const nuevas = new Set(subidas.map((i) => i.id_imagen));
    this.leerMejoras(idProducto).subscribe((mejoras) => {
      if (!this.destruido && pedido === this.pedidoMejoras) this.fijarMejoras(mejoras);
      const suyas = mejoras.filter((m) => nuevas.has(m.id_imagen));
      avisar(sufijoDeSubida(suyas), suyas);
    });
  }

  private fijarMejoras(lista: MejoraFotoResumen[]): void {
    this.mejoras = new Map(lista.map((m) => [m.id_imagen, m]));
    this.marcasFotos = new Map(lista.map((m) => [m.id_imagen, marcasDeFoto(m)]));
    this.cdr.markForCheck();
  }

  private reiniciarMejoras(): void {
    this.pedidoMejoras++;
    this.mejoras = new Map();
    this.marcasFotos = new Map();
    this.comparando = null;
  }

  // ── Auxiliares ───────────────────────────────────────────────

  /** Inserta o reemplaza el producto en la tabla sin recargar todo el listado. */
  private reflejarEnLista(producto: ProductoAdmin): void {
    this.productos = reflejarFila(this.productos, producto, (p) => p.id_producto).lista;
  }

  /**
   * Si los filtros activos esconden el producto recién guardado, los limpia para que
   * no «desaparezca» de la lista (el aviso del toast ya confirma que se guardó).
   */
  private asegurarVisibleEnLista(idProducto: number): void {
    if (!this.productosFiltrados.some((p) => p.id_producto === idProducto)) this.limpiarFiltros();
    // Con el orden elegido el producto puede caer en otra página: se va a la suya para poder verlo.
    const posicion = this.productosFiltrados.findIndex((p) => p.id_producto === idProducto);
    if (posicion >= 0 && Math.floor(posicion / this.porPagina) + 1 !== this.paginaProductos.pagina) {
      this.irAPagina(Math.floor(posicion / this.porPagina) + 1);
    }
  }

  private sincronizarImagenEnLista(): void {
    // Subir, quitar, reordenar o cambiar la principal altera la foto que muestra el POS.
    this.puntoVenta.invalidarCatalogo();
    if (!this.editando) return;
    this.reflejarFotoDe(this.editando, this.imagenes);
  }

  /** La foto y el total de la fila de la lista, según la galería dada. */
  private reflejarFotoDe(producto: ProductoAdmin, galeria: ImagenProducto[]): void {
    const principal = galeria.find((i) => i.is_primary) ?? galeria[0];
    this.reflejarEnLista({
      ...producto,
      imagen_url: principal?.url ?? '',
      thumb_url: principal?.thumb_url ?? principal?.url ?? '',
      total_imagenes: galeria.length,
    });
  }

  private reflejarFotoEnFila(idProducto: number, galeria: ImagenProducto[]): void {
    const fila = this.productos.find((p) => p.id_producto === idProducto);
    if (fila) this.reflejarFotoDe(fila, galeria);
  }

  precioFinal(producto: ProductoAdmin): number {
    const descuento = Number(producto.descuento) || 0;
    return Math.max(0, Number(producto.precio_venta) - descuento);
  }

  /** Descuento como porcentaje del precio de venta (solo para mostrarlo en la tabla). */
  descuentoPct(producto: ProductoAdmin): number {
    const venta = Number(producto.precio_venta) || 0;
    return venta > 0 ? ((Number(producto.descuento) || 0) / venta) * 100 : 0;
  }

  /** Margen sobre el precio final; null si el producto no tiene costo cargado. */
  margen(producto: ProductoAdmin): number | null {
    const costo = Number(producto.precio_compra) || 0;
    const final = this.precioFinal(producto);
    return costo > 0 && final > 0 ? ((final - costo) / final) * 100 : (costo > 0 ? -100 : null);
  }

  /** Resumen de precios de la ficha, calculado en vivo con lo que se está escribiendo. */
  get precioFinalFormulario(): number {
    return Math.max(0, (Number(this.formulario.precio_venta) || 0) - (Number(this.formulario.descuento) || 0));
  }

  get gananciaFormulario(): number {
    return this.precioFinalFormulario - (Number(this.formulario.precio_compra) || 0);
  }

  get margenFormulario(): number | null {
    const costo = Number(this.formulario.precio_compra) || 0;
    const final = this.precioFinalFormulario;
    return costo > 0 && final > 0 ? (this.gananciaFormulario / final) * 100 : null;
  }

  /**
   * URL lista para el <img>: Cloudinary o /archivos del backend. Con `ancho` se pide la foto
   * reducida: la lista y las fichas no necesitan los 1600 px de la original.
   */
  urlDe(ruta?: string | null, ancho?: number): string {
    return ancho ? urlImagenAncho(ruta, ancho) : urlImagenAncho(ruta, 1600);
  }

  /** Desde la lista: si hay varias imágenes, las carga y permite pasar una a una. */
  abrirVistaImagenProducto(producto: ProductoAdmin, evento?: Event): void {
    evento?.stopPropagation();
    if (Number(producto.total_imagenes) > 1) {
      this.imagenService.listar(producto.id_producto).pipe(takeUntil(this.destruir$)).subscribe({
        next: (galeria) => {
          if (galeria?.length) this.fijarVista(galeria, 0);
          else this.abrirVistaImagen(producto.imagen_url || producto.thumb_url);
          this.cdr.markForCheck();
        },
        error: () => {
          this.abrirVistaImagen(producto.imagen_url || producto.thumb_url);
          this.cdr.markForCheck();
        },
      });
      return;
    }
    this.abrirVistaImagen(producto.imagen_url || producto.thumb_url);
  }

  /** Una sola foto, sin navegación ni tira. */
  abrirVistaImagen(ruta?: string | null, evento?: Event): void {
    evento?.stopPropagation();
    const url = this.urlDe(ruta);
    this.urlsVista = url ? [url] : [];
    this.miniaturasVista = [];
    this.piesVista = [];
    this.indiceVista = 0;
    this.vistaImagen = url || null;
  }

  /** Desde la galería del producto: todas sus fotos, empezando por la que se tocó. */
  abrirVistaGaleria(indice: number, evento?: Event): void {
    evento?.stopPropagation();
    this.fijarVista(this.imagenes, indice);
  }

  /** Fotos en cola (producto nuevo): se ven en grande antes de subirlas. */
  abrirVistaPendiente(indice: number, evento?: Event): void {
    evento?.stopPropagation();
    const vistas = this.fotosPendientes.map((f) => f.vista);
    if (!vistas[indice]) return;
    this.urlsVista = vistas;
    this.miniaturasVista = vistas;
    this.piesVista = [];
    this.indiceVista = indice;
    this.vistaImagen = vistas[indice];
  }

  /** Pone en el visor la galería completa con sus miniaturas y textos. */
  private fijarVista(galeria: ImagenProducto[], indice: number): void {
    const fotos = galeria.filter((i) => i.url || i.thumb_url);
    this.urlsVista = fotos.map((i) => this.urlDe(i.url || i.thumb_url));
    this.miniaturasVista = fotos.map((i) => this.urlDe(i.thumb_url || i.url, 160));
    this.piesVista = fotos.map((i) => i.descripcion ?? '');
    this.indiceVista = Math.min(Math.max(0, indice), Math.max(0, fotos.length - 1));
    this.vistaImagen = this.urlsVista[this.indiceVista] || null;
  }

  cerrarVistaImagen(): void {
    this.vistaImagen = null;
    this.urlsVista = [];
    this.miniaturasVista = [];
    this.piesVista = [];
    this.indiceVista = 0;
  }

  identificarProducto(_indice: number, producto: ProductoAdmin): number {
    return producto.id_producto;
  }

  identificarImagen(_indice: number, imagen: ImagenProducto): number {
    return imagen.id_imagen;
  }

  identificarFotoPendiente(_indice: number, foto: FotoPendiente): string {
    return foto.vista;
  }
}
