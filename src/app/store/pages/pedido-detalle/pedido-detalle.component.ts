import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, switchMap, takeUntil } from 'rxjs';
import { PASOS_PEDIDO, PedidoService } from '../../service/pedido.service';
import { CatalogoService } from '../../service/catalogo.service';
import { CartService } from '../../service/cart.service';
import { AlertService, escapeHtml } from '../../../shared/services/alert.service';
import { mensajeDeError } from '../../../shared/utils/errores-http.util';
import { descargarArchivo } from '../../../shared/utils/descargar-archivo';
import { EstadoPedido, Pedido, PedidoItem } from '../../models/tienda.models';
import { EMPRESA_TIENDA, urlWhatsapp } from '../../config/empresa-tienda.config';
import { CountUpDirective } from '../../../shared/ui/count-up.directive';
import { RevealDirective } from '../../../shared/ui/reveal.directive';
import { FechaEsPipe } from '../pedidos/fecha-es.pipe';

@Component({
  selector: 'app-pedido-detalle',
  standalone: true,
  imports: [CommonModule, RouterLink, CountUpDirective, RevealDirective, FechaEsPipe],
  templateUrl: './pedido-detalle.component.html',
  styleUrl: './pedido-detalle.component.css',
})
export class PedidoDetalleComponent implements OnInit, OnDestroy {

  private readonly pedidoService = inject(PedidoService);
  private readonly catalogo = inject(CatalogoService);
  private readonly cart = inject(CartService);
  private readonly alerta = inject(AlertService);
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destruir$ = new Subject<void>();

  readonly pasos = PASOS_PEDIDO;

  pedido?: Pedido;
  cargando = true;
  error = false;

  ngOnInit(): void {
    this.ruta.paramMap
      .pipe(
        takeUntil(this.destruir$),
        switchMap((params) => {
          this.cargando = true;
          this.error = false;
          return this.pedidoService.detalle(Number(params.get('id')));
        }),
      )
      .subscribe({
        next: (pedido) => {
          this.pedido = pedido;
          this.cargando = false;
        },
        error: () => {
          this.cargando = false;
          this.error = true;
        },
      });
  }

  ngOnDestroy(): void {
    this.destruir$.next();
    this.destruir$.complete();
  }

  /** Descargando el PDF del comprobante (bloquea el botón). */
  descargandoComprobante = false;

  /** «Descargar boleta» / «Descargar factura» según lo que pidió el comprador. */
  get textoDescargaComprobante(): string {
    return this.pedido?.comprobante?.tipo === 'factura' || this.pedido?.tipo_comprobante?.toLowerCase() === 'factura'
      ? 'Descargar factura'
      : 'Descargar boleta';
  }

  descargarComprobante(): void {
    const pedido = this.pedido;
    const comprobante = pedido?.comprobante;
    if (!pedido || !comprobante?.puede_descargar || this.descargandoComprobante) return;
    this.descargandoComprobante = true;
    this.pedidoService.descargarComprobante(pedido.id_pedido).subscribe({
      next: (pdf) => {
        this.descargandoComprobante = false;
        descargarArchivo(pdf, `${comprobante.numero_formateado ?? `comprobante-${pedido.codigo}`}.pdf`);
      },
      error: () => {
        this.descargandoComprobante = false;
        this.alerta.toast({ type: 'error', title: 'No pudimos descargar tu comprobante. Inténtalo de nuevo en unos minutos.' });
      },
    });
  }

  get cancelado(): boolean {
    return this.pedido?.estado === 'cancelado';
  }

  get pasoActual(): number {
    return this.pedido ? this.pedidoService.indicePaso(this.pedido.estado) : 0;
  }

  /**
   * En línea solo se cancela lo que todavía no se cobró. Un pedido pagado ya
   * tiene su venta: la devolución se coordina con la tienda.
   */
  get puedeCancelar(): boolean {
    return this.pedido?.estado === 'pendiente';
  }

  get pagoConfirmado(): boolean {
    return this.pedido?.estado === 'pagado';
  }

  // ---------------------------------------------------- presentación (solo vista)

  /** Enlace de WhatsApp con el código del pedido ya escrito en el mensaje. */
  get waAyuda(): string {
    const codigo = this.pedido?.codigo;
    return urlWhatsapp(`Hola ${EMPRESA_TIENDA.nombreCorto}, necesito ayuda con mi pedido ${codigo ?? ''}`.trim());
  }

  /** Paso del seguimiento en el que está el pedido (undefined si su estado no es del flujo normal). */
  get etapaActual(): (typeof PASOS_PEDIDO)[number] | undefined {
    return this.pasos[this.pasoActual];
  }

  /** Fecha del estado actual en el historial (el «último movimiento» del seguimiento). */
  get ultimoMovimiento(): string | undefined {
    return this.pedido ? this.fechaDe(this.pedido.estado) : undefined;
  }

  imagen(item: PedidoItem): string {
    return this.catalogo.urlImagen(item.imagen, 160);
  }

  /** Fecha registrada en el historial para un estado del timeline. */
  fechaDe(estado: EstadoPedido): string | undefined {
    return this.pedido?.historial.find((h) => h.estado === estado)?.fecha;
  }

  comentarioDe(estado: EstadoPedido): string | undefined {
    return this.pedido?.historial.find((h) => h.estado === estado)?.comentario;
  }

  async cancelar(): Promise<void> {
    if (!this.pedido) return;

    const resultado = await this.alerta.confirm({
      title: '¿Cancelar este pedido?',
      allowHtml: true,
      message: `Se anulará el pedido <strong>${escapeHtml(this.pedido.codigo)}</strong>. Esta acción no se puede deshacer.`,
      confirmText: 'Sí, cancelar',
      cancelText: 'No, mantenerlo',
    });

    if (!resultado.isConfirmed) return;

    this.pedidoService.cancelar(this.pedido.id_pedido).subscribe({
      next: (pedido) => {
        this.pedido = pedido;
        this.alerta.toast({ type: 'success', title: 'Pedido cancelado' });
      },
      error: (err) =>
        this.alerta.error({
          title: 'No pudimos cancelar el pedido',
          message: mensajeDeError(err, 'Comunícate con nosotros para gestionarlo.'),
        }),
    });
  }

  /** Vuelve a poner en el carrito todos los productos del pedido. */
  volverAComprar(): void {
    if (!this.pedido) return;

    const items = this.pedido.items.filter((item) => !!item.id_producto);
    if (items.length === 0) return;

    let pendientes = items.length;
    this.alerta.loading('Agregando productos…');

    items.forEach((item) => {
      this.cart.agregar(item.id_producto!, item.cantidad).subscribe({
        next: () => this.finalizarRecompra(--pendientes),
        error: () => this.finalizarRecompra(--pendientes),
      });
    });
  }

  private finalizarRecompra(pendientes: number): void {
    if (pendientes > 0) return;
    this.alerta.close();
    this.alerta.toast({ type: 'success', title: 'Productos agregados al carrito' });
    this.router.navigate(['/store/carrito']);
  }
}
