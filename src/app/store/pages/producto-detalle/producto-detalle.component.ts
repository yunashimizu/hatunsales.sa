import { Component, ElementRef, NgZone, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subject, switchMap, takeUntil } from 'rxjs';
import { EstrellasComponent } from '../../components/estrellas/estrellas.component';
import { ProductoCardComponent } from '../../components/producto-card/producto-card.component';
import { CatalogoService } from '../../service/catalogo.service';
import { CuentaTiendaService } from '../../service/cuenta.service';
import { AccionesTiendaService } from '../../service/acciones.service';
import { AlertService } from '../../../shared/services/alert.service';
import { ImagenProducto, ProductoDetalle, ProductoTienda, ResenaTienda } from '../../models/tienda.models';
import { urlWhatsapp } from '../../config/empresa-tienda.config';
import { RevealDirective } from '../../../shared/ui/reveal.directive';
import { SpotlightDirective } from '../../../shared/ui/spotlight.directive';
import { VisorImagenComponent } from '../../../shared/components/visor-imagen/visor-imagen.component';
import { srcsetImagen, urlImagenAncho } from '../../../shared/utils/media-url.util';
import { ConfianzaProductoComponent } from './confianza-producto.component';
import { FichaEsqueletoComponent } from './ficha-esqueleto.component';
import { FormularioResenaComponent } from './formulario-resena.component';
import { NivelStockComponent } from './nivel-stock.component';
import { OpinionesProductoComponent } from './opiniones-producto.component';
import { StockSucursalesComponent } from './stock-sucursales.component';
import { UnidadMedidaPipe } from '../../../shared/ui/unidad-medida.pipe';

@Component({
  selector: 'app-producto-detalle',
  standalone: true,
  imports: [
    CommonModule, FormsModule, RouterLink, EstrellasComponent, ProductoCardComponent,
    RevealDirective, SpotlightDirective, ConfianzaProductoComponent, FichaEsqueletoComponent, FormularioResenaComponent,
    NivelStockComponent, OpinionesProductoComponent, StockSucursalesComponent, UnidadMedidaPipe, VisorImagenComponent,
  ],
  templateUrl: './producto-detalle.component.html',
  styleUrl: './producto-detalle.component.css',
})
export class ProductoDetalleComponent implements OnInit, OnDestroy {

  private readonly catalogo = inject(CatalogoService);
  private readonly cuenta = inject(CuentaTiendaService);
  private readonly acciones = inject(AccionesTiendaService);
  private readonly alerta = inject(AlertService);
  private readonly ruta = inject(ActivatedRoute);
  private readonly zona = inject(NgZone);
  private readonly destruir$ = new Subject<void>();

  producto?: ProductoDetalle;
  resenas: ResenaTienda[] = [];
  imagenActiva?: ImagenProducto;
  cantidad = 1;
  pestana: 'descripcion' | 'especificaciones' | 'sucursales' | 'opiniones' = 'descripcion';
  cargando = true;
  noEncontrado = false;

  // Visor a pantalla completa (se alimenta una vez por producto: arreglos nuevos en cada
  // revisión harían que el visor se reinicie)
  visorAbierto = false;
  indiceVisor = 0;
  urlsVisor: string[] = [];
  miniaturasVisor: string[] = [];
  piesVisor: string[] = [];
  readonly sinFotos: string[] = [];

  private pista: HTMLElement | null = null;
  private cuadro = 0;

  nuevaResena = { calificacion: 5, titulo: '', comentario: '' };
  enviandoResena = false;

  private favoritos = new Set<number>();

  ngOnInit(): void {
    this.ruta.params
      .pipe(
        takeUntil(this.destruir$),
        switchMap((params) => {
          const id = Number(params['id']);
          this.prepararVista(id);
          this.cargarResenas(id);
          return this.catalogo.detalle(id);
        }),
      )
      .subscribe({
        next: (detalle) => {
          this.producto = detalle;
          this.imagenActiva = detalle.imagenes.find((i) => i.is_primary) ?? detalle.imagenes[0];
          this.fijarGaleria();
          this.cargando = false;
        },
        error: () => {
          this.cargando = false;
          if (!this.producto) this.noEncontrado = true;
        },
      });

    this.cuenta.favoritos$.pipe(takeUntil(this.destruir$)).subscribe((ids) => (this.favoritos = ids));
  }

  ngOnDestroy(): void {
    if (this.cuadro) cancelAnimationFrame(this.cuadro);
    this.soltarPista();
    this.destruir$.next();
    this.destruir$.complete();
  }

  get autenticado(): boolean {
    return this.acciones.autenticado;
  }

  get esFavorito(): boolean {
    return !!this.producto && this.favoritos.has(this.producto.id_producto);
  }

  get ahorro(): number {
    if (!this.producto) return 0;
    return Math.max(0, this.producto.precio - this.producto.precio_final);
  }

  get stockTotal(): number {
    return this.producto?.stock ?? 0;
  }

  get maximo(): number {
    return Math.max(1, this.stockTotal);
  }

  // ------------------------------------------- getters de presentación (sin lógica de negocio)

  /** Porcentaje de rebaja calculado con los mismos precios que se muestran (igual que la tarjeta). */
  get porcentaje(): number {
    const p = this.producto;
    if (!p || !(p.precio > 0) || p.precio_final >= p.precio) return 0;
    return Math.round((1 - p.precio_final / p.precio) * 100);
  }

  /** Subtotal de la selección actual (la cantidad puede estar vacía mientras se escribe). */
  get subtotal(): number {
    return (Number(this.cantidad) || 0) * (this.producto?.precio_final ?? 0);
  }

  /** Enlace de WhatsApp para consultar este producto. */
  get urlConsulta(): string {
    const p = this.producto;
    if (!p) return urlWhatsapp();
    const sku = p.sku ? ` (SKU ${p.sku})` : '';
    return urlWhatsapp(`Hola, quisiera información de ${p.nombre}${sku}`);
  }

  /** Mismos umbrales que el resto de la ficha: más de 5 = bien, de 1 a 5 = bajo, 0 = agotado. */
  claseStock(unidades: number): 'ok' | 'bajo' | 'agotado' {
    if (unidades > 5) return 'ok';
    return unidades > 0 ? 'bajo' : 'agotado';
  }

  // ----------------------------------------------------------------- galería

  porImagen = (_: number, imagen: ImagenProducto): number => imagen.id_imagen;

  /** Foto del carrusel: el navegador elige entre 480, 800 y 1200 px según su pantalla. */
  srcDiapositiva(imagen: ImagenProducto): string {
    return this.catalogo.urlImagen(urlImagenAncho(imagen.url, 800));
  }

  srcsetDiapositiva(imagen: ImagenProducto): string {
    return srcsetImagen(imagen.url, [480, 800, 1200]);
  }

  /** Miniatura de la tira: se pide a 160 px y sin recorte (la tira la dibuja entera dentro del cuadro). */
  imagenUrl(imagen: ImagenProducto): string {
    return this.catalogo.urlImagen(urlImagenAncho(imagen.thumb_url || imagen.url, 160));
  }

  miniaturaSrcset(imagen: ImagenProducto): string {
    const doble = urlImagenAncho(imagen.thumb_url || imagen.url, 320);
    return doble && doble !== this.imagenUrl(imagen) ? `${doble} 2x` : '';
  }

  /** Posición (1, 2, 3…) de la foto mostrada, para el contador. */
  get indiceImagen(): number {
    const fotos = this.producto?.imagenes ?? [];
    const i = fotos.findIndex((f) => f.id_imagen === this.imagenActiva?.id_imagen);
    return i >= 0 ? i + 1 : 1;
  }

  elegirImagen(imagen: ImagenProducto): void {
    this.imagenActiva = imagen;
    this.desplazarA(this.indiceDe(imagen));
  }

  anterior(evento?: Event): void {
    evento?.preventDefault();
    this.irAFoto(this.indiceImagen - 2);
  }

  siguiente(evento?: Event): void {
    evento?.preventDefault();
    this.irAFoto(this.indiceImagen);
  }

  abrirVisor(indice: number): void {
    this.indiceVisor = indice;
    this.visorAbierto = true;
  }

  cerrarVisor(): void {
    this.visorAbierto = false;
  }

  /** Lo que se mira en el visor queda también en el carrusel al cerrarlo. */
  alCambiarFotoVisor(indice: number): void {
    this.indiceVisor = indice;
    const imagen = this.producto?.imagenes[indice];
    if (!imagen) return;
    this.imagenActiva = imagen;
    this.desplazarA(indice, false);
  }

  /** Recibe la pista del carrusel (existe solo con el producto ya cargado) y escucha su desplazamiento. */
  @ViewChild('pista')
  set pistaRef(ref: ElementRef<HTMLElement> | undefined) {
    this.soltarPista();
    this.pista = ref?.nativeElement ?? null;
    // Fuera de Angular: un desplazamiento dispara decenas de eventos por segundo.
    if (this.pista) this.zona.runOutsideAngular(() => this.pista!.addEventListener('scroll', this.alDesplazar, { passive: true }));
  }

  private readonly alDesplazar = (): void => {
    if (this.cuadro) return;
    this.cuadro = requestAnimationFrame(() => {
      this.cuadro = 0;
      const pista = this.pista;
      const fotos = this.producto?.imagenes ?? [];
      if (!pista || !pista.clientWidth || !fotos.length) return;

      const indice = Math.min(fotos.length - 1, Math.max(0, Math.round(pista.scrollLeft / pista.clientWidth)));
      // Solo cuando cambia de foto se vuelve a Angular (el contador, los puntos y las miniaturas).
      if (fotos[indice].id_imagen !== this.imagenActiva?.id_imagen) {
        this.zona.run(() => (this.imagenActiva = fotos[indice]));
      }
    });
  };

  private soltarPista(): void {
    this.pista?.removeEventListener('scroll', this.alDesplazar);
    this.pista = null;
  }

  private indiceDe(imagen: ImagenProducto): number {
    return Math.max(0, (this.producto?.imagenes ?? []).findIndex((f) => f.id_imagen === imagen.id_imagen));
  }

  private irAFoto(indice: number): void {
    const fotos = this.producto?.imagenes ?? [];
    if (indice < 0 || indice >= fotos.length) return;
    this.imagenActiva = fotos[indice];
    this.desplazarA(indice);
  }

  private desplazarA(indice: number, suave = true): void {
    const pista = this.pista;
    if (!pista) return;
    const sinMovimiento = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    pista.scrollTo({ left: indice * pista.clientWidth, behavior: suave && !sinMovimiento ? 'smooth' : 'instant' });
  }

  /** Alimenta el visor y deja el carrusel en la foto inicial (también al pasar de un producto a otro). */
  private fijarGaleria(): void {
    const fotos = this.producto?.imagenes ?? [];
    this.urlsVisor = fotos.map((f) => this.catalogo.urlImagen(urlImagenAncho(f.url, 1600)));
    this.miniaturasVisor = fotos.map((f) => this.catalogo.urlImagen(urlImagenAncho(f.thumb_url || f.url, 160)));
    this.piesVisor = fotos.map((f) => f.descripcion ?? '');
    this.visorAbierto = false;
    setTimeout(() => this.desplazarA(this.imagenActiva ? this.indiceDe(this.imagenActiva) : 0, false));
  }

  cambiarCantidad(delta: number): void {
    const nueva = this.cantidad + delta;
    if (nueva < 1 || nueva > this.maximo) return;
    this.cantidad = nueva;
  }

  agregarAlCarrito(): void {
    if (!this.producto || this.stockTotal <= 0) return;
    void this.acciones.agregarAlCarrito(this.producto, this.cantidad);
  }

  alternarFavorito(): void {
    if (!this.producto) return;
    void this.acciones.alternarFavorito(this.producto);
  }

  agregarRelacionado(producto: ProductoTienda): void {
    void this.acciones.agregarAlCarrito(producto);
  }

  favoritoRelacionado(producto: ProductoTienda): boolean {
    return this.favoritos.has(producto.id_producto);
  }

  alternarFavoritoRelacionado(producto: ProductoTienda): void {
    void this.acciones.alternarFavorito(producto);
  }

  compartir(): void {
    const url = window.location.href;

    if (navigator.share) {
      void navigator.share({ title: this.producto?.nombre, url });
      return;
    }

    void navigator.clipboard.writeText(url);
    this.alerta.toast({ type: 'success', title: 'Enlace copiado' });
  }

  enviarResena(): void {
    if (!this.producto) return;

    this.enviandoResena = true;
    this.cuenta
      .guardarResena(
        this.producto.id_producto,
        this.nuevaResena.calificacion,
        this.nuevaResena.titulo || undefined,
        this.nuevaResena.comentario || undefined,
      )
      .subscribe({
        next: () => {
          this.enviandoResena = false;
          this.nuevaResena = { calificacion: 5, titulo: '', comentario: '' };
          this.alerta.toast({ type: 'success', title: 'Gracias por tu opinión' });
          this.cargarResenas(this.producto!.id_producto);
        },
        error: (err) => {
          this.enviandoResena = false;
          this.alerta.error({
            title: 'No pudimos guardar tu reseña',
            message: err?.error?.message ?? 'Inténtalo nuevamente en unos minutos.',
          });
        },
      });
  }

  imagenAlternativa(evento: Event): void {
    (evento.target as HTMLImageElement).src = 'assets/img/producto-sin-imagen.svg';
  }

  // --------------------------------------------------------------- privados

  /** Preview desde card (si hay) + estado inicial antes de hidratar con el API. */
  private prepararVista(id: number): void {
    this.noEncontrado = false;
    this.cantidad = 1;
    this.pestana = 'descripcion';

    const preview = this.catalogo.tomarPreview(id);
    if (preview) {
      this.producto = {
        ...preview,
        imagenes: preview.imagen
          ? [{ id_imagen: 0, url: preview.imagen, is_primary: true }]
          : [],
        especificaciones: [],
        stock_sucursales: [],
        relacionados: [],
      };
      this.imagenActiva = this.producto.imagenes[0];
      this.fijarGaleria();
      this.cargando = false;
    } else {
      this.cargando = true;
      this.producto = undefined;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  private cargarResenas(id: number): void {
    this.catalogo.resenas(id).pipe(takeUntil(this.destruir$)).subscribe((r) => (this.resenas = r));
  }
}
