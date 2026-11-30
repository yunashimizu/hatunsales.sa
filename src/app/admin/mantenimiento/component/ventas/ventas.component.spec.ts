import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { AuthService } from '../../../../auth/service/auth.service';
import { AlertService } from '../../../../shared/services/alert.service';
import { NotificationService } from '../../../../shared/services/notification.service';
import { SonidoCajaService } from '../../../../shared/services/sonido-caja.service';
import { ReceptorService } from '../../../service/receptor.service';
import { PuntoVentaService } from '../../../service/punto-venta.service';
import { CajaSesionService } from '../../../service/caja-sesion.service';
import { SeguimientoComprobanteService } from '../../../service/seguimiento-comprobante.service';
import { CotizacionService } from '../../../service/cotizacion.service';
import { ConfiguracionFiscalService } from '../../../service/configuracion-fiscal.service';
import { SolicitudVenta } from '../../../service/punto-venta.service';
import { PreviewComprobante, TIPO_FACTURA } from '../../../models/admin.models';
import { CATALOGO_RESPALDO, UnidadMedidaService } from '../../../service/unidad-medida.service';
import { ComprobanteService } from '../../../service/comprobante.service';
import { VentasComponent } from './ventas.component';
import { BorradorTicket, guardarBorrador, leerBorrador } from './borrador-ticket';


describe('VentasComponent', () => {
  let fixture: ComponentFixture<VentasComponent>;
  let component: VentasComponent;
  let previewServicio: ReturnType<typeof vi.fn>;
  let imprimirMock: ReturnType<typeof vi.fn<(...args: any[]) => any>>;
  let descargaMock: ReturnType<typeof vi.fn<(...args: any[]) => any>>;
  let puntoVentaMock: Record<string, any>;
  let sonidoMock: { ok: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn>; aviso: ReturnType<typeof vi.fn>; activo: () => boolean; alternar: ReturnType<typeof vi.fn> };

  function crearPreview(descuento: number): PreviewComprobante {
    return {
      emisor: { ruc: '20610206337', razon_social: 'EMISOR', direccion: '', ubicacion: '', logo_url: '' },
      id_tipo: 2,
      tipo_nombre: 'BOLETA',
      serie: 'BB01',
      numero: 1,
      numero_formateado: 'BB01-1',
      fecha_de_emision: '19-10-2026',
      fecha_de_vencimiento: '19-10-2026',
      moneda: { id_moneda: 1, nombre: 'Soles', simbolo: 'S/' },
      receptor: {
        origen: 'generico',
        tipo: 'cliente',
        tipo_documento: 0,
        numero_documento: '00000000',
        denominacion: 'CLIENTES VARIOS',
        direccion: '',
        email: '',
        telefono: '',
        admite_factura: false,
      },
      items: [{
        id_producto: 1,
        codigo: 'CEM',
        codigo_producto_sunat: '10000000',
        unidad_de_medida: 'NIU',
        descripcion: 'CEMENTO',
        cantidad: 2,
        valor_unitario: 8.305,
        precio_unitario: 10,
        descuento,
        subtotal: 16.61,
        igv: 2.99,
        total: 19.6,
        tipo_de_igv: 1,
      }],
      porcentaje_igv: 18,
      totales: { gravada: 16.61, exonerada: 0, inafecta: 0, descuento, igv: 2.99, total: 19.6 },
      importe_en_letras: 'DIECINUEVE CON 60/100 SOLES',
      observaciones: '',
      advertencias: [],
    };
  }

  /** 2 cementos a S/ 10 con S/ 0.20 c/u (19.60) + recargo del 3 % por tarjeta (0.59) como línea de servicio. */
  function crearPreviewConRecargo(): PreviewComprobante {
    const base = crearPreview(0.4);
    return {
      ...base,
      items: [
        ...base.items,
        {
          codigo: 'RECARGO-TARJETA',
          codigo_producto_sunat: '10000000',
          unidad_de_medida: 'ZZ',
          descripcion: 'RECARGO POR PAGO CON TARJETA (3%)',
          cantidad: 1,
          valor_unitario: 0.5,
          precio_unitario: 0.59,
          descuento: 0,
          subtotal: 0.5,
          igv: 0.09,
          total: 0.59,
          tipo_de_igv: 1,
        },
      ],
      totales: { gravada: 17.11, exonerada: 0, inafecta: 0, descuento: 0.4, igv: 3.08, total: 20.19 },
      recargo_tarjeta: { porcentaje: 3, base_tarjeta: 19.6, monto: 0.59, total_sin_recargo: 19.6 },
    };
  }

  const seguimientoMock = { seguir: vi.fn() };
  const comprobantesMock = {
    descargarPdf: vi.fn((_id: number, _formato?: string) => of(new Blob(['%PDF'], { type: 'application/pdf' }))),
  };

  beforeEach(async () => {
    localStorage.clear(); // el borrador del ticket vive aquí: cada prueba parte limpia
    seguimientoMock.seguir.mockClear();
    comprobantesMock.descargarPdf.mockClear();
    imprimirMock = vi.fn();
    descargaMock = vi.fn();
    previewServicio = vi.fn((solicitud: SolicitudVenta) =>
      of(crearPreview(Number(solicitud.items[0]?.descuento ?? 0) * 2)),
    );
    puntoVentaMock = {
      buscarProductos: vi.fn(() => of([])),
      porCodigoBarras: vi.fn(),
      tieneCatalogo: false,
      filtrarLocal: () => [],
      cargarCatalogo: () => of(null),
      preview: previewServicio,
      metodosPago: () => of([]),
      cuentasBancarias: () => of([]),
      pasarelaCaja: () => of(null),
      iniciarYape: () => of(null),
      verificarYape: () => of(null),
      lineaCredito: vi.fn(() => of(null)),
      nuevaClaveIdempotencia: () => 'key',
      descontarStockLocal: () => undefined,
      registrar: vi.fn(() => of({
        id_venta: 1,
        fecha: '2026-10-20',
        origen: 'mostrador',
        cliente_denominacion: 'CLIENTES VARIOS',
        subtotal: 17.11,
        igv: 3.08,
        total: 20.19,
        recargo_tarjeta: 0.59,
      })),
    };
    sonidoMock = { ok: vi.fn(), error: vi.fn(), aviso: vi.fn(), activo: () => true, alternar: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [VentasComponent],
      providers: [
        provideRouter([]),
        { provide: SonidoCajaService, useValue: sonidoMock },
        { provide: ReceptorService, useValue: {} },
        { provide: PuntoVentaService, useValue: puntoVentaMock },
        { provide: SeguimientoComprobanteService, useValue: seguimientoMock },
        { provide: ComprobanteService, useValue: comprobantesMock },
        { provide: AlertService, useValue: {
          toast: () => undefined,
          confirm: async () => ({ isConfirmed: true }),
          // Los dos métodos reales: por dentro llaman a «confirm», que aquí es el doble.
          confirmar: AlertService.prototype.confirmar,
          confirmarPeligro: AlertService.prototype.confirmarPeligro,
          error: async () => undefined,
          warning: () => undefined,
        } },
        { provide: CajaSesionService, useValue: {} },
        { provide: CotizacionService, useValue: {} },
        { provide: ConfiguracionFiscalService, useValue: {} },
        { provide: ActivatedRoute, useValue: { queryParamMap: of({ get: () => null }) } },
        { provide: Router, useValue: {} },
        { provide: AuthService, useValue: { puedeEditarCatalogo: () => true, getSesion: () => ({ idUsuario: 5 }) } },
        { provide: UnidadMedidaService, useValue: {
          mapa: new Map(CATALOGO_RESPALDO.unidades.map((u) => [u.codigo, u])),
          cargar: () => of(CATALOGO_RESPALDO),
        } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(VentasComponent);
    component = fixture.componentInstance;
    // El envío a la impresora se sustituye (jsdom no imprime); la descarga real se observa en el enlace.
    (component as any).imprimirDocumento = imprimirMock;
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:ticket');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      descargaMock(this.download);
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it('dispara la búsqueda al enfocar cuando ya hay texto escrito', () => {
    component.textoProducto = 'caña de pescar';
    const escribir = vi.spyOn(component, 'alEscribirProducto');
    // buscarProducto$ es privado: se espía la emisión directa que hace alEnfocarProducto
    const buscar = vi.spyOn((component as any).buscarProducto$, 'next');

    component.alEnfocarProducto();

    expect(escribir).not.toHaveBeenCalled();
    expect(buscar).toHaveBeenCalledWith('caña de pescar');
    expect(component.textoProducto.trim()).toBe('caña de pescar');
  });

  it('no activa la búsqueda si el campo está vacío al enfocar', () => {
    component.textoProducto = '   ';
    const escribir = vi.spyOn(component, 'alEscribirProducto');
    const buscar = vi.spyOn((component as any).buscarProducto$, 'next');

    component.alEnfocarProducto();

    expect(escribir).not.toHaveBeenCalled();
    expect(buscar).not.toHaveBeenCalled();
  });

  it('muestra el preview vigente con descuento por unidad y bloquea el cobro durante el recálculo', async () => {
    component.lineas = [{
      id_producto: 1,
      descripcion: 'CEMENTO',
      sku: 'CEM',
      unidad_medida: 'NIU',
      cantidad: 2,
      precio_unitario: 10,
      descuento: 0.2,
      stock_disponible: 10,
    }];
    component.metodosPago = [{ id_metodo: 1, nombre: 'Efectivo', tipo: 'efectivo' }];
    component.lineasPago[0].id_metodo = 1;
    component.lineasPago[0].monto = 19.6;
    component.preview = crearPreview(0.4);

    expect(component.total).toBe(19.6);
    expect(component.puedeEmitir).toBe(true);

    (component as any).escucharRecalculo();
    component.pedirRecalculoPublico();

    // La vista previa anterior no desaparece mientras se recalcula (se atenúa) y el total
    // sigue a la vista con la estimación local; lo que se bloquea es el cobro.
    expect(component.preview).not.toBeNull();
    expect(component.calculandoPreview).toBe(true);
    expect(component.total).toBe(19.6);
    expect(component.puedeEmitir).toBe(false);

    await new Promise((resolve) => setTimeout(resolve, 260));

    expect(previewServicio).toHaveBeenCalledWith(expect.objectContaining({
      items: [expect.objectContaining({ cantidad: 2, descuento: 0.2 })],
    }));
    expect(component.preview?.items[0].descuento).toBe(0.4);
    expect(component.total).toBe(19.6);
    expect(component.calculandoPreview).toBe(false);
    expect(component.puedeEmitir).toBe(true);
  });

  it('muestra el error del preview y no permite emitir con un cálculo fallido', async () => {
    component.lineas = [{
      id_producto: 1,
      descripcion: 'CEMENTO',
      sku: 'CEM',
      unidad_medida: 'NIU',
      cantidad: 2,
      precio_unitario: 10,
      descuento: 0.2,
      stock_disponible: 10,
    }];
    component.metodosPago = [{ id_metodo: 1, nombre: 'Efectivo', tipo: 'efectivo' }];
    component.lineasPago[0].id_metodo = 1;
    component.lineasPago[0].monto = 19.6;
    component.preview = crearPreview(0.4);
    previewServicio.mockReturnValue(
      throwError(() => ({ error: { message: 'No se pudo validar el comprobante' } })),
    );

    (component as any).escucharRecalculo();
    component.pedirRecalculoPublico();
    await new Promise((resolve) => setTimeout(resolve, 260));

    expect(component.preview).toBeNull();
    expect(component.errorPreview).toBe('No se pudo validar el comprobante');
    expect(component.calculandoPreview).toBe(false);
    expect(component.puedeEmitir).toBe(false);

    const alerta = TestBed.inject(AlertService);
    const mostrarError = vi.spyOn(alerta, 'error');
    component.cobrar();

    expect(mostrarError).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Comprobante inválido',
      message: 'No se pudo validar el comprobante',
    }));
  });

  it('no convierte un fallo de búsqueda de productos en un resultado vacío', () => {
    component.textoProducto = 'cemento';
    puntoVentaMock['buscarProductos'].mockReturnValue(
      throwError(() => ({ error: { message: 'Servidor no disponible' }, status: 503 })),
    );

    (component as any).resolverBusquedaPorNombre('cemento');

    expect(component.errorBusquedaProducto).toBe('Servidor no disponible');
    expect(component.busquedaFallida).toBeNull();
    expect(component.sugerenciasProducto).toEqual([]);
  });

  it('el botón de reintento repite la misma búsqueda de producto', async () => {
    puntoVentaMock['buscarProductos']
      .mockReturnValueOnce(
        throwError(() => ({ error: { message: 'Servidor no disponible' }, status: 503 })),
      )
      .mockReturnValueOnce(of([]));
    component.textoProducto = 'cemento';
    (component as any).escucharBusquedaProducto();

    component.alEnfocarProducto();
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(component.errorBusquedaProducto).toBe('Servidor no disponible');

    component.alEnfocarProducto();
    await new Promise((resolve) => setTimeout(resolve, 80));

    expect(puntoVentaMock['buscarProductos']).toHaveBeenCalledTimes(2);
    expect(component.errorBusquedaProducto).toBe('');
  });

  it('no interpreta una falla de consulta de crédito como crédito inactivo', () => {
    puntoVentaMock['lineaCredito'].mockReturnValue(
      throwError(() => ({ error: { message: 'No se pudo consultar el crédito' }, status: 503 })),
    );
    component.receptor = {
      origen: 'base',
      tipo: 'cliente',
      id_cliente: 8,
      tipo_documento: 1,
      numero_documento: '12345678',
      denominacion: 'Cliente',
      direccion: '',
      email: '',
      telefono: '',
      admite_factura: false,
    };
    component.metodosPago = [{ id_metodo: 9, nombre: 'Crédito', tipo: 'credito' }];
    component.lineasPago[0].id_metodo = 9;
    component.lineasPago[0].monto = 10;

    component.cargarLineaCredito();

    expect(component.lineaCredito).toBeNull();
    expect(component.errorLineaCredito).toBe('No se pudo consultar el crédito');
    expect((component as any).validarCreditoAntesDeCobrar()).toContain('No se pudo verificar el crédito');
  });

  describe('hoja de la vista previa', () => {
    it('sin vista previa no hay hoja', () => {
      component.preview = null;
      expect(component.hojaPreview).toBeNull();
    });

    it('convierte la vista previa en la hoja del comprobante (título del PDF y fecha dd/mm/aaaa)', () => {
      component.preview = crearPreview(0);
      const hoja = component.hojaPreview!;
      expect(hoja.titulo).toBe('BOLETA DE VENTA ELECTRÓNICA');
      expect(hoja.fechaEmision).toBe('19/10/2026');
      expect(hoja.cliente.nombre).toBe('CLIENTES VARIOS');
      expect(hoja.items).toHaveLength(1);
    });

    it('está memoizada: no se reconstruye en cada detección, solo cuando llega otra vista previa', () => {
      component.preview = crearPreview(0);
      const primera = component.hojaPreview;
      expect(component.hojaPreview).toBe(primera);
      expect(component.hojaPreview).toBe(primera);

      component.preview = crearPreview(0.4);
      const segunda = component.hojaPreview;
      expect(segunda).not.toBe(primera);
      expect(component.hojaPreview).toBe(segunda);

      component.preview = null;
      expect(component.hojaPreview).toBeNull();
    });

    it('pinta la hoja con el subtítulo nuevo, el recargo fuera de la hoja y el atenuado mientras recalcula', () => {
      component.lineas = [{
        id_producto: 1, descripcion: 'CEMENTO', sku: 'CEM', unidad_medida: 'NIU',
        cantidad: 2, precio_unitario: 10, descuento: 0.2, stock_disponible: 10,
      }];
      component.preview = crearPreviewConRecargo();
      component.calculandoPreview = true;
      // Solo interesa pintar la vista previa: se omite la carga inicial (series, métodos de pago, catálogo…).
      for (const carga of ['cargarMetodosPago', 'cargarSeriesFiscales', 'cargarContextoPos', 'cargarChipCaja']) {
        vi.spyOn(component as any, carga).mockImplementation(() => undefined);
      }
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      const hoja = el.querySelector('app-hoja-comprobante .hoja');
      expect(hoja).not.toBeNull();
      expect(hoja!.getAttribute('aria-label')).toBe('Vista previa del comprobante');
      expect(el.querySelector('.pv-hoja')!.getAttribute('aria-busy')).toBe('true');
      expect(el.querySelector('.pv-hoja')!.classList).toContain('pv-hoja--actualizando');
      expect(el.textContent).toContain('Es la hoja que se imprimirá. El número definitivo, el código QR y la hora se asignan al emitir.');
      expect(el.querySelector('.pv-hoja__recargo')!.textContent).toContain('Incluye recargo por tarjeta (3%): S/ 0.59');
      expect(hoja!.textContent).not.toContain('Incluye recargo por tarjeta');
      expect(el.querySelector('.adm-ticket')).toBeNull();
    });
  });

  describe('descuentos por unidad y recargo por tarjeta, en vivo', () => {
    const EFECTIVO = 1;
    const TARJETA = 2;

    function pago(idMetodo: number | null, monto: number | null) {
      return {
        id_metodo: idMetodo,
        monto,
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

    /** Cemento a S/ 10 c/u: el descuento por unidad y la cantidad son los que escribe el cajero. */
    function cargarCarrito(descuento: number | null, cantidad = 2, precio = 10) {
      component.lineas = [{
        id_producto: 1,
        descripcion: 'CEMENTO',
        sku: 'CEM',
        unidad_medida: 'NIU',
        cantidad,
        precio_unitario: precio,
        descuento,
        stock_disponible: 10,
      }];
    }

    beforeEach(() => {
      component.metodosPago = [
        { id_metodo: EFECTIVO, nombre: 'Efectivo', tipo: 'efectivo' },
        { id_metodo: TARJETA, nombre: 'Tarjeta', tipo: 'tarjeta' },
      ];
      component.lineasPago = [pago(EFECTIVO, null)];
    });

    it('el descuento se aplica por unidad y se ve al instante: cantidad × descuento, sin esperar al servidor', () => {
      cargarCarrito(0);
      component.preview = crearPreview(0);

      component.cambiarDescuento(component.lineas[0], 0.5);

      const linea = component.lineas[0];
      expect(component.descuentoUnitarioEfectivo(linea)).toBe(0.5);
      expect(component.descuentoTotalLinea(linea)).toBe(1);
      expect(component.subtotalLinea(linea)).toBe(19);
      expect(component.descuentoCarrito).toBe(1);
      // El servidor aún no respondió: el total ya refleja el cambio y la vista previa vieja sigue ahí.
      expect(component.total).toBe(19);
      expect(component.calculandoPreview).toBe(true);
      expect(component.preview).not.toBeNull();
    });

    it('admite descuentos con decimales y los multiplica por la cantidad', () => {
      cargarCarrito(0.2, 3, 12.5);
      expect(component.descuentoTotalLinea(component.lineas[0])).toBe(0.6);
      expect(component.subtotalLinea(component.lineas[0])).toBe(36.9);

      cargarCarrito(0.35, 7, 4.9);
      expect(component.descuentoTotalLinea(component.lineas[0])).toBe(2.45);
      expect(component.subtotalLinea(component.lineas[0])).toBe(31.85);
    });

    it('envía al servidor el descuento por unidad ya acotado al precio', () => {
      cargarCarrito(15, 2, 10);
      const linea = component.lineas[0];

      expect(component.descuentoExcede(linea)).toBe(true);
      expect(component.descuentoUnitarioEfectivo(linea)).toBe(10);
      expect(component.subtotalLinea(linea)).toBe(0);
      expect((component as any).armarSolicitud(false).items[0]).toMatchObject({ cantidad: 2, descuento: 10 });
    });

    it('correo al cliente: sin correo registrado viaja el escrito en el POS; con uno registrado, el del cliente manda', () => {
      cargarCarrito(0);
      component.enviarPorCorreo = true;
      component.correoCliente = ' caja@cliente.pe ';
      let solicitud = (component as any).armarSolicitud(false);
      expect(solicitud).toMatchObject({ enviar_cliente: true, correo_cliente: 'caja@cliente.pe' });

      component.receptor = { numero_documento: '00000000', email: 'registrado@cliente.pe' } as any;
      expect(component.correoRegistrado).toBe('registrado@cliente.pe');
      solicitud = (component as any).armarSolicitud(false);
      expect(solicitud.enviar_cliente).toBe(true);
      expect(solicitud.correo_cliente).toBeUndefined();
    });

    it('correo al cliente: sin comprobante electrónico no se envía nada y un correo mal escrito bloquea el cobro', () => {
      cargarCarrito(0);
      component.preview = crearPreview(0);
      component.lineasPago = [pago(EFECTIVO, null)];
      component.enviarPorCorreo = true;
      component.emitirComprobante = false;
      let solicitud = (component as any).armarSolicitud(false);
      expect(solicitud.enviar_cliente).toBe(false);
      expect(solicitud.correo_cliente).toBeUndefined();

      component.emitirComprobante = true;
      component.correoCliente = 'sin-arroba';
      expect(component.correoClienteValido).toBe(false);
      expect(component.puedeEmitir).toBe(false);
      component.correoCliente = '';
      expect(component.puedeEmitir).toBe(true);
      solicitud = (component as any).armarSolicitud(false);
      expect(solicitud.correo_cliente).toBeUndefined();
    });

    it('un descuento vacío o negativo cuenta como cero', () => {
      cargarCarrito(null);
      expect(component.descuentoTotalLinea(component.lineas[0])).toBe(0);
      component.cambiarDescuento(component.lineas[0], -3);
      expect(component.lineas[0].descuento).toBe(0);
    });

    it('con tarjeta estima el 3 % en el momento; con efectivo no hay recargo', () => {
      cargarCarrito(0.2);
      component.recargoTarjetaPct = 3;

      expect(component.recargoEstimado).toBe(0);
      expect(component.total).toBe(19.6);

      component.lineasPago = [pago(TARJETA, null)];
      expect(component.recargoEstimado).toBe(0.59);
      expect(component.total).toBe(20.19);
    });

    it('en pago mixto el recargo es solo sobre lo que queda para la tarjeta', () => {
      cargarCarrito(0.2);
      component.recargoTarjetaPct = 3;
      component.lineasPago = [pago(EFECTIVO, 10), pago(TARJETA, null)];

      expect(component.recargoEstimado).toBe(0.29);
      expect(component.total).toBe(19.89);
      // La tarjeta pasa lo que falta: 9.60 + 3 % = 9.89.
      expect(component.montoACobrarTarjeta(1)).toBe(9.89);
    });

    it('sin porcentaje del servidor no hay recargo ni recálculos al cambiar el pago', () => {
      cargarCarrito(0.2);
      component.recargoTarjetaPct = 0;
      component.lineasPago = [pago(TARJETA, null)];
      const recalcular = vi.spyOn(component as any, 'pedirRecalculo');

      component.alCambiarPago();

      expect(component.recargoEstimado).toBe(0);
      expect(recalcular).not.toHaveBeenCalled();
    });

    it('pide el cálculo solo cuando la tarjeta interviene en el cambio de pago', () => {
      cargarCarrito(0.2);
      component.recargoTarjetaPct = 3;
      const recalcular = vi.spyOn(component as any, 'pedirRecalculo');

      component.alCambiarPago(); // efectivo → efectivo
      expect(recalcular).not.toHaveBeenCalled();

      component.lineasPago = [pago(TARJETA, null)];
      component.alCambiarPago(); // pasó a tarjeta
      expect(recalcular).toHaveBeenCalledTimes(1);
    });

    it('manda los medios de pago al calcular y muestra el recargo del servidor cuando llega', async () => {
      previewServicio.mockImplementation(() => of(crearPreviewConRecargo()));
      cargarCarrito(0.2);
      component.recargoTarjetaPct = 3;
      component.lineasPago = [pago(TARJETA, null)];
      (component as any).escucharRecalculo();

      component.alCambiarPago();
      expect(component.calculandoPreview).toBe(true);
      expect(component.total).toBe(20.19); // estimación inmediata

      await new Promise((resolve) => setTimeout(resolve, 260));

      expect(previewServicio).toHaveBeenCalledWith(expect.objectContaining({
        pagos: [{ id_metodo: TARJETA, monto: 0 }],
      }));
      expect(component.calculandoPreview).toBe(false);
      expect(component.preview?.recargo_tarjeta?.monto).toBe(0.59);
      expect(component.recargoMostrado).toBe(0.59);
      expect(component.recargoPctMostrado).toBe(3);
      expect(component.total).toBe(20.19);
      expect(component.preview?.items.at(-1)).toMatchObject({ unidad_de_medida: 'ZZ', total: 0.59 });
    });

    it('un solo medio sin monto cobra todo: habilita el cobro y registra el total con recargo', async () => {
      cargarCarrito(0.2);
      component.recargoTarjetaPct = 3;
      component.lineasPago = [pago(TARJETA, null)];
      component.lineasPago[0].voucher_pos = 'V-123';
      component.preview = crearPreviewConRecargo();

      expect(component.pagoUnicoSinMonto).toBe(true);
      expect(component.puedeEmitir).toBe(true);

      component.cobrar();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(puntoVentaMock['registrar']).toHaveBeenCalledWith(expect.objectContaining({
        pagos: [expect.objectContaining({ id_metodo: TARJETA, monto: 20.19, voucher_pos: 'V-123' })],
      }));
      expect(component.ultimaVenta?.recargo_tarjeta).toBe(0.59);
    });

    it('con el envío diferido avisa «Venta cobrada» y que SUNAT la confirma, sin advertencia de comprobante pendiente', async () => {
      const mostrar = vi.spyOn(TestBed.inject(NotificationService), 'mostrar');
      const warning = vi.spyOn(TestBed.inject(AlertService), 'warning');
      puntoVentaMock['registrar'].mockReturnValueOnce(of({
        id_venta: 2,
        fecha: '2026-11-05',
        origen: 'mostrador',
        cliente_denominacion: 'CLIENTES VARIOS',
        subtotal: 17.11,
        igv: 3.08,
        total: 20.19,
        comprobante: { id_comprobante: 9, numero_formateado: 'B001-00000009', estado: 'pendiente', aceptada_sunat: false, envio_diferido: true },
      }));
      cargarCarrito(0.2);
      component.lineasPago = [pago(EFECTIVO, null)];
      component.preview = crearPreview(0.4);

      component.cobrar();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(mostrar).toHaveBeenCalledWith(expect.objectContaining({
        tipo: 'exito',
        destacado: true,
        clave: 'pos-venta-cobrada',
        duracion: 7000,
        titulo: 'Venta cobrada · S/ 20.19',
        mensaje: 'B001-00000009 · SUNAT la confirma en segundos',
        accion: expect.objectContaining({ etiqueta: 'Imprimir ticket', icono: 'bi-printer' }),
      }));
      expect(sonidoMock.ok).toHaveBeenCalledTimes(1);
      expect(warning).not.toHaveBeenCalled();
      // Y se vigila hasta que SUNAT conteste (aceptada o rechazada).
      expect(seguimientoMock.seguir).toHaveBeenCalledWith(9, 'B001-00000009');
    });

    it('tras cobrar no vuelve a bajar el catálogo entero: descuenta el stock local y deja decidir a la caché', async () => {
      const cargar = vi.fn((_forzar?: boolean, _idAlmacen?: number | null) => of([]));
      const descontar = vi.fn();
      puntoVentaMock['cargarCatalogo'] = cargar;
      puntoVentaMock['descontarStockLocal'] = descontar;
      cargarCarrito(0.2);
      component.lineasPago = [pago(EFECTIVO, null)];
      component.preview = crearPreview(0.4);

      component.cobrar();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(descontar).toHaveBeenCalledTimes(1);
      expect(cargar).toHaveBeenCalledTimes(1);
      // Sin forzar (primer argumento false): con `true` bajaba hasta 5 000 productos después de cada venta.
      expect(cargar.mock.calls[0][0]).toBe(false);
    });

    it('con la boleta en modo resumen diario avisa que va a SUNAT en el resumen, sin decir que se confirma en segundos', async () => {
      const mostrar = vi.spyOn(TestBed.inject(NotificationService), 'mostrar');
      const warning = vi.spyOn(TestBed.inject(AlertService), 'warning');
      puntoVentaMock['registrar'].mockReturnValueOnce(of({
        id_venta: 3,
        fecha: '2026-11-08',
        origen: 'mostrador',
        cliente_denominacion: 'CLIENTES VARIOS',
        subtotal: 17.11,
        igv: 3.08,
        total: 20.19,
        comprobante: { id_comprobante: 10, numero_formateado: 'B001-00000010', estado: 'pendiente', aceptada_sunat: false, envio_diferido: true, por_resumen: true },
      }));
      cargarCarrito(0.2);
      component.lineasPago = [pago(EFECTIVO, null)];
      component.preview = crearPreview(0.4);

      component.cobrar();
      await new Promise((resolve) => setTimeout(resolve, 0));

      const aviso = mostrar.mock.calls[0][0] as { mensaje: string };
      expect(aviso.mensaje).toBe('B001-00000010 · va a SUNAT en el resumen diario');
      expect(aviso.mensaje).not.toContain('en segundos');
      expect(warning).not.toHaveBeenCalled();
      expect(seguimientoMock.seguir).not.toHaveBeenCalled();
    });

    it('el aviso de venta cobrada lleva el vuelto, el estado «comprobante emitido» y un botón que imprime SU ticket', async () => {
      const mostrar = vi.spyOn(TestBed.inject(NotificationService), 'mostrar');
      puntoVentaMock['registrar'].mockReturnValueOnce(of({
        id_venta: 4, fecha: '2026-11-14', origen: 'mostrador', cliente_denominacion: 'CLIENTES VARIOS',
        subtotal: 17.11, igv: 3.08, total: 19.6,
        comprobante: { id_comprobante: 77, numero_formateado: 'B001-00000011', estado: 'aceptado', aceptada_sunat: true },
      }));
      imprimirMock.mockResolvedValue(true);
      cargarCarrito(0.2);
      component.lineasPago = [{ ...pago(EFECTIVO, null), monto_recibido: 25 }];
      component.preview = crearPreview(0.4);

      component.cobrar();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(component.ultimaVentaVuelto).toBe(5.4);
      expect(mostrar).toHaveBeenCalledWith(expect.objectContaining({
        titulo: 'Venta cobrada · S/ 19.60',
        mensaje: 'B001-00000011 · Vuelto S/ 5.40 · comprobante emitido',
      }));
      const accion = (mostrar.mock.calls[0][0] as any).accion;
      expect(accion).toMatchObject({ etiqueta: 'Imprimir ticket', icono: 'bi-printer' });

      // Aunque ya se hubiera cobrado otra venta, el botón del aviso imprime la suya.
      component.ultimaVenta = { id_venta: 5, comprobante: { id_comprobante: 99, numero_formateado: 'B001-00000012' } } as any;
      accion.alHacer();
      await vi.waitFor(() => expect(imprimirMock).toHaveBeenCalledTimes(1));
      expect(comprobantesMock.descargarPdf).toHaveBeenCalledWith(77, 'ticket');
    });

    it('una venta sin comprobante avisa «Venta #N», sin vuelto y sin botón de ticket', async () => {
      const mostrar = vi.spyOn(TestBed.inject(NotificationService), 'mostrar');
      cargarCarrito(0.2);
      component.lineasPago = [pago(EFECTIVO, null)];
      component.preview = crearPreview(0.4);

      component.cobrar();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(component.ultimaVentaVuelto).toBeNull();
      const aviso = mostrar.mock.calls[0][0] as any;
      expect(aviso).toMatchObject({ tipo: 'exito', destacado: true, mensaje: 'Venta #1' });
      expect(aviso.accion).toBeUndefined();
    });

    it('con error de comprobante sigue el modal de advertencia y no el aviso de venta cobrada', async () => {
      const mostrar = vi.spyOn(TestBed.inject(NotificationService), 'mostrar');
      const warning = vi.spyOn(TestBed.inject(AlertService), 'warning');
      puntoVentaMock['registrar'].mockReturnValueOnce(of({
        id_venta: 6, fecha: '2026-11-14', origen: 'mostrador', cliente_denominacion: 'CLIENTES VARIOS',
        subtotal: 17.11, igv: 3.08, total: 19.6, comprobante_error: 'SUNAT no responde',
      }));
      cargarCarrito(0.2);
      component.lineasPago = [pago(EFECTIVO, null)];
      component.preview = crearPreview(0.4);

      component.cobrar();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(warning).toHaveBeenCalledWith(expect.objectContaining({ title: 'Venta registrada, comprobante pendiente' }));
      expect(mostrar).not.toHaveBeenCalledWith(expect.objectContaining({ clave: 'pos-venta-cobrada' }));
    });

    it('con el cálculo del servidor desactualizado no deja cobrar aunque haya un medio elegido', () => {
      cargarCarrito(0.2);
      component.lineasPago = [pago(EFECTIVO, null)];
      component.preview = crearPreview(0.4);
      expect(component.puedeEmitir).toBe(true);

      component.calculandoPreview = true;
      expect(component.puedeEmitir).toBe(false);
    });

    it('con varios medios exige que los pagos cubran el total (con recargo)', () => {
      cargarCarrito(0.2);
      component.recargoTarjetaPct = 3;
      component.lineasPago = [pago(EFECTIVO, 10), pago(TARJETA, 9.6)];
      component.preview = { ...crearPreviewConRecargo(), totales: { ...crearPreviewConRecargo().totales, total: 19.89 } };

      // Falta el recargo en la tarjeta: 10 + 9.60 = 19.60 < 19.89.
      expect(component.pagoUnicoSinMonto).toBe(false);
      expect(component.pagoCubierto).toBe(false);
      expect(component.puedeEmitir).toBe(false);

      component.lineasPago = [pago(EFECTIVO, 10), pago(TARJETA, 9.89)];
      expect(component.pagoCubierto).toBe(true);
      expect(component.puedeEmitir).toBe(true);
    });

    it('si se cancela la confirmación, el «todo en este medio» se deshace y no queda un monto viejo', async () => {
      cargarCarrito(0.2);
      component.recargoTarjetaPct = 3;
      component.lineasPago = [pago(TARJETA, null)];
      component.lineasPago[0].voucher_pos = 'V-1';
      component.preview = crearPreviewConRecargo();
      vi.spyOn(TestBed.inject(AlertService), 'confirm').mockResolvedValue({ isConfirmed: false } as never);

      component.cobrar();
      expect(component.lineasPago[0].monto).toBe(20.19); // mientras se confirma
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(component.lineasPago[0].monto).toBeNull();
      expect(puntoVentaMock['registrar']).not.toHaveBeenCalled();
      // Si ahora paga en efectivo, se cobra el total sin recargo y no el monto de la tarjeta.
      component.lineasPago[0].id_metodo = EFECTIVO;
      expect(component.pagoUnicoSinMonto).toBe(true);
    });

    it('si el registro falla, el monto autocompletado también se deshace y el cobro puede reintentarse', async () => {
      cargarCarrito(0.2);
      component.lineasPago = [pago(EFECTIVO, null)];
      component.preview = crearPreview(0.4);
      puntoVentaMock['registrar'].mockReturnValue(
        throwError(() => ({ error: { message: 'No hay stock suficiente' }, status: 400 })),
      );

      component.cobrar();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(component.emitiendo).toBe(false);
      expect(component.lineasPago[0].monto).toBeNull();
      expect(component.puedeEmitir).toBe(true);
    });

    it('un monto escrito por el cajero no se toca al cancelar', async () => {
      cargarCarrito(0.2);
      component.lineasPago = [pago(EFECTIVO, 19.6)];
      component.preview = crearPreview(0.4);
      vi.spyOn(TestBed.inject(AlertService), 'confirm').mockResolvedValue({ isConfirmed: false } as never);

      component.cobrar();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(component.lineasPago[0].monto).toBe(19.6);
    });
  });

  it('descarta una búsqueda con retraso cuando el buscador ya se vació (escáner + Enter)', async () => {
    puntoVentaMock['tieneCatalogo'] = true;
    puntoVentaMock['filtrarLocal'] = () => [{
      id_producto: 1, nombre: 'CEMENTO', sku: 'CEM', codigo_barras: '1', unidad_medida: 'NIU',
      precio_venta: 10, descuento: 0, precio_final: 10, stock_disponible: 5, imagen_url: '',
    }];
    (component as any).escucharBusquedaProducto();
    component.textoProducto = '';

    (component as any).buscarProducto$.next('cemento');
    await new Promise((resolve) => setTimeout(resolve, 80));

    expect(component.sugerenciasProducto).toEqual([]);
  });

  describe('lector de código: cola de escaneos', () => {
    const producto = (id: number, nombre: string) => ({
      id_producto: id, nombre, sku: `SKU-${id}`, codigo_barras: String(id).repeat(6), unidad_medida: 'NIU',
      precio_venta: 10, descuento: 0, precio_final: 10, stock_disponible: 5, imagen_url: '',
    });
    const ENTER = () => new KeyboardEvent('keydown', { key: 'Enter' });
    function escanear(codigo: string): void {
      component.textoProducto = codigo;
      component.alPresionarEnProducto(ENTER());
    }

    beforeEach(() => {
      puntoVentaMock['porCodigoLocal'] = vi.fn(() => null);
      component.idAlmacen = 1;
      (component as any).editaCatalogo = true;
      component.cargandoContextoPos = false;
    });

    it('dos códigos seguidos que no están en el catálogo entran los dos, en orden y de a uno', () => {
      const respuestas = [new Subject<any>(), new Subject<any>()];
      puntoVentaMock['porCodigoBarras'].mockImplementation((codigo: string) => respuestas[codigo === '111111' ? 0 : 1]);

      escanear('111111');
      expect(component.textoProducto).toBe('');
      escanear('222222');
      expect(component.textoProducto).toBe('');

      expect(puntoVentaMock['porCodigoBarras']).toHaveBeenCalledTimes(1);
      expect(component.puedeEmitir).toBe(false);

      respuestas[0].next(producto(1, 'CEMENTO'));
      respuestas[0].complete();
      expect(puntoVentaMock['porCodigoBarras']).toHaveBeenCalledTimes(2);
      expect(puntoVentaMock['porCodigoBarras']).toHaveBeenLastCalledWith('222222', 1);

      respuestas[1].next(producto(2, 'ARENA'));
      respuestas[1].complete();

      expect(component.lineas.map((l) => l.descripcion)).toEqual(['CEMENTO', 'ARENA']);
      expect(component.textoProducto).toBe('');
      expect((component as any).escaneandoCodigo).toBe(false);
    });

    it('la respuesta tardía no borra el principio del siguiente escaneo', () => {
      const r = new Subject<any>();
      puntoVentaMock['porCodigoBarras'].mockReturnValue(r);

      escanear('111111');
      component.textoProducto = '2222'; // el lector sigue escribiendo el segundo código
      r.next(producto(1, 'CEMENTO'));
      r.complete();

      expect(component.textoProducto).toBe('2222');
      expect(component.lineas).toHaveLength(1);
    });

    it('si el primero da 404 el segundo igual entra y cada uno avisa por separado', () => {
      const toast = vi.spyOn(TestBed.inject(AlertService), 'toast');
      puntoVentaMock['porCodigoBarras'].mockImplementation((codigo: string) =>
        codigo === '111111'
          ? throwError(() => ({ status: 404 }))
          : of(producto(2, 'ARENA')));

      escanear('111111');
      escanear('222222');

      expect(component.lineas.map((l) => l.descripcion)).toEqual(['ARENA']);
      const titulos = toast.mock.calls.map(([t]) => (t as { title: string }).title);
      expect(titulos).toContain('No hay producto con el código 111111');
      expect(titulos).toContain('ARENA');
    });

    it('un 404 con el campo libre deja el campo vacío y ofrece crear el producto con ese código', () => {
      puntoVentaMock['porCodigoBarras'].mockReturnValue(throwError(() => ({ status: 404 })));

      escanear('999999');

      expect(component.textoProducto).toBe('');
      expect(component.busquedaFallida).toMatchObject({ texto: '999999', esCodigo: true, desdeLector: true });
      expect(component.mostrarTarjetaSinResultados).toBe(true);
    });

    it('un 409 PRODUCTO_INACTIVO muestra el mensaje del servidor, no ofrece crear ni reintentar y no detiene al siguiente', () => {
      const toast = vi.spyOn(TestBed.inject(AlertService), 'toast');
      const mensaje = 'El producto "CLAVO" existe pero está inactivo';
      puntoVentaMock['porCodigoBarras'].mockImplementation((codigo: string) =>
        codigo === '111111'
          ? throwError(() => ({ status: 409, error: { codigo: 'PRODUCTO_INACTIVO', id_producto: 5, message: mensaje } }))
          : of(producto(2, 'ARENA')));

      escanear('111111');
      escanear('222222');

      expect(component.lineas.map((l) => l.descripcion)).toEqual(['ARENA']);
      const titulos = toast.mock.calls.map(([t]) => (t as { title: string }).title);
      expect(titulos).toContain(mensaje);
      expect(component.busquedaFallida).toBeNull();
      expect(component.mostrarTarjetaSinResultados).toBe(false);
      expect(component.errorBusquedaProducto).toBe('');
      expect(component.textoProducto).toBe('');
    });

    it('un corte de red no ofrece crear, no detiene al siguiente y «Reintentar» repite el código', () => {
      let caido = true;
      puntoVentaMock['porCodigoBarras'].mockImplementation((codigo: string) =>
        codigo === '111111' && caido ? throwError(() => ({ status: 0 })) : of(producto(Number(codigo[0]), `P${codigo[0]}`)));

      escanear('111111');
      escanear('222222');

      expect(component.lineas.map((l) => l.descripcion)).toEqual(['P2']);
      expect(component.errorBusquedaProducto).toContain('111111');
      expect(component.busquedaFallida).toBeNull();

      caido = false;
      component.reintentarBusquedaProducto();

      expect(component.lineas.map((l) => l.descripcion)).toEqual(['P2', 'P1']);
      expect(component.errorBusquedaProducto).toBe('');
    });

    it('un producto en el catálogo en memoria entra al instante y vacía el campo', () => {
      puntoVentaMock['porCodigoLocal'] = vi.fn(() => producto(1, 'CEMENTO'));

      escanear('111111\r\n');

      expect(puntoVentaMock['porCodigoLocal']).toHaveBeenCalledWith('111111');
      expect(puntoVentaMock['porCodigoBarras']).not.toHaveBeenCalled();
      expect(component.lineas).toHaveLength(1);
      expect(component.textoProducto).toBe('');
    });

    it('«5*CODIGO» agrega cantidad 5 una sola vez y consulta solo el código', () => {
      puntoVentaMock['porCodigoBarras'].mockReturnValue(of(producto(1, 'CEMENTO')));

      escanear('5*111111');

      expect(puntoVentaMock['porCodigoBarras']).toHaveBeenCalledTimes(1);
      expect(puntoVentaMock['porCodigoBarras']).toHaveBeenCalledWith('111111', 1);
      expect(component.lineas).toHaveLength(1);
      expect(component.lineas[0].cantidad).toBe(5);
      expect(component.textoProducto).toBe('');
    });

    it('«3*CODIGO» sobre una línea existente suma 3 (catálogo en memoria) y «2x4» no multiplica', () => {
      puntoVentaMock['porCodigoLocal'] = vi.fn(() => producto(1, 'CEMENTO'));

      escanear('111111');
      escanear('3*111111');

      expect(component.lineas).toHaveLength(1);
      expect(component.lineas[0].cantidad).toBe(4);

      puntoVentaMock['porCodigoLocal'].mockClear();
      escanear('2x4');
      expect(puntoVentaMock['porCodigoLocal']).not.toHaveBeenCalled();
    });

    it('un escaneo exitoso suena ok() y el toast lleva solo el nombre la primera vez', () => {
      const toast = vi.spyOn(TestBed.inject(AlertService), 'toast');
      puntoVentaMock['porCodigoBarras'].mockReturnValue(of(producto(1, 'CEMENTO SOL')));

      escanear('111111');

      expect(sonidoMock.ok).toHaveBeenCalledTimes(1);
      expect(sonidoMock.error).not.toHaveBeenCalled();
      expect(sonidoMock.aviso).not.toHaveBeenCalled();
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ type: 'success', title: 'CEMENTO SOL' }));
    });

    it('un 404, un 409 y un corte de red suenan error() y no ok()', () => {
      puntoVentaMock['porCodigoBarras']
        .mockReturnValueOnce(throwError(() => ({ status: 404 })))
        .mockReturnValueOnce(throwError(() => ({ status: 409, error: { message: 'inactivo' } })))
        .mockReturnValueOnce(throwError(() => ({ status: 0 })));

      escanear('111111');
      escanear('222222');
      escanear('333333');

      expect(sonidoMock.error).toHaveBeenCalledTimes(3);
      expect(sonidoMock.ok).not.toHaveBeenCalled();
    });

    it('al repetir el mismo producto el toast dice «ahora N»', () => {
      const toast = vi.spyOn(TestBed.inject(AlertService), 'toast');
      puntoVentaMock['porCodigoLocal'] = vi.fn(() => producto(1, 'CEMENTO SOL'));

      escanear('111111');
      escanear('111111');
      escanear('111111');

      const titulos = toast.mock.calls.map(([t]) => (t as { title: string }).title);
      expect(titulos).toEqual(['CEMENTO SOL', 'CEMENTO SOL · ahora 2', 'CEMENTO SOL · ahora 3']);
      expect(sonidoMock.ok).toHaveBeenCalledTimes(3);
    });

    it('si la línea queda por encima del stock suena aviso() en lugar de ok()', () => {
      puntoVentaMock['tieneCatalogo'] = true; // con el catálogo sin cargar no se da por sobrepasado nada
      puntoVentaMock['porCodigoLocal'] = vi.fn(() => ({ ...producto(1, 'CEMENTO SOL'), stock_disponible: 1 }));
      const toast = vi.spyOn(TestBed.inject(AlertService), 'toast');

      escanear('111111'); // 1 de 1: cabe
      escanear('111111'); // 2 > 1

      expect(sonidoMock.ok).toHaveBeenCalledTimes(1);
      expect(sonidoMock.aviso).toHaveBeenCalledTimes(1);
      // El segundo escaneo deja solo el aviso de stock: sin un «listo» verde que lo contradiga.
      const avisosDeExito = toast.mock.calls.filter(([config]) => config?.type === 'success');
      expect(avisosDeExito).toHaveLength(1);
    });

    it('un texto con espacios internos va por la búsqueda de nombre, no por código', () => {
      escanear('cemento sol');

      expect(puntoVentaMock['porCodigoBarras']).not.toHaveBeenCalled();
      expect(puntoVentaMock['porCodigoLocal']).not.toHaveBeenCalled();
      expect((component as any).escaneandoCodigo).toBe(false);
    });
  });
  describe('R13 · atajo F9, categorías y ventas en espera', () => {
    function omitirCargaInicial(): void {
      for (const carga of ['cargarMetodosPago', 'cargarSeriesFiscales', 'cargarContextoPos', 'cargarChipCaja']) {
        vi.spyOn(component as any, carga).mockImplementation(() => undefined);
      }
    }
    function producto(id: number, nombre: string, extra: Record<string, unknown> = {}) {
      return {
        id_producto: id, nombre, sku: `S${id}`, codigo_barras: '', unidad_medida: 'NIU',
        precio_venta: 10, descuento: 0, precio_final: 10, stock_disponible: 5, imagen_url: '', ...extra,
      };
    }
    function linea(id: number, cantidad = 1) {
      return {
        id_producto: id, descripcion: `PRODUCTO ${id}`, sku: `S${id}`, unidad_medida: 'NIU',
        cantidad, precio_unitario: 10, descuento: 0, stock_disponible: 10,
      };
    }
    function receptorDni() {
      return {
        origen: 'cliente', tipo: 'cliente', id_cliente: 7, tipo_documento: 1, numero_documento: '12345678',
        denominacion: 'MARIA PEREZ', direccion: '', email: '', telefono: '', admite_factura: false,
      } as any;
    }

    beforeEach(() => {
      localStorage.removeItem('hs.pos.espera');
    });

    it('F9 cobra solo cuando el botón estaría habilitado y evita la acción del navegador', () => {
      const cobrar = vi.spyOn(component, 'cobrar').mockImplementation(() => undefined);
      const evento = new KeyboardEvent('keydown', { key: 'F9', cancelable: true });

      vi.spyOn(component, 'puedeEmitir', 'get').mockReturnValue(false);
      component.alPulsarF9(evento);
      expect(cobrar).not.toHaveBeenCalled();
      expect(evento.defaultPrevented).toBe(true);

      vi.spyOn(component, 'puedeEmitir', 'get').mockReturnValue(true);
      component.alPulsarF9(new KeyboardEvent('keydown', { key: 'F9', cancelable: true }));
      expect(cobrar).toHaveBeenCalledTimes(1);

      // Mantener la tecla pulsada no repite el cobro
      component.alPulsarF9(new KeyboardEvent('keydown', { key: 'F9', repeat: true, cancelable: true }));
      expect(cobrar).toHaveBeenCalledTimes(1);
    });

    it('con categoría en el catálogo dibuja los chips y filtra hasta 12 con stock; «Frecuentes» sigue a destacado', () => {
      const catalogo = [
        ...Array.from({ length: 14 }, (_, i) => producto(100 + i, `TUBO ${i}`, { categoria: 'Tuberías' })),
        producto(200, 'AGOTADO', { categoria: 'Tuberías', stock_disponible: 0 }),
        producto(300, 'MARTILLO', { categoria: 'Herramientas', destacado: true }),
        producto(301, 'ALICATE', { categoria: 'Herramientas' }),
      ];
      puntoVentaMock['tieneCatalogo'] = true;
      puntoVentaMock['catalogoCacheado'] = catalogo;
      omitirCargaInicial();
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;

      expect(component.categorias).toEqual(['Tuberías', 'Herramientas']);
      const chips = Array.from(el.querySelectorAll('.pv-categoria')).map((c) => c.textContent!.trim());
      expect(chips).toEqual(['Frecuentes', 'Tuberías', 'Herramientas']);
      // Frecuentes = los marcados como destacados
      expect(component.tiles.map((p) => p.nombre)).toEqual(['MARTILLO']);

      component.elegirCategoria('Tuberías');
      fixture.detectChanges();
      expect(component.tiles.length).toBe(12);
      expect(component.tiles.every((p) => p.categoria === 'Tuberías' && p.stock_disponible > 0)).toBe(true);
      expect(el.querySelectorAll('.pv-tile:not(.pv-tile--nuevo)').length).toBe(12);
    });

    it('sin categoría en el catálogo no dibuja chips y «Frecuentes» sigue por stock', () => {
      puntoVentaMock['tieneCatalogo'] = true;
      puntoVentaMock['catalogoCacheado'] = [
        producto(1, 'SIN STOCK', { stock_disponible: 0 }),
        ...Array.from({ length: 9 }, (_, i) => producto(10 + i, `ARTICULO ${i}`)),
      ];
      omitirCargaInicial();
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;

      expect(component.categorias).toEqual([]);
      expect(el.querySelector('.pv-categorias')).toBeNull();
      expect(component.tiles.length).toBe(7);
      expect(component.tiles.some((p) => p.nombre === 'SIN STOCK')).toBe(false);
    });

    it('«En espera» guarda carrito, cliente, tipo y observaciones, vacía el ticket y muestra el chip', () => {
      component.lineas = [linea(1, 2), linea(2)];
      component.receptor = receptorDni();
      component.observaciones = 'Entrega mañana';
      component.idTipo = 2;
      omitirCargaInicial();

      component.ponerEnEspera();

      const guardado = JSON.parse(localStorage.getItem('hs.pos.espera')!);
      expect(guardado.length).toBe(1);
      expect(guardado[0]).toEqual(expect.objectContaining({
        tipo: 2, observaciones: 'Entrega mañana',
        lineas: [expect.objectContaining({ id_producto: 1, cantidad: 2 }), expect.objectContaining({ id_producto: 2 })],
        receptor: expect.objectContaining({ denominacion: 'MARIA PEREZ' }),
      }));
      expect(component.lineas).toEqual([]);
      expect(component.receptor).toBeNull();
      expect(component.observaciones).toBe('');

      fixture.detectChanges();
      const chip = (fixture.nativeElement as HTMLElement).querySelector('.pv-espera-chip');
      expect(chip?.textContent).toContain('1 en espera');
    });

    it('guarda como máximo 5 ventas en espera: la sexta no se guarda y el carrito se conserva', () => {
      omitirCargaInicial();
      for (let i = 1; i <= 5; i++) {
        component.lineas = [linea(i)];
        component.ponerEnEspera();
      }
      expect(component.enEspera.length).toBe(5);

      component.lineas = [linea(99)];
      component.ponerEnEspera();

      expect(component.enEspera.length).toBe(5);
      expect(JSON.parse(localStorage.getItem('hs.pos.espera')!).length).toBe(5);
      expect(component.lineas.map((l) => l.id_producto)).toEqual([99]);
    });

    it('«Retomar» restaura la venta; con el carrito ocupado pregunta antes y, si se cancela, no cambia nada', async () => {
      const alerta = TestBed.inject(AlertService) as any;
      const confirmar = vi.spyOn(alerta, 'confirm');
      omitirCargaInicial();
      component.lineas = [linea(1, 3)];
      component.receptor = receptorDni();
      component.observaciones = 'Obra norte';
      component.ponerEnEspera();
      expect(component.lineas).toEqual([]);

      // Carrito vacío: vuelve sin preguntar
      await component.retomarEspera(component.enEspera[0]);
      expect(confirmar).not.toHaveBeenCalled();
      expect(component.lineas.map((l) => [l.id_producto, l.cantidad])).toEqual([[1, 3]]);
      expect(component.receptor?.denominacion).toBe('MARIA PEREZ');
      expect(component.observaciones).toBe('Obra norte');
      expect(component.enEspera.length).toBe(0);
      expect(localStorage.getItem('hs.pos.espera')).toBeNull();

      // Carrito ocupado: pregunta; al cancelar se queda todo como estaba
      component.ponerEnEspera();
      component.lineas = [linea(5)];
      confirmar.mockResolvedValueOnce({ isConfirmed: false } as any);
      await component.retomarEspera(component.enEspera[0]);
      expect(confirmar).toHaveBeenCalledTimes(1);
      expect(component.lineas.map((l) => l.id_producto)).toEqual([5]);
      expect(component.enEspera.length).toBe(1);

      // Al aceptar reemplaza el carrito
      await component.retomarEspera(component.enEspera[0]);
      expect(confirmar).toHaveBeenCalledTimes(2);
      expect(component.lineas.map((l) => l.id_producto)).toEqual([1]);
    });
  });

  describe('Ticket ordenado: líneas del carrito', () => {
    function omitirCargaInicial(): void {
      for (const carga of ['cargarMetodosPago', 'cargarSeriesFiscales', 'cargarContextoPos', 'cargarChipCaja']) {
        vi.spyOn(component as any, carga).mockImplementation(() => undefined);
      }
    }
    function linea(id: number, extra: Record<string, unknown> = {}) {
      return {
        id_producto: id, descripcion: `PRODUCTO ${id}`, sku: `S${id}`, unidad_medida: 'NIU',
        cantidad: 1, precio_unitario: 10, descuento: 0, stock_disponible: 10, ...extra,
      };
    }
    const normalizar = (t: string | null | undefined) => (t ?? '').replace(/\s+/g, ' ').trim();

    it('los datos de la línea son legibles: unidad con abreviatura, stock y código rotulado', () => {
      component.lineas = [
        linea(1, { unidad_medida: 'KGM', sku: 'CLA-03', cantidad: 5, precio_unitario: 10, stock_disponible: 10 }),
        linea(2, { sku: '' }),
      ];
      omitirCargaInicial();
      fixture.detectChanges();
      const filas = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('li.pv-linea'));

      const datos1 = Array.from(filas[0].querySelectorAll('.pv-dato')).map((d) => normalizar(d.textContent));
      expect(datos1).toEqual(['5 kg × S/ 10.00', 'Stock 10', 'Cód. CLA-03']);
      expect(filas[0].textContent).not.toContain('KGM');
      expect(filas[1].querySelectorAll('.pv-dato').length).toBe(2);
    });

    it('el descuento va vacío si es 0 y, con descuento, la caja se marca y explica el cálculo', async () => {
      component.lineas = [linea(1, { descuento: 0 }), linea(2, { descuento: 1.5, cantidad: 2 })];
      omitirCargaInicial();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const filas = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('li.pv-linea'));
      const input = (fila: Element) => fila.querySelector('.pv-descuento-input') as HTMLInputElement;

      expect(input(filas[0]).value).toBe('');
      expect(filas[0].classList.contains('pv-linea--con-dto')).toBe(false);
      expect(filas[0].querySelector('.pv-descuento-detalle')).toBeNull();

      expect(input(filas[1]).value).toBe('1.5');
      expect(filas[1].classList.contains('pv-linea--con-dto')).toBe(true);
      expect(normalizar(filas[1].querySelector('.pv-descuento-detalle')?.textContent)).toBe('Descuento: 2 × S/ 1.50 = − S/ 3.00');
    });

    it('cada línea tiene la misma estructura, en orden de lectura, sin envoltorio «extra»', () => {
      component.lineas = [linea(1), linea(2, { cantidad: 3, descuento: 1 })];
      omitirCargaInicial();
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      const filas = Array.from(el.querySelectorAll('li.pv-linea'));

      expect(filas.length).toBe(2);
      for (const fila of filas) {
        const clases = Array.from(fila.children)
          .map((h) => Array.from(h.classList).find((c) => c.startsWith('pv-linea__')))
          .filter((c) => c);
        expect(clases.slice(0, 6)).toEqual([
          'pv-linea__info', 'pv-linea__monto', 'pv-linea__detalle', 'pv-linea__cantidad', 'pv-linea__desc', 'pv-linea__quitar',
        ]);
      }
      expect(el.querySelector('.pv-linea__extra')).toBeNull();
    });

    it('el tile del catálogo muestra la unidad abreviada (kg) y no el código SUNAT', () => {
      puntoVentaMock['tieneCatalogo'] = true;
      puntoVentaMock['catalogoCacheado'] = [{
        id_producto: 1, nombre: 'CLAVOS', sku: 'CLA-03', codigo_barras: '', unidad_medida: 'KGM',
        precio_venta: 10, descuento: 0, precio_final: 10, stock_disponible: 5, imagen_url: '',
      }];
      omitirCargaInicial();
      fixture.detectChanges();
      const unidad = (fixture.nativeElement as HTMLElement).querySelector('.pv-tile__unidad');

      expect(normalizar(unidad?.textContent)).toBe('kg');
    });
  });

  describe('Imprimir ticket tras cobrar', () => {
    function ventaCon(extra: Record<string, unknown> = {}) {
      return {
        id_venta: 7, fecha: '2026-11-09', origen: 'mostrador', cliente_denominacion: 'CLIENTES VARIOS',
        subtotal: 10, igv: 1.8, total: 11.8, ...extra,
      } as any;
    }
    function omitirCargaInicial(): void {
      for (const carga of ['cargarMetodosPago', 'cargarSeriesFiscales', 'cargarContextoPos', 'cargarChipCaja']) {
        vi.spyOn(component as any, carga).mockImplementation(() => undefined);
      }
    }
    /** `conProductos`: ya empezó la venta siguiente (carrito con algo), así que la barra se ve compacta. */
    const pintar = (venta: unknown, conProductos = false) => {
      omitirCargaInicial();
      component.ultimaVenta = venta as any;
      if (conProductos) {
        component.lineas = [{
          id_producto: 1, descripcion: 'CLAVOS', sku: 'CL', unidad_medida: 'NIU',
          cantidad: 1, precio_unitario: 5, descuento: 0, stock_disponible: 9,
        }];
      }
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    };
    const boton = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('.pv-resultado__ticket');
    const titulo = (el: HTMLElement) => (el.querySelector('.pv-resultado__titulo')?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const normalizar = (t: string | null | undefined) => (t ?? '').replace(/\s+/g, ' ').trim();
    const conComprobante = () => ventaCon({ comprobante: { id_comprobante: 55, numero_formateado: 'B001-12' } });

    it('el botón solo aparece cuando la venta tiene comprobante con id', () => {
      expect(boton(pintar(conComprobante()))).not.toBeNull();
    });

    it('con el carrito vacío la barra es destacada: «Venta cobrada», total grande y detalle con comprobante, venta y vuelto', () => {
      component.ultimaVentaVuelto = 4.5;
      const el = pintar(conComprobante());
      const barra = el.querySelector('.pv-resultado')!;

      expect(barra.classList).toContain('pv-resultado--destacada');
      expect(barra.classList).not.toContain('pv-resultado--compacta');
      expect(titulo(el)).toBe('Venta cobrada');
      expect(normalizar(el.querySelector('.pv-resultado__total')?.textContent)).toBe('S/ 11.80');
      expect(normalizar(el.querySelector('.pv-resultado__detalle')?.textContent)).toBe('B001-12 · Venta #7 · Vuelto S/ 4.50');
      expect(boton(el)!.classList).not.toContain('adm-btn--sm');
    });

    it('sin vuelto ni número de comprobante el detalle queda solo con la venta', () => {
      const el = pintar(ventaCon());
      expect(normalizar(el.querySelector('.pv-resultado__detalle')?.textContent)).toBe('Venta #7');
    });

    it('la barra es lo primero de la columna izquierda, encima del buscador', () => {
      const el = pintar(conComprobante());
      const izquierda = el.querySelector('.pv-izquierda')!;

      expect(izquierda.firstElementChild!.classList).toContain('pv-resultado');
      expect(izquierda.firstElementChild!.nextElementSibling!.classList).toContain('pv-busqueda');
    });

    it('con productos en el carrito (ya empezó la siguiente venta) la barra pasa a compacta con los títulos de siempre', () => {
      const compacta = pintar(conComprobante(), true);
      expect(compacta.querySelector('.pv-resultado')!.classList).toContain('pv-resultado--compacta');
      expect(compacta.querySelector('.pv-resultado')!.classList).not.toContain('pv-resultado--destacada');
      expect(compacta.querySelector('.pv-resultado__total')).toBeNull();
      expect(titulo(compacta)).toBe('Comprobante emitido');
      expect(boton(compacta)!.classList).toContain('adm-btn--sm');
    });

    it('compacta y sin comprobante dice «Venta registrada» y no ofrece el ticket', () => {
      const el = pintar(ventaCon(), true);
      expect(boton(el)).toBeNull();
      expect(titulo(el)).toBe('Venta registrada');
    });

    it('con error de comprobante mantiene el título de pendiente y sin botón (y la variante ámbar)', () => {
      const el = pintar(ventaCon({ comprobante_error: 'SUNAT no responde' }));
      expect(titulo(el)).toBe('Venta registrada, comprobante pendiente');
      expect(boton(el)).toBeNull();
      expect(el.querySelector('.pv-resultado')!.classList).toContain('pv-resultado--pendiente');
    });

    it('al pulsarlo pide el ticket de ese comprobante y lo manda a imprimir', async () => {
      imprimirMock.mockResolvedValue(true);
      const el = pintar(conComprobante());
      boton(el)!.click();
      await vi.waitFor(() => expect(imprimirMock).toHaveBeenCalledTimes(1));

      expect(comprobantesMock.descargarPdf).toHaveBeenCalledWith(55, 'ticket');
      await vi.waitFor(() => expect(component.imprimiendoTicket).toBe(false));
      expect(descargaMock).not.toHaveBeenCalled();
    });

    it('el botón sigue en «Preparando…» hasta que la impresión arranca o se rinde (un segundo clic no pide otro ticket)', async () => {
      let resolver!: (impreso: boolean) => void;
      imprimirMock.mockReturnValue(new Promise<boolean>((r) => { resolver = r; }));
      component.ultimaVenta = conComprobante();

      component.imprimirTicket();
      await vi.waitFor(() => expect(imprimirMock).toHaveBeenCalledTimes(1));
      // El PDF ya llegó, pero la impresión aún no resolvió: la bandera sigue arriba y otro clic no hace nada.
      expect(component.imprimiendoTicket).toBe(true);
      component.imprimirTicket();
      expect(comprobantesMock.descargarPdf).toHaveBeenCalledTimes(1);

      resolver(true);
      await vi.waitFor(() => expect(component.imprimiendoTicket).toBe(false));
    });

    it('si la impresión no es posible descarga el ticket y avisa', async () => {
      imprimirMock.mockResolvedValue(false);
      const toast = vi.spyOn(TestBed.inject(AlertService), 'toast');
      component.ultimaVenta = conComprobante();

      component.imprimirTicket();
      await vi.waitFor(() => expect(descargaMock).toHaveBeenCalledTimes(1));

      expect(descargaMock).toHaveBeenCalledWith('B001-12-ticket.pdf');
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({
        title: 'No se pudo abrir la impresión: el ticket se descargó.',
      }));
    });

    it('un error de red se avisa con alerta y no imprime', async () => {
      comprobantesMock.descargarPdf.mockReturnValueOnce(throwError(() => new Error('sin red')));
      const error = vi.spyOn(TestBed.inject(AlertService), 'error');
      component.ultimaVenta = conComprobante();

      component.imprimirTicket();
      await vi.waitFor(() => expect(error).toHaveBeenCalledTimes(1));

      expect(imprimirMock).not.toHaveBeenCalled();
      expect(component.imprimiendoTicket).toBe(false);
    });

    it('no hace nada sin comprobante o si ya está imprimiendo', () => {
      component.ultimaVenta = ventaCon();
      component.imprimirTicket();
      component.ultimaVenta = conComprobante();
      component.imprimiendoTicket = true;
      component.imprimirTicket();
      expect(comprobantesMock.descargarPdf).not.toHaveBeenCalled();
    });
  });

  describe('stock antes de cobrar', () => {
    const EFECTIVO = 1;
    const producto = (id: number, stock: number, nombre = 'CEMENTO') => ({
      id_producto: id, nombre, sku: `S${id}`, codigo_barras: '', unidad_medida: 'NIU',
      precio_venta: 10, descuento: 0, precio_final: 10, stock_disponible: stock, imagen_url: '',
    });
    const linea = (id: number, cantidad: number, stock: number) => ({
      id_producto: id, descripcion: 'CEMENTO', sku: `S${id}`, unidad_medida: 'NIU',
      cantidad, precio_unitario: 10, descuento: 0.2, stock_disponible: stock,
    });
    const normalizar = (t: string | null | undefined) => (t ?? '').replace(/\s+/g, ' ').trim();

    /** Todo lo demás listo para cobrar: así lo único que puede bloquear es el stock. */
    function prepararCobro(): void {
      component.metodosPago = [{ id_metodo: EFECTIVO, nombre: 'Efectivo', tipo: 'efectivo' }];
      component.lineasPago = [{
        id_metodo: EFECTIVO, monto: null, referencia: '', monto_recibido: null, id_cuenta_bancaria: null,
        voucher_pos: '', validacion: '', referencia_externa: '', yape_orden_id: '', yape_estado: '',
      }];
      component.preview = crearPreview(0.4);
      component.calculandoPreview = false;
    }

    beforeEach(() => {
      for (const carga of ['cargarMetodosPago', 'cargarSeriesFiscales', 'cargarContextoPos', 'cargarChipCaja']) {
        vi.spyOn(component as any, carga).mockImplementation(() => undefined);
      }
      puntoVentaMock['tieneCatalogo'] = true;
      puntoVentaMock['catalogoCacheado'] = [];
      puntoVentaMock['productoPorId'] = vi.fn(() => null);
      component.idAlmacen = 1;
    });

    it('un producto sin stock avisa en el acto, bloquea el cobro y el motivo se ve junto al botón', () => {
      const toast = vi.spyOn(TestBed.inject(AlertService), 'toast');

      component.agregarProducto(producto(1, 0));

      expect(toast).toHaveBeenCalledWith(expect.objectContaining({
        type: 'warning', destacado: true, clave: 'pos-stock-1',
        title: '«CEMENTO» no tiene stock en este almacén',
        message: 'Quítelo del ticket o ingrese stock antes de cobrar.',
      }));
      prepararCobro();
      expect(component.hayLineasSobreStock).toBe(true);
      expect(component.puedeEmitir).toBe(false);

      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('li.pv-linea')!.classList).toContain('pv-linea--sobre-stock');
      expect(normalizar(el.querySelector('.pv-stock-aviso')!.textContent)).toContain('Sin stock en este almacén');
      expect(el.querySelector('.pv-stock-aviso')!.getAttribute('role')).toBe('alert');
      expect(normalizar(el.querySelector('.pv-cobro__stock')!.textContent)).toContain('1 producto supera el stock: ajústelo para cobrar');
      expect(el.textContent).not.toContain('Excede el stock');
      expect((el.querySelector('.pv-cobrar') as HTMLButtonElement).disabled).toBe(true);
    });

    it('subir la cantidad por encima del stock avisa y bloquea; «Dejar en N» lo arregla y desbloquea', () => {
      const toast = vi.spyOn(TestBed.inject(AlertService), 'toast');
      component.agregarProducto(producto(1, 5));
      prepararCobro();
      expect(toast).not.toHaveBeenCalled();
      expect(component.puedeEmitir).toBe(true);

      component.cambiarCantidad(component.lineas[0], 8);
      component.calculandoPreview = false;

      expect(toast).toHaveBeenCalledWith(expect.objectContaining({
        destacado: true,
        title: 'Solo hay 5 de «CEMENTO»',
        message: 'El ticket lleva 8. Baje la cantidad o ingrese stock antes de cobrar.',
      }));
      expect(component.puedeEmitir).toBe(false);

      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      expect(normalizar(el.querySelector('.pv-stock-aviso')!.textContent)).toContain('Solo hay 5: sobran 3');
      const dejar = Array.from(el.querySelectorAll<HTMLButtonElement>('.pv-stock-aviso button'))
        .find((b) => normalizar(b.textContent) === 'Dejar en 5')!;
      expect(dejar).toBeTruthy();
      dejar.click();
      component.calculandoPreview = false;

      expect(component.lineas[0].cantidad).toBe(5);
      expect(component.hayLineasSobreStock).toBe(false);
      expect(component.puedeEmitir).toBe(true);
    });

    it('2.5 en un producto entero no cambia la cantidad y avisa arriba', () => {
      const toast = vi.spyOn(TestBed.inject(AlertService), 'toast');
      component.agregarProducto(producto(1, 10));

      component.cambiarCantidad(component.lineas[0], 2.5);

      expect(component.lineas[0].cantidad).toBe(1);
      expect(toast).toHaveBeenCalledTimes(1);
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({
        type: 'warning', destacado: true, clave: 'pos-cantidad-1',
        title: '«CEMENTO» se vende por unidades enteras',
        message: 'Escriba una cantidad sin decimales.',
      }));
    });

    it('tras el rechazo, el campo pasado como tercer parámetro vuelve a mostrar la cantidad real', async () => {
      component.agregarProducto(producto(1, 10));
      component.cambiarCantidad(component.lineas[0], 2);
      const campo = document.createElement('input');
      campo.value = '2.5';

      component.cambiarCantidad(component.lineas[0], 2.5, campo);

      expect(component.lineas[0].cantidad).toBe(2);
      expect(campo.value).toBe('2');

      // Y con la casilla de verdad de la plantilla (la que teclea el cajero).
      fixture.detectChanges();
      await fixture.whenStable();
      const casilla = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('.pv-contador__input')!;
      casilla.value = '2.5';
      casilla.dispatchEvent(new Event('input'));

      expect(component.lineas[0].cantidad).toBe(2);
      expect(casilla.value).toBe('2');
    });

    it('2.5 en una línea con permite_fraccion se acepta', () => {
      const toast = vi.spyOn(TestBed.inject(AlertService), 'toast');
      component.lineas = [{ ...linea(1, 1, 10), permite_fraccion: true, decimales_cantidad: 2 }];

      component.cambiarCantidad(component.lineas[0], 2.5);

      expect(component.lineas[0].cantidad).toBe(2.5);
      expect(toast).not.toHaveBeenCalled();
    });

    it('vacío o 0 en un producto entero deja 1 y no reescribe el campo', () => {
      component.agregarProducto(producto(1, 10));
      const campo = document.createElement('input');

      for (const valor of ['', 0]) {
        component.cambiarCantidad(component.lineas[0], 3);
        campo.value = String(valor);

        component.cambiarCantidad(component.lineas[0], valor, campo);

        expect(component.lineas[0].cantidad).toBe(1);
        expect(campo.value).toBe(String(valor));
      }
    });

    it('con decimales compara con tres cifras y no avisa de lo que cabe justo', () => {
      component.agregarProducto(producto(1, 2.5));
      // T02: teclear decimales solo se admite en un producto marcado para venderse en fracción (T09).
      component.lineas[0].permite_fraccion = true;
      component.lineas[0].decimales_cantidad = 3;
      component.cambiarCantidad(component.lineas[0], 2.5);
      expect(component.hayLineasSobreStock).toBe(false);
      component.cambiarCantidad(component.lineas[0], 2.501);
      expect(component.hayLineasSobreStock).toBe(true);
      expect(component.cantidadLegible(2.5)).toBe('2.5');
      expect(component.cantidadLegible(3)).toBe('3');
    });

    it('F9 con una línea pasada de stock no abre la confirmación ni registra, y avisa', () => {
      const alerta = TestBed.inject(AlertService);
      const toast = vi.spyOn(alerta, 'toast');
      const confirm = vi.spyOn(alerta, 'confirm');
      component.lineas = [linea(1, 3, 1)];
      prepararCobro();

      const evento = new KeyboardEvent('keydown', { key: 'F9', cancelable: true });
      component.alPulsarF9(evento);

      expect(evento.defaultPrevented).toBe(true);
      expect(confirm).not.toHaveBeenCalled();
      expect(puntoVentaMock['registrar']).not.toHaveBeenCalled();
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ destacado: true, clave: 'pos-stock-cobro' }));

      // El botón o cualquier otra vía de cobro tiene la misma guarda.
      toast.mockClear();
      component.cobrar();
      expect(confirm).not.toHaveBeenCalled();
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ clave: 'pos-stock-cobro' }));
    });

    it('«Ver» lleva el foco a la cantidad de la primera línea pasada', () => {
      component.lineas = [linea(1, 1, 5), linea(2, 4, 1)];
      fixture.detectChanges();

      component.irALineaSobreStock();

      const el = fixture.nativeElement as HTMLElement;
      const campo = el.querySelector<HTMLInputElement>('[data-linea="2"] .pv-contador__input')!;
      expect(document.activeElement).toBe(campo);
    });

    it('un producto ausente de un catálogo de 5 000 o más no bloquea; en uno completo, sí', () => {
      const toast = vi.spyOn(TestBed.inject(AlertService), 'toast');
      component.lineas = [linea(1, 3, 1)];
      puntoVentaMock['catalogoCacheado'] = Array.from({ length: 5000 }, (_, i) => producto(1000 + i, 9));

      (component as any).sincronizarStockCarritoDesdeCatalogo(true);

      expect(component.stockSinVerificar.has(1)).toBe(true);
      expect(component.lineas[0].stock_disponible).toBe(1); // no se pone en 0
      expect(component.hayLineasSobreStock).toBe(false);
      expect(toast).not.toHaveBeenCalled();

      puntoVentaMock['catalogoCacheado'] = [producto(1000, 9)];
      (component as any).sincronizarStockCarritoDesdeCatalogo(true);

      expect(component.stockSinVerificar.has(1)).toBe(false);
      expect(component.lineas[0].stock_disponible).toBe(0);
      expect(component.hayLineasSobreStock).toBe(true);
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({
        destacado: true,
        title: 'Revise el ticket: 1 producto supera el stock de este almacén',
      }));
    });

    it('con el catálogo sin cargar, o cambiando de almacén, no se bloquea nada: decide el servidor', () => {
      component.lineas = [linea(1, 9, 1)];
      prepararCobro();

      puntoVentaMock['tieneCatalogo'] = false;
      expect(component.hayLineasSobreStock).toBe(false);
      expect(component.puedeEmitir).toBe(true);

      puntoVentaMock['tieneCatalogo'] = true;
      component.cambiandoAlmacen = true;
      expect(component.hayLineasSobreStock).toBe(false);

      component.cambiandoAlmacen = false;
      expect(component.hayLineasSobreStock).toBe(true);
    });

    it('si el servidor contesta STOCK_INSUFICIENTE se recarga el catálogo y la línea queda marcada', async () => {
      const cargar = vi.fn((_forzar?: boolean, _idAlmacen?: number | null) => of([]));
      puntoVentaMock['cargarCatalogo'] = cargar;
      puntoVentaMock['productoPorId'] = vi.fn(() => producto(1, 1));
      puntoVentaMock['registrar'].mockReturnValueOnce(
        throwError(() => ({ status: 409, error: { codigo: 'STOCK_INSUFICIENTE', message: 'Stock insuficiente' } })),
      );
      component.lineas = [linea(1, 2, 10)];
      prepararCobro();
      expect(component.puedeEmitir).toBe(true);

      component.cobrar();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(puntoVentaMock['registrar']).toHaveBeenCalledTimes(1);
      expect(cargar).toHaveBeenCalledWith(true, 1);
      expect(component.lineas[0].stock_disponible).toBe(1);
      expect(component.hayLineasSobreStock).toBe(true);
      expect(component.actualizandoStock).toBe(false);
    });

    it('«Actualizar stock» vuelve a leer el catálogo y avisa cuando ya se puede cobrar', () => {
      const toast = vi.spyOn(TestBed.inject(AlertService), 'toast');
      puntoVentaMock['cargarCatalogo'] = vi.fn(() => of([]));
      puntoVentaMock['productoPorId'] = vi.fn(() => producto(1, 10));
      component.lineas = [linea(1, 3, 1)];
      expect(component.hayLineasSobreStock).toBe(true);

      component.actualizarStockCarrito();

      expect(puntoVentaMock['cargarCatalogo']).toHaveBeenCalledWith(true, 1);
      expect(component.hayLineasSobreStock).toBe(false);
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ type: 'success', title: 'Stock actualizado: ya puede cobrar' }));
    });
  });

  describe('el ticket en armado no se pierde (borrador)', () => {
    const CLAVE_ALMACENAMIENTO = 'hs.pos.borrador.5';
    const EFECTIVO = 1;
    const espera = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    function omitirCargaInicial(): void {
      for (const carga of ['cargarMetodosPago', 'cargarSeriesFiscales', 'cargarContextoPos', 'cargarChipCaja']) {
        vi.spyOn(component as any, carga).mockImplementation(() => undefined);
      }
    }
    const linea = (id = 1, cantidad = 2, stock = 10) => ({
      id_producto: id, descripcion: 'CEMENTO', sku: `S${id}`, unidad_medida: 'NIU',
      cantidad, precio_unitario: 10, descuento: 0.2, stock_disponible: stock,
    });
    const productoCatalogo = (id: number) => ({
      id_producto: id, nombre: 'CEMENTO', sku: `S${id}`, codigo_barras: '', unidad_medida: 'NIU',
      precio_venta: 10, descuento: 0, precio_final: 10, stock_disponible: 5, imagen_url: '',
    });
    const receptorRuc = () => ({
      origen: 'empresa', tipo: 'empresa', id_empresa: 3, tipo_documento: 6, numero_documento: '20123456789',
      denominacion: 'FERRETERIA SAC', direccion: 'Av. Lima 1', email: '', telefono: '', admite_factura: true,
    }) as any;
    function guardar(extra: Partial<BorradorTicket> = {}): BorradorTicket {
      const borrador: BorradorTicket = {
        v: 1, id_usuario: 5, guardado: new Date().toISOString(), id_almacen: 2,
        lineas: [linea() as any], receptor: null, tipo: 2, observaciones: '', correo: '',
        cotizacion: null, clave: 'pos-guardada', cobro_en_curso: false, ...extra,
      };
      expect(guardarBorrador(borrador)).toBe(true);
      return borrador;
    }
    function prepararCobro(): void {
      component.metodosPago = [{ id_metodo: EFECTIVO, nombre: 'Efectivo', tipo: 'efectivo' }];
      component.lineasPago = [{
        id_metodo: EFECTIVO, monto: null, referencia: '', monto_recibido: null, id_cuenta_bancaria: null,
        voucher_pos: '', validacion: '', referencia_externa: '', yape_orden_id: '', yape_estado: '',
      }];
      component.preview = crearPreview(0.4);
      component.calculandoPreview = false;
    }
    const claveActual = () => (component as any).claveIdempotencia as string;

    beforeEach(() => omitirCargaInicial());

    it('restaura líneas, cliente y tipo, y avisa con «Descartar»', () => {
      const mostrar = vi.spyOn(TestBed.inject(NotificationService), 'mostrar');
      guardar({ receptor: receptorRuc(), tipo: TIPO_FACTURA, observaciones: 'entrega mañana', correo: 'a@b.pe' });

      component.ngOnInit();

      expect(component.lineas).toHaveLength(1);
      expect(component.lineas[0]).toMatchObject({ id_producto: 1, cantidad: 2, stock_disponible: 10 });
      expect(component.receptor?.denominacion).toBe('FERRETERIA SAC');
      expect(component.idTipo).toBe(TIPO_FACTURA);
      expect(component.observaciones).toBe('entrega mañana');
      expect(component.correoCliente).toBe('a@b.pe');
      expect(claveActual()).toBe('pos-guardada');
      expect(localStorage.getItem('pos_id_almacen')).toBe('2');
      expect(puntoVentaMock['lineaCredito']).toHaveBeenCalled();
      expect(mostrar).toHaveBeenCalledWith(expect.objectContaining({
        tipo: 'info', destacado: true, icono: 'bi-receipt', titulo: 'Ticket recuperado', duracion: 9000,
        accion: expect.objectContaining({ etiqueta: 'Descartar' }),
      }));
      const mensaje = (mostrar.mock.calls[0][0] as { mensaje: string }).mensaje;
      expect(mensaje).toContain('1 producto · S/ 19.60 · guardado hoy ');
    });

    it('«Descartar» pide confirmación y deja la pantalla limpia', async () => {
      const mostrar = vi.spyOn(TestBed.inject(NotificationService), 'mostrar');
      const confirm = vi.spyOn(TestBed.inject(AlertService), 'confirm');
      guardar();
      component.ngOnInit();

      await (mostrar.mock.calls[0][0] as any).accion.alHacer();

      expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ title: '¿Descartar el ticket recuperado?' }));
      expect(component.lineas).toEqual([]);
      expect(localStorage.getItem(CLAVE_ALMACENAMIENTO)).toBeNull();
    });

    it('si se cancela el descarte, el ticket sigue ahí', async () => {
      const mostrar = vi.spyOn(TestBed.inject(NotificationService), 'mostrar');
      vi.spyOn(TestBed.inject(AlertService), 'confirm').mockResolvedValue({ isConfirmed: false } as any);
      guardar();
      component.ngOnInit();

      await (mostrar.mock.calls[0][0] as any).accion.alHacer();

      expect(component.lineas).toHaveLength(1);
      expect(localStorage.getItem(CLAVE_ALMACENAMIENTO)).not.toBeNull();
    });

    it('guarda al agregar un producto (con 400 ms de retardo) y al salir de la pantalla sin esperar', async () => {
      component.ngOnInit();
      expect(localStorage.getItem(CLAVE_ALMACENAMIENTO)).toBeNull();

      component.agregarProducto(productoCatalogo(1));
      expect(localStorage.getItem(CLAVE_ALMACENAMIENTO)).toBeNull(); // aún dentro del retardo
      await espera(450);

      expect(leerBorrador(5)?.lineas.map((l) => l.id_producto)).toEqual([1]);

      component.agregarProducto(productoCatalogo(2));
      component.ngOnDestroy(); // salir: vuelca de inmediato
      expect(leerBorrador(5)?.lineas.map((l) => l.id_producto)).toEqual([1, 2]);
    });

    it('al ocultar la pestaña o la página vuelca el ticket de inmediato', () => {
      component.ngOnInit();
      component.agregarProducto(productoCatalogo(1));
      expect(localStorage.getItem(CLAVE_ALMACENAMIENTO)).toBeNull();

      component.alOcultarPagina();
      expect(leerBorrador(5)).not.toBeNull();

      component.agregarProducto(productoCatalogo(2)); // otro cambio: ahora lo guarda la pestaña al ocultarse
      expect(leerBorrador(5)?.lineas).toHaveLength(1);
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      try {
        component.onVisibilidad();
      } finally {
        delete (document as any).visibilityState;
      }
      expect(leerBorrador(5)?.lineas).toHaveLength(2);
    });

    it('antes de intentar restaurar no guarda ni borra nada', () => {
      guardar();
      // Sin ngOnInit: el borrador aún no se ha leído y la pantalla está vacía.
      (component as any).guardarBorradorAhora();

      expect(localStorage.getItem(CLAVE_ALMACENAMIENTO)).not.toBeNull();
    });

    it('un carrito vacío borra el borrador', () => {
      guardar();
      component.ngOnInit();
      component.lineas = [];

      (component as any).guardarBorradorAhora();

      expect(localStorage.getItem(CLAVE_ALMACENAMIENTO)).toBeNull();
    });

    it('se guarda con el cobro en curso y se borra al cobrar con éxito', async () => {
      let guardadoAlCobrar: BorradorTicket | null = null;
      puntoVentaMock['registrar'].mockImplementationOnce(() => {
        guardadoAlCobrar = leerBorrador(5);
        return of({ id_venta: 1, fecha: '2026-11-14', origen: 'mostrador', cliente_denominacion: 'CLIENTES VARIOS', subtotal: 17, igv: 3, total: 19.6 });
      });
      component.ngOnInit();
      component.lineas = [linea() as any];
      prepararCobro();

      component.cobrar();
      await espera(0);

      expect(guardadoAlCobrar).not.toBeNull();
      expect(guardadoAlCobrar!.cobro_en_curso).toBe(true);
      expect(component.lineas).toEqual([]);
      expect(localStorage.getItem(CLAVE_ALMACENAMIENTO)).toBeNull();
    });

    it('con cobro_en_curso abre la advertencia, no el aviso normal, y conserva la clave', async () => {
      const warning = vi.spyOn(TestBed.inject(AlertService), 'warning');
      const mostrar = vi.spyOn(TestBed.inject(NotificationService), 'mostrar');
      guardar({ cobro_en_curso: true });

      component.ngOnInit();

      expect(warning).toHaveBeenCalledWith(expect.objectContaining({
        title: 'El cobro de este ticket quedó a medias',
        message: expect.stringContaining('Historial de ventas'),
      }));
      expect(mostrar).not.toHaveBeenCalledWith(expect.objectContaining({ titulo: 'Ticket recuperado' }));
      expect(claveActual()).toBe('pos-guardada');

      // Cobrar el mismo ticket reutiliza la clave: si ya se registró, el servidor no lo duplica.
      prepararCobro();
      component.cobrar();
      await espera(0);
      expect(puntoVentaMock['registrar']).toHaveBeenCalledWith(expect.objectContaining({ clave_idempotencia: 'pos-guardada' }));
    });

    it('VENTA_CLAVE_REUTILIZADA estrena una clave nueva para el siguiente intento', async () => {
      puntoVentaMock['nuevaClaveIdempotencia'] = vi.fn().mockReturnValueOnce('clave-1').mockReturnValue('clave-2');
      puntoVentaMock['registrar'].mockReturnValueOnce(throwError(() => ({
        status: 409, error: { codigo: 'VENTA_CLAVE_REUTILIZADA', message: 'La venta N.º 12 ya se había registrado con otros productos' },
      })));
      component.ngOnInit();
      component.lineas = [linea() as any];
      prepararCobro();
      expect(claveActual()).toBe('clave-1');

      component.cobrar();
      await espera(0);

      expect(claveActual()).toBe('clave-2');
      const guardado = leerBorrador(5);
      expect(guardado?.clave).toBe('clave-2');
      expect(guardado?.cobro_en_curso).toBe(false);
    });

    it('un error de red conserva la clave y deja el cobro marcado como a medias', async () => {
      puntoVentaMock['nuevaClaveIdempotencia'] = vi.fn().mockReturnValueOnce('clave-1').mockReturnValue('clave-2');
      puntoVentaMock['registrar'].mockReturnValueOnce(throwError(() => ({ status: 0 })));
      component.ngOnInit();
      component.lineas = [linea() as any];
      prepararCobro();

      component.cobrar();
      await espera(0);

      expect(claveActual()).toBe('clave-1');
      expect(leerBorrador(5)).toMatchObject({ clave: 'clave-1', cobro_en_curso: true });
    });

    it('un error con respuesta del servidor (4xx) baja la marca de cobro en curso', async () => {
      puntoVentaMock['registrar'].mockReturnValueOnce(throwError(() => ({ status: 400, error: { message: 'Datos inválidos' } })));
      component.ngOnInit();
      component.lineas = [linea() as any];
      prepararCobro();

      component.cobrar();
      await espera(0);

      expect(leerBorrador(5)?.cobro_en_curso).toBe(false);
    });

    describe('llegada con una cotización', () => {
      const cotizacion = () => ({
        estado: 'pendiente', id_proforma: 9, codigo: 'COT-9', id_almacen: null, items: [], observaciones: '',
      });

      it('el ticket recuperado pasa a «en espera» y se carga la cotización', () => {
        const toast = vi.spyOn(TestBed.inject(AlertService), 'toast');
        const porId = vi.fn(() => of(cotizacion()));
        (TestBed.inject(CotizacionService) as any).porId = porId;
        (TestBed.inject(ActivatedRoute) as any).queryParamMap = of({ get: (k: string) => (k === 'cotizacion' ? '9' : null) });
        guardar();

        component.ngOnInit();

        expect(component.enEspera).toHaveLength(1);
        expect(component.enEspera[0].lineas[0].id_producto).toBe(1);
        expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Su ticket anterior quedó en espera' }));
        expect(porId).toHaveBeenCalledWith(9);
        expect(component.idCotizacionCargada).toBe(9);
        expect(component.lineas).toEqual([]); // la cotización no trae productos
      });

      it('con 5 en espera no carga la cotización, avisa y quita el parámetro de la URL', () => {
        const warning = vi.spyOn(TestBed.inject(AlertService), 'warning');
        const porId = vi.fn(() => of(cotizacion()));
        const navigate = vi.fn(() => Promise.resolve(true));
        (TestBed.inject(CotizacionService) as any).porId = porId;
        (TestBed.inject(Router) as any).navigate = navigate;
        (TestBed.inject(ActivatedRoute) as any).queryParamMap = of({ get: (k: string) => (k === 'cotizacion' ? '9' : null) });
        localStorage.setItem('hs.pos.espera', JSON.stringify(
          Array.from({ length: 5 }, (_, i) => ({ id: `e${i}`, fecha: new Date().toISOString(), lineas: [linea(i + 1)], receptor: null, tipo: 2, observaciones: '' })),
        ));
        guardar();

        component.ngOnInit();

        expect(porId).not.toHaveBeenCalled();
        expect(component.lineas).toHaveLength(1); // el ticket recuperado sigue en pantalla
        expect(component.enEspera).toHaveLength(5);
        expect(warning).toHaveBeenCalledWith(expect.objectContaining({
          message: expect.stringContaining('Cobre o descarte una venta en espera para cargar la cotización'),
        }));
        expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { cotizacion: null } }));
      });

      it('si el borrador ya era de esa misma cotización, gana el borrador y no se recarga', () => {
        const porId = vi.fn(() => of(cotizacion()));
        (TestBed.inject(CotizacionService) as any).porId = porId;
        (TestBed.inject(ActivatedRoute) as any).queryParamMap = of({ get: (k: string) => (k === 'cotizacion' ? '9' : null) });
        guardar({ cotizacion: { id: 9, codigo: 'COT-9', id_almacen: 2 } });

        component.ngOnInit();

        expect(porId).not.toHaveBeenCalled();
        expect(component.enEspera).toEqual([]);
        expect(component.lineas).toHaveLength(1);
        expect(component.idCotizacionCargada).toBe(9);
        expect(component.codigoCotizacionCargada).toBe('COT-9');
      });
    });

    it('con productos en el carrito se ve la pista «se guarda solo en este equipo»', () => {
      guardar();
      fixture.detectChanges(); // ngOnInit: restaura el borrador
      const el = fixture.nativeElement as HTMLElement;

      expect((el.querySelector('.pv-guardado-local')?.textContent ?? '').replace(/\s+/g, ' ').trim())
        .toBe('El ticket se guarda solo en este equipo');
    });

    it('sin productos no hay pista', () => {
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).querySelector('.pv-guardado-local')).toBeNull();
    });
  });

  it('irACobro lleva el bloque de cobro a la vista (barra «Total a pagar» del teléfono)', () => {
    const scrollIntoView = vi.fn();
    (component as unknown as { cobro: unknown }).cobro = { nativeElement: { scrollIntoView } };
    component.irACobro();
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
  });
});
