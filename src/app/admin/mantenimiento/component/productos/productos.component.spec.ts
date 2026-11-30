import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Observable, Subject, of, take, throwError } from 'rxjs';

import { ProductosComponent } from './productos.component';
import { urlConstants } from '../../../../constants/urlConstants';
import type { OpcionesEnvio } from '../../../../shared/ficha';
import { Regla, evaluarReglas } from '../../../../shared/utils/campo-errores.util';
import { mensajeDeError } from '../../../../shared/utils/errores-http.util';
import { ControlGuardado } from '../../../../shared/utils/guardado.util';
import { AuthService } from '../../../../auth/service/auth.service';
import { AlertService } from '../../../../shared/services/alert.service';
import { ProductoAdminService } from '../../../service/producto-admin.service';
import { ProductoImagenService } from '../../../service/producto-imagen.service';
import { PuntoVentaService } from '../../../service/punto-venta.service';
import { UnidadMedidaService } from '../../../service/unidad-medida.service';
import { RUTA_CATALOGO_25 } from '../../../template/facturacion-sunat/productos-sin-codigo/catalogo-sunat-25';

/**
 * Estos specs montan Productos sin plantilla, así que no existen `appFicha` ni `appCampo`. Este doble
 * hace con el componente lo mismo que ellos: `validar()` pasa las reglas del componente por los campos
 * que la plantilla liga a `[appCampo]`, y `enviar()` imita a `FichaDirective.enviar` (un envío a la vez;
 * el éxito va a `exito`; el fallo deja el motivo en la banda de la ficha, sin ventana).
 */
function ponerFicha(component: ProductosComponent) {
  const control = new ControlGuardado(() => {}, { poner: () => null, quitar: () => {} });
  const campos = (): [unknown, Regla | readonly Regla[]][] => {
    const f = component.formulario;
    return [
      [f.nombre, component.reglasNombre],
      [f.sku, component.reglasSku],
      [f.codigo_barras, component.reglasBarras],
      [f.codigo_sunat, component.reglasSunat],
      [f.precio_compra, component.reglasCompra],
      [component.margenFicha, component.reglasMargen],
      [f.precio_venta, component.reglasVenta],
      [f.descuento, component.reglasDescuento],
      [f.unidad_medida, component.reglasUnidad],
      [f.stock, component.reglasStock],
    ];
  };
  const ficha = {
    /** Mensajes que habrían salido junto a los campos en el último «guardar». */
    errores: [] as string[],
    get estado() {
      return control.estado;
    },
    get motivo() {
      return control.motivo;
    },
    hayCambios: () => false,
    crearOtro: () => false,
    cerrarEnFila: vi.fn(),
    validar(): boolean {
      ficha.errores = campos()
        .map(([valor, reglas]) => evaluarReglas(valor, reglas)?.mensaje)
        .filter((m): m is string => !!m);
      return !ficha.errores.length;
    },
    enviar<T>(peticion: () => Observable<T>, opciones: OpcionesEnvio<T>): boolean {
      if (!control.empezar()) return false;
      peticion()
        .pipe(take(1))
        .subscribe({
          next: (r) => {
            control.exito(true);
            opciones.exito(r);
          },
          error: (e) =>
            control.fallo(opciones.motivo ? opciones.motivo(e) : mensajeDeError(e, 'Intente de nuevo en unos segundos.')),
        });
      return true;
    },
  };
  Object.defineProperty(component, 'ficha', { value: () => ficha });
  return ficha;
}

/**
 * Ficha de producto: el stock que se edita es el de ESE producto en ESE almacén. Antes se
 * buscaba entre las 200 primeras filas del almacén y, si no estaba, se asumía 0: el ajuste
 * al guardar quedaba calculado contra 0. Ahora se lee de una vez el stock en todos los almacenes
 * (`/inventario/stock-producto/:id`), cambiar de almacén no pide nada y el ajuste viaja dentro
 * del PUT de edición (`ajuste_stock`), que el servidor aplica todo o nada.
 */
describe('ProductosComponent · stock de la ficha', () => {
  let http: HttpTestingController;
  let component: ProductosComponent;
  let ficha: ReturnType<typeof ponerFicha>;
  const producto: any = {
    id_producto: 9,
    nombre: 'Clavo 2"',
    descripcion: '',
    descripcion_corta: '',
    codigo_barras: '',
    sku: 'CLA-2',
    precio_compra: 0.1,
    precio_venta: 0.2,
    descuento: 0,
    unidad_medida: 'NIU',
    estado: true,
    destacado: false,
    stock_total: 999,
    total_imagenes: 0,
  };
  const productos = {
    listar: vi.fn(() => of([producto])),
    categorias: vi.fn(() => of([])),
    marcas: vi.fn(() => of([])),
    catalogoSunat25: vi.fn(() => of([])),
    actualizar: vi.fn((_id: number, _datos: any) => of(producto)),
  };
  const alerta = { toast: vi.fn(), error: vi.fn(), confirm: vi.fn() };
  const urlStock = urlConstants.inventario.stockProducto(9);
  const esStock = (r: { url: string }) => r.url === urlStock;
  const filaStock = (idAlmacen: number, stock: number, registrado = true) => ({
    id_almacen: idAlmacen, almacen: `Almacén ${idAlmacen}`, sucursal: 'Lurín', stock, registrado,
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    await TestBed.configureTestingModule({
      imports: [ProductosComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ProductoAdminService, useValue: productos },
        { provide: ProductoImagenService, useValue: { listar: vi.fn(() => of([])) } },
        { provide: AlertService, useValue: alerta },
        { provide: AuthService, useValue: { puedeEditarCatalogo: () => true } },
      ],
    })
      .overrideComponent(ProductosComponent, { set: { template: '' } })
      .compileComponents();
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ProductosComponent);
    component = fixture.componentInstance;
    ficha = ponerFicha(component);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  const conAlmacenes = (...ids: number[]) =>
    http.expectOne(urlConstants.inventario.almacenes).flush(
      (ids.length ? ids : [1]).map((id) => ({ id_almacen: id, nombre: `Almacén ${id}`, sucursal: 'Lurín' })),
    );

  it('pide el stock del producto en todos los almacenes (una consulta) y manda el ajuste dentro del PUT', () => {
    conAlmacenes();
    component.abrirEdicion(producto);

    const consulta = http.expectOne(esStock);
    expect(consulta.request.method).toBe('GET');
    expect(consulta.request.params.keys()).toEqual([]);
    consulta.flush([filaStock(1, 230)]);
    expect(component.stockActualEdicion).toBe(230);
    expect(component.stockVerificado).toBe(true);

    component.formulario.stock = 250;
    component.guardar();

    // El ajuste se calcula contra el stock real leído; ahora lo garantiza el servidor (stock_anterior).
    expect(productos.actualizar).toHaveBeenCalledTimes(1);
    expect(productos.actualizar).toHaveBeenCalledWith(
      9,
      expect.objectContaining({ ajuste_stock: { id_almacen: 1, stock_nuevo: 250, stock_anterior: 230 } }),
    );
    http.expectNone(urlConstants.inventario.ajuste);
  });

  it('sin fila en el almacén muestra 0 como dato real ("sin stock registrado")', () => {
    conAlmacenes();
    component.abrirEdicion(producto);
    http.expectOne(esStock).flush([filaStock(1, 0, false)]);

    expect(component.sinStockRegistrado).toBe(true);
    expect(component.stockVerificado).toBe(true);
    expect(component.stockActualEdicion).toBe(0);

    component.formulario.stock = 5;
    component.guardar();
    expect(productos.actualizar).toHaveBeenCalledWith(
      9,
      expect.objectContaining({ ajuste_stock: { id_almacen: 1, stock_nuevo: 5, stock_anterior: 0 } }),
    );
    http.expectNone(urlConstants.inventario.ajuste);
  });

  it('si la respuesta no trae el almacén elegido no asume 0 y no deja guardar', () => {
    conAlmacenes();
    component.abrirEdicion(producto);
    http.expectOne(esStock).flush([filaStock(7, 50), filaStock(8, 70)]);

    expect(component.stockVerificado).toBe(false);
    expect(component.errorStock).toContain('No se pudo leer el stock');

    component.formulario.stock = 250;
    component.guardar();
    expect(productos.actualizar).not.toHaveBeenCalled();
    http.expectNone(urlConstants.inventario.ajuste);
    // El aviso sale junto al campo de stock.
    expect(ficha.errores).toEqual([component.errorStock]);
  });

  it('si la ficha se abrió antes de llegar los almacenes, lee el stock en cuanto llegan', () => {
    component.abrirEdicion(producto);
    http.expectNone(esStock);

    conAlmacenes();
    http.expectOne(esStock).flush([filaStock(1, 12)]);
    expect(component.stockActualEdicion).toBe(12);
    expect(component.stockVerificado).toBe(true);
  });

  it('cambiar de almacén no hace otra petición: toma el stock de la lectura única', () => {
    conAlmacenes(1, 2);
    component.abrirEdicion(producto);
    http.expectOne(esStock).flush([filaStock(1, 230), filaStock(2, 0, false)]);
    expect(component.stockActualEdicion).toBe(230);

    component.cambiarAlmacenStock(2);
    expect(component.idAlmacenStock).toBe(2);
    expect(component.stockActualEdicion).toBe(0);
    expect(component.sinStockRegistrado).toBe(true);
    expect(component.stockVerificado).toBe(true);
    expect(component.formulario.stock).toBe(0);

    component.cambiarAlmacenStock(1);
    expect(component.stockActualEdicion).toBe(230);
    expect(component.sinStockRegistrado).toBe(false);
    // Ninguna petición pendiente ni nueva (afterEach verifica además que no quedó nada).
    http.expectNone(() => true);
  });

  it('cambiar de almacén con la lectura aún en vuelo aplica el almacén elegido al llegar', () => {
    conAlmacenes(1, 2);
    component.abrirEdicion(producto);
    const consulta = http.expectOne(esStock);

    component.cambiarAlmacenStock(2);
    expect(component.stockVerificado).toBe(false);
    http.expectNone(esStock);

    consulta.flush([filaStock(1, 230), filaStock(2, 40)]);
    expect(component.idAlmacenStock).toBe(2);
    expect(component.stockActualEdicion).toBe(40);
    expect(component.stockVerificado).toBe(true);
  });

  it('si la lectura falló, cambiar de almacén la reintenta', () => {
    conAlmacenes(1, 2);
    component.abrirEdicion(producto);
    http.expectOne(esStock).flush({ message: 'caído' }, { status: 500, statusText: 'Error' });
    expect(component.stockVerificado).toBe(false);
    expect(component.errorStock).not.toBe('');

    component.cambiarAlmacenStock(2);
    http.expectOne(esStock).flush([filaStock(1, 3), filaStock(2, 8)]);
    expect(component.stockActualEdicion).toBe(8);
    expect(component.stockVerificado).toBe(true);
    expect(component.errorStock).toBe('');
  });

  it('sin cambio de stock el PUT no lleva ajuste_stock', () => {
    conAlmacenes();
    component.abrirEdicion(producto);
    http.expectOne(esStock).flush([filaStock(1, 230)]);

    component.guardar();

    expect(productos.actualizar).toHaveBeenCalledTimes(1);
    expect(productos.actualizar.mock.calls[0][1]).not.toHaveProperty('ajuste_stock');
    expect(productos.actualizar.mock.calls[0][1]).not.toHaveProperty('stock');
  });

  it('editar con stock distinto es UNA petición: la fila toma el stock_total del servidor, toast y cierra', () => {
    conAlmacenes();
    component.abrirEdicion(producto);
    http.expectOne(esStock).flush([filaStock(1, 230)]);
    productos.actualizar.mockReturnValueOnce(of({ ...producto, stock_total: 250 }));

    component.formulario.stock = 250;
    component.guardar();

    http.expectNone(urlConstants.inventario.ajuste);
    expect(component.productos.find((p) => p.id_producto === 9)?.stock_total).toBe(250);
    expect(alerta.toast).toHaveBeenCalledWith(expect.objectContaining({ type: 'success', title: 'Cambios y stock guardados' }));
    expect(component.panelAbierto).toBe(false);
    expect(component.guardando).toBe(false);
  });

  it('sin ajuste el toast dice «Cambios guardados»', () => {
    conAlmacenes();
    component.abrirEdicion(producto);
    http.expectOne(esStock).flush([filaStock(1, 230)]);

    component.guardar();

    expect(alerta.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Cambios guardados' }));
    expect(component.panelAbierto).toBe(false);
  });

  it('409 STOCK_DESACTUALIZADO: avisa, vuelve a leer el stock y deja la ficha abierta', () => {
    conAlmacenes();
    component.abrirEdicion(producto);
    http.expectOne(esStock).flush([filaStock(1, 230)]);
    productos.actualizar.mockReturnValueOnce(throwError(() => ({
      status: 409,
      error: {
        codigo: 'STOCK_DESACTUALIZADO',
        stock_actual: 7,
        message: 'El stock de este producto en ese almacén cambió mientras lo editaba: ahora hay 7. Recargue la ficha y vuelva a intentar.',
      },
    })));

    component.formulario.stock = 250;
    component.guardar();

    // El motivo queda en la banda de la ficha.
    expect(ficha.estado).toBe('error');
    expect(ficha.motivo).toContain('ahora hay 7');
    expect(component.panelAbierto).toBe(true);
    expect(component.editando).not.toBeNull();
    expect(component.guardando).toBe(false);
    // Mientras llega el stock nuevo no se puede volver a guardar.
    expect(component.stockVerificado).toBe(false);

    http.expectOne(esStock).flush([filaStock(1, 7)]);
    expect(component.stockActualEdicion).toBe(7);
    expect(component.formulario.stock).toBe(7);
    expect(component.stockVerificado).toBe(true);
    expect(component.panelAbierto).toBe(true);
  });

  it('otro error al guardar no recarga el stock y también deja la ficha abierta', () => {
    conAlmacenes();
    component.abrirEdicion(producto);
    http.expectOne(esStock).flush([filaStock(1, 230)]);
    productos.actualizar.mockReturnValueOnce(throwError(() => ({ status: 500, error: { message: 'caído' } })));

    component.formulario.stock = 250;
    component.guardar();

    expect(ficha.estado).toBe('error');
    expect(ficha.motivo).toContain('caído');
    http.expectNone(esStock);
    expect(component.panelAbierto).toBe(true);
    expect(component.stockVerificado).toBe(true);
  });
});

/**
 * Un producto nuevo debe verse siempre: el POS no puede quedarse con su caché de 3 min
 * y la lista no debe esconderlo por filtros que había activos.
 */
describe('ProductosComponent · visibilidad del producto nuevo', () => {
  let component: ProductosComponent;
  let puntoVenta: PuntoVentaService;
  const existente: any = {
    id_producto: 1, nombre: 'Martillo', sku: 'MAR', codigo_barras: '', categoria: 'Herramientas',
    marca: '', id_categoria: 5, estado: true, stock_total: 10, total_imagenes: 1,
  };
  const nuevo: any = {
    id_producto: 2, nombre: 'Cinta', sku: 'CIN', codigo_barras: '', categoria: 'Otros',
    marca: '', id_categoria: 7, estado: true, stock_total: 0, total_imagenes: 0,
  };
  const productos = {
    listar: vi.fn(() => of([existente])),
    categorias: vi.fn(() => of([])),
    marcas: vi.fn(() => of([])),
    catalogoSunat25: vi.fn(() => of([])),
    crear: vi.fn(() => of(nuevo)),
    actualizar: vi.fn(() => of(existente)),
    eliminar: vi.fn(() => of(undefined)),
  };
  const alerta = { toast: vi.fn(), error: vi.fn(), confirmarPeligro: vi.fn() };

  beforeEach(async () => {
    vi.clearAllMocks();
    await TestBed.configureTestingModule({
      imports: [ProductosComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ProductoAdminService, useValue: productos },
        { provide: ProductoImagenService, useValue: { listar: vi.fn(() => of([])) } },
        { provide: AlertService, useValue: alerta },
        { provide: AuthService, useValue: { puedeEditarCatalogo: () => true } },
      ],
    })
      .overrideComponent(ProductosComponent, { set: { template: '' } })
      .compileComponents();
    puntoVenta = TestBed.inject(PuntoVentaService);
    vi.spyOn(puntoVenta, 'invalidarCatalogo');
    const fixture = TestBed.createComponent(ProductosComponent);
    component = fixture.componentInstance;
    ponerFicha(component);
    fixture.detectChanges();
  });

  const llenarNuevo = (stock: number) => {
    component.abrirNuevo();
    component.formulario.nombre = 'Cinta';
    component.formulario.precio_venta = 3;
    component.formulario.stock = stock;
  };

  it('crear con filtros activos que lo esconden: limpia los filtros e invalida el catálogo del POS', () => {
    component.filtroCategoria = 5;
    component.filtroEstado = 'activos';
    component.filtro = 'martillo';
    llenarNuevo(4);

    component.guardar();

    expect(component.productosFiltrados.map((p) => p.id_producto)).toContain(2);
    expect(component.filtro).toBe('');
    expect(component.filtroCategoria).toBe('');
    expect(component.filtroEstado).toBe('');
    expect(puntoVenta.invalidarCatalogo).toHaveBeenCalled();
    expect(alerta.toast).toHaveBeenCalledWith(expect.objectContaining({ type: 'success', title: 'Producto creado' }));
  });

  it('crear con filtros que sí lo muestran: no toca los filtros', () => {
    component.filtroEstado = 'activos';
    llenarNuevo(4);

    component.guardar();

    expect(component.filtroEstado).toBe('activos');
  });

  it('crear con stock 0 avisa que no se podrá vender hasta ingresar stock', () => {
    llenarNuevo(0);

    component.guardar();

    expect(alerta.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Creado sin stock: no se podrá vender hasta ingresar stock' }),
    );
  });

  it('eliminar y alternar estado invalidan el catálogo del POS', async () => {
    alerta.confirmarPeligro.mockResolvedValue(true);
    (puntoVenta.invalidarCatalogo as any).mockClear();

    component.alternarEstado(existente);
    expect(puntoVenta.invalidarCatalogo).toHaveBeenCalledTimes(1);

    await component.eliminar(existente);
    expect(puntoVenta.invalidarCatalogo).toHaveBeenCalledTimes(2);
  });

  it('el toggle cambia la fila antes de la respuesta y la deja como responda el servidor', () => {
    const respuesta = new Subject<any>();
    (productos.actualizar as any).mockReturnValueOnce(respuesta);

    component.alternarEstado(existente);

    expect(productos.actualizar).toHaveBeenCalledWith(1, { nombre: 'Martillo', estado: false });
    // Antes de que responda el servidor la fila ya cambió y el botón queda bloqueado.
    expect(component.productos.find((p) => p.id_producto === 1)?.estado).toBe(false);
    expect(component.cambiandoEstado.has(1)).toBe(true);

    respuesta.next({ ...existente, estado: false });
    respuesta.complete();

    expect(component.productos.find((p) => p.id_producto === 1)?.estado).toBe(false);
    expect(component.cambiandoEstado.has(1)).toBe(false);
    expect(alerta.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Producto desactivado' }));
  });

  it('el toggle revierte la fila si el servidor falla, avisa y libera el botón', () => {
    const respuesta = new Subject<any>();
    (productos.actualizar as any).mockReturnValueOnce(respuesta);
    (puntoVenta.invalidarCatalogo as any).mockClear();

    component.alternarEstado(existente);
    expect(component.productos.find((p) => p.id_producto === 1)?.estado).toBe(false);

    respuesta.error({ status: 500, error: { message: 'caído' } });

    expect(component.productos.find((p) => p.id_producto === 1)?.estado).toBe(true);
    expect(component.cambiandoEstado.has(1)).toBe(false);
    expect(alerta.error).toHaveBeenCalledTimes(1);
    expect(puntoVenta.invalidarCatalogo).not.toHaveBeenCalled();
  });

  it('un segundo clic mientras la petición está en vuelo no envía otra', () => {
    const respuesta = new Subject<any>();
    (productos.actualizar as any).mockReturnValueOnce(respuesta);

    component.alternarEstado(existente);
    component.alternarEstado(existente);

    expect(productos.actualizar).toHaveBeenCalledTimes(1);
    respuesta.complete();
  });
});

/**
 * Peticiones reales (servicios de verdad, HttpClient de prueba): con la caché de categorías, marcas y
 * catálogo SUNAT caliente, abrir «Nuevo» no hace ninguna petición, abrir «Editar» hace solo tres (fotos,
 * sus mejoras y stock) y cambiar de almacén ninguna.
 */
describe('ProductosComponent · peticiones con la caché caliente', () => {
  let http: HttpTestingController;
  let component: ProductosComponent;
  const producto: any = {
    id_producto: 9, nombre: 'Clavo', sku: 'CLA', codigo_barras: '', precio_compra: 1, precio_venta: 2,
    descuento: 0, unidad_medida: 'NIU', estado: true, destacado: false, stock_total: 4, total_imagenes: 0,
    id_marca: 1, marca: 'Bosch',
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProductosComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AlertService, useValue: { toast: vi.fn(), error: vi.fn(), confirm: vi.fn() } },
        { provide: AuthService, useValue: { puedeEditarCatalogo: () => true } },
      ],
    })
      .overrideComponent(ProductosComponent, { set: { template: '' } })
      .compileComponents();
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ProductosComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    // Entrar a Productos: 4 peticiones (lista, categorías, marcas, almacenes) y nada más.
    http.expectOne(urlConstants.producto.base).flush([producto]);
    http.expectOne(urlConstants.categoria).flush([{ id_categoria: 1, nombre: 'Obra' }]);
    http.expectOne(urlConstants.marca).flush([{ id_marca: 1, nombre: 'Bosch' }]);
    http.expectOne(urlConstants.inventario.almacenes).flush([
      { id_almacen: 1, nombre: 'Principal', sucursal: 'Lurín' },
      { id_almacen: 2, nombre: 'Tienda', sucursal: 'Lurín' },
    ]);
    // El catálogo SUNAT (para sugerir el código) no se pide al entrar: se pide al abrir la primera
    // ficha y queda en memoria. Aquí ya está, como el resto de la caché caliente.
    http.expectNone(RUTA_CATALOGO_25);
    TestBed.inject(ProductoAdminService).catalogoSunat25().subscribe();
    http.expectOne(RUTA_CATALOGO_25).flush({ clases: [['30111500', 'Cemento']] });
  });

  afterEach(() => http.verify());

  it('abrirNuevo() con la caché caliente no genera peticiones y las marcas siguen en el select', () => {
    component.abrirNuevo();

    expect(http.match(() => true)).toEqual([]);
    expect(component.marcas.map((m) => m.nombre)).toEqual(['Bosch']);
  });

  it('abrirEdicion() hace exactamente tres peticiones (fotos, sus mejoras y stock) y cambiar de almacén ninguna', () => {
    component.abrirEdicion(producto);

    const pendientes = http.match(() => true);
    expect(pendientes.map((p) => p.request.url).sort()).toEqual(
      [
        urlConstants.producto.images(9),
        urlConstants.producto.imagesMejoras(9),
        urlConstants.inventario.stockProducto(9),
      ].sort(),
    );
    pendientes.forEach((p) => {
      if (p.request.url === urlConstants.inventario.stockProducto(9)) {
        p.flush([
          { id_almacen: 1, almacen: 'Principal', sucursal: 'Lurín', stock: 4, registrado: true },
          { id_almacen: 2, almacen: 'Tienda', sucursal: 'Lurín', stock: 0, registrado: false },
        ]);
      } else if (p.request.url === urlConstants.producto.imagesMejoras(9)) {
        p.flush({ disponible: false, mejoras: [] });
      } else {
        p.flush([]);
      }
    });

    component.cambiarAlmacenStock(2);
    expect(http.match(() => true)).toEqual([]);
    expect(component.stockActualEdicion).toBe(0);
  });
});

/**
 * Unidad de medida: un producto cargado con un valor antiguo (UND, kg) se guarda con su código
 * y uno que no es ninguna unidad conocida no se envía (el selector lo marca inválido).
 */
describe('ProductosComponent · unidad de medida', () => {
  let http: HttpTestingController;
  let component: ProductosComponent;
  let ficha: ReturnType<typeof ponerFicha>;
  const base: any = {
    id_producto: 9, nombre: 'Plancha', descripcion: '', descripcion_corta: '', codigo_barras: '', sku: 'PL',
    precio_compra: 1, precio_venta: 2, descuento: 0, unidad_medida: 'UND', estado: true, destacado: false,
    stock_total: 3, total_imagenes: 0,
  };
  const productos = {
    listar: vi.fn(() => of([base])),
    categorias: vi.fn(() => of([])),
    marcas: vi.fn(() => of([])),
    catalogoSunat25: vi.fn(() => of([])),
    actualizar: vi.fn(() => of(base)),
  };
  const alerta = { toast: vi.fn(), error: vi.fn(), confirm: vi.fn() };

  beforeEach(async () => {
    vi.clearAllMocks();
    await TestBed.configureTestingModule({
      imports: [ProductosComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ProductoAdminService, useValue: productos },
        { provide: ProductoImagenService, useValue: { listar: vi.fn(() => of([])) } },
        { provide: AlertService, useValue: alerta },
        { provide: AuthService, useValue: { puedeEditarCatalogo: () => true } },
      ],
    })
      .overrideComponent(ProductosComponent, { set: { template: '' } })
      .compileComponents();
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ProductosComponent);
    component = fixture.componentInstance;
    ficha = ponerFicha(component);
    fixture.detectChanges();
    http.expectOne(urlConstants.inventario.almacenes).flush([{ id_almacen: 1, nombre: 'Principal', sucursal: 'Lurín' }]);
  });

  afterEach(() => http.verify());

  /** Carga el catálogo del servidor para que una unidad desconocida cuente como inválida. */
  const conCatalogoDelServidor = () => {
    TestBed.inject(UnidadMedidaService).cargar().subscribe();
    http.expectOne(urlConstants.producto.unidades).flush({
      grupos: ['Conteo'],
      unidades: [{ codigo: 'NIU', nombre: 'Unidad', abreviatura: 'und', grupo: 'Conteo', frecuente: true, visible: true }],
      alias: { UND: 'NIU' },
    });
  };

  const abrirYVerificarStock = (producto: any) => {
    component.abrirEdicion(producto);
    http.expectOne(urlConstants.inventario.stockProducto(9))
      .flush([{ id_almacen: 1, almacen: 'Principal', sucursal: 'Lurín', stock: 3, registrado: true }]);
  };

  it('editar un producto con UND se puede guardar y envía NIU', () => {
    conCatalogoDelServidor();
    abrirYVerificarStock(base);
    expect(component.formulario.unidad_medida).toBe('UND');

    component.guardar();

    expect(productos.actualizar).toHaveBeenCalledWith(9, expect.objectContaining({ unidad_medida: 'NIU' }));
  });

  it('una unidad que no es ninguna conocida corta el guardado con un aviso', () => {
    conCatalogoDelServidor();
    abrirYVerificarStock({ ...base, unidad_medida: 'Plancha X' });

    component.guardar();

    expect(productos.actualizar).not.toHaveBeenCalled();
    // El aviso sale junto al campo de unidad.
    expect(ficha.errores).toEqual([expect.stringContaining('Plancha X')]);
  });

  it('un producto sin unidad se guarda como NIU', () => {
    conCatalogoDelServidor();
    abrirYVerificarStock({ ...base, unidad_medida: '' });

    component.guardar();

    expect(productos.actualizar).toHaveBeenCalledWith(9, expect.objectContaining({ unidad_medida: 'NIU' }));
  });

  it('envía el código SUNAT recortado', () => {
    conCatalogoDelServidor();
    abrirYVerificarStock({ ...base, codigo_sunat: '30111500' });
    expect(component.formulario.codigo_sunat).toBe('30111500');

    component.formulario.codigo_sunat = ' 30111600 ';
    component.guardar();

    expect(productos.actualizar).toHaveBeenCalledWith(9, expect.objectContaining({ codigo_sunat: '30111600' }));
  });

  it('envía cadena vacía cuando se vacía el código SUNAT', () => {
    conCatalogoDelServidor();
    abrirYVerificarStock({ ...base, codigo_sunat: '30111500' });

    component.formulario.codigo_sunat = '';
    component.guardar();

    expect(productos.actualizar).toHaveBeenCalledWith(9, expect.objectContaining({ codigo_sunat: '' }));
  });

  it('un código SUNAT que no tiene 8 dígitos corta el guardado con un aviso', () => {
    conCatalogoDelServidor();
    abrirYVerificarStock({ ...base, codigo_sunat: null });
    expect(component.formulario.codigo_sunat).toBe('');

    component.formulario.codigo_sunat = '3011150';
    component.guardar();

    expect(productos.actualizar).not.toHaveBeenCalled();
    expect(ficha.errores).toEqual(['El código SUNAT lleva 8 dígitos.']);
  });
});

/**
 * Fotos al crear: quedan en cola local y se suben (en trozos de 10) recién cuando el producto
 * existe. Si la subida falla el producto NO se vuelve a crear: el panel pasa a edición con la cola.
 */
describe('ProductosComponent · fotos al crear', () => {
  let component: ProductosComponent;
  let puntoVenta: PuntoVentaService;
  const nuevo: any = {
    id_producto: 2, nombre: 'Cinta', sku: 'CIN', codigo_barras: '', categoria: 'Otros',
    marca: '', id_categoria: 7, estado: true, stock_total: 0, total_imagenes: 0,
  };
  const productos = {
    listar: vi.fn(() => of([])),
    categorias: vi.fn(() => of([])),
    marcas: vi.fn(() => of([])),
    catalogoSunat25: vi.fn(() => of([])),
    crear: vi.fn(() => of(nuevo)),
    actualizar: vi.fn(() => of(nuevo)),
  };
  const imagenes = {
    listar: vi.fn(() => of([])),
    subir: vi.fn((_id: number, archivos: File[]) =>
      of(archivos.map((a, i) => ({ id_imagen: i + 1, url: a.name, thumb_url: a.name, is_primary: i === 0 })))),
  };
  const alerta = { toast: vi.fn(), error: vi.fn(), confirm: vi.fn() };
  let revocadas: string[];
  let contador: number;

  const foto = (nombre: string, tipo = 'image/jpeg') => new File(['x'], nombre, { type: tipo });
  const fotos = (n: number) => Array.from({ length: n }, (_, i) => foto(`f${i + 1}.jpg`));
  const nombresSubidos = (llamada: number) => (imagenes.subir.mock.calls[llamada][1] as File[]).map((a) => a.name);

  beforeEach(async () => {
    vi.clearAllMocks();
    revocadas = [];
    contador = 0;
    (URL as any).createObjectURL = vi.fn(() => `blob:foto-${++contador}`);
    (URL as any).revokeObjectURL = vi.fn((url: string) => revocadas.push(url));
    await TestBed.configureTestingModule({
      imports: [ProductosComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ProductoAdminService, useValue: productos },
        { provide: ProductoImagenService, useValue: imagenes },
        { provide: AlertService, useValue: alerta },
        { provide: AuthService, useValue: { puedeEditarCatalogo: () => true } },
      ],
    })
      .overrideComponent(ProductosComponent, { set: { template: '' } })
      .compileComponents();
    puntoVenta = TestBed.inject(PuntoVentaService);
    vi.spyOn(puntoVenta, 'invalidarCatalogo');
    const fixture = TestBed.createComponent(ProductosComponent);
    component = fixture.componentInstance;
    ponerFicha(component);
    fixture.detectChanges();
    component.abrirNuevo();
    component.formulario.nombre = 'Cinta';
    component.formulario.precio_venta = 3;
    component.formulario.stock = 4;
  });

  it('las fotos válidas entran a la cola (la primera es la principal) y las inválidas se avisan por nombre', async () => {
    await component.agregarFotosPendientes([foto('a.jpg'), foto('b.heic', 'image/heic'), foto('c.png', 'image/png')]);

    expect(component.fotosPendientes.map((f) => f.archivo.name)).toEqual(['a.jpg', 'c.png']);
    expect(component.fotosPendientes.every((f) => f.vista.startsWith('blob:'))).toBe(true);
    expect(alerta.toast).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'warning', title: 'b.heic: formato HEIC no admitido, use JPG o PNG' }),
    );
    expect(imagenes.subir).not.toHaveBeenCalled();
  });

  it('quitar y marcar principal reordenan la cola y quitar libera la miniatura', async () => {
    await component.agregarFotosPendientes(fotos(3));
    const vistas = component.fotosPendientes.map((f) => f.vista);

    component.hacerPrincipalPendiente(2);
    expect(component.fotosPendientes.map((f) => f.archivo.name)).toEqual(['f3.jpg', 'f1.jpg', 'f2.jpg']);

    component.alIniciarArrastreFoto(0);
    component.alSoltarFotoEn(2);
    expect(component.fotosPendientes.map((f) => f.archivo.name)).toEqual(['f1.jpg', 'f2.jpg', 'f3.jpg']);

    component.quitarFotoPendiente(1);
    expect(component.fotosPendientes.map((f) => f.archivo.name)).toEqual(['f1.jpg', 'f3.jpg']);
    expect(revocadas).toEqual([vistas[1]]);
  });

  it('crea el producto y luego sube las fotos en orden (principal primero); cierra con «Producto creado con N fotos»', async () => {
    await component.agregarFotosPendientes(fotos(3));
    component.hacerPrincipalPendiente(2);

    component.guardar();

    expect(productos.crear).toHaveBeenCalledTimes(1);
    expect(imagenes.subir).toHaveBeenCalledTimes(1);
    expect(productos.crear.mock.invocationCallOrder[0]).toBeLessThan(imagenes.subir.mock.invocationCallOrder[0]);
    expect(imagenes.subir.mock.calls[0][0]).toBe(2);
    expect(nombresSubidos(0)).toEqual(['f3.jpg', 'f1.jpg', 'f2.jpg']);
    expect(alerta.toast).toHaveBeenCalledWith(expect.objectContaining({ type: 'success', title: 'Producto creado con 3 fotos' }));
    expect(alerta.toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Producto creado' }));
    expect(component.panelAbierto).toBe(false);
    expect(component.guardando).toBe(false);
    expect(component.fotosPendientes).toEqual([]);
    expect(revocadas.length).toBe(3);
    expect(puntoVenta.invalidarCatalogo).toHaveBeenCalled();
    expect(component.productos[0]).toEqual(expect.objectContaining({ id_producto: 2, total_imagenes: 3, imagen_url: 'f3.jpg' }));
  });

  it('sin fotos mantiene el flujo de antes (queda en edición, toast «Producto creado»)', () => {
    component.guardar();

    expect(imagenes.subir).not.toHaveBeenCalled();
    expect(alerta.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Producto creado' }));
    expect(component.editando).toEqual(nuevo);
    expect(component.panelAbierto).toBe(true);
  });

  it('respeta el límite del backend: 23 fotos se suben en lotes de 10, 10 y 3', async () => {
    await component.agregarFotosPendientes(fotos(23));

    component.guardar();

    expect(imagenes.subir).toHaveBeenCalledTimes(3);
    expect([0, 1, 2].map((i) => nombresSubidos(i).length)).toEqual([10, 10, 3]);
    expect(nombresSubidos(1)[0]).toBe('f11.jpg');
    expect(alerta.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Producto creado con 23 fotos' }));
  });

  it('creación OK y subida fallida: no duplica el producto, pasa a edición con la cola y se puede reintentar', async () => {
    await component.agregarFotosPendientes(fotos(2));
    imagenes.subir.mockReturnValueOnce(throwError(() => new Error('red caída')));

    component.guardar();

    expect(productos.crear).toHaveBeenCalledTimes(1);
    expect(component.panelAbierto).toBe(true);
    expect(component.editando).toEqual(nuevo);
    expect(component.guardando).toBe(false);
    expect(component.subiendo).toBe(false);
    expect(component.fotosPendientes.map((f) => f.archivo.name)).toEqual(['f1.jpg', 'f2.jpg']);
    expect(component.fotosPendientes.every((f) => !!f.error)).toBe(true);
    expect(alerta.error).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Producto creado; 2 fotos no se subieron' }),
    );
    expect(revocadas).toEqual([]);

    component.reintentarFotosPendientes();

    expect(productos.crear).toHaveBeenCalledTimes(1);
    expect(imagenes.subir).toHaveBeenCalledTimes(2);
    expect(imagenes.subir.mock.calls[1][0]).toBe(2);
    expect(nombresSubidos(1)).toEqual(['f1.jpg', 'f2.jpg']);
    expect(component.fotosPendientes).toEqual([]);
    expect(component.imagenes.length).toBe(2);
    expect(alerta.toast).toHaveBeenCalledWith(expect.objectContaining({ type: 'success', title: '2 fotos subidas' }));
  });

  it('si falla el segundo lote, el primero ya no está en la cola y solo se reintenta el resto', async () => {
    await component.agregarFotosPendientes(fotos(12));
    imagenes.subir
      .mockReturnValueOnce(of(fotos(10).map((a, i) => ({ id_imagen: i + 1, url: a.name, is_primary: i === 0 })) as any))
      .mockReturnValueOnce(throwError(() => new Error('timeout')));

    component.guardar();

    expect(component.fotosPendientes.map((f) => f.archivo.name)).toEqual(['f11.jpg', 'f12.jpg']);
    expect(alerta.error).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Producto creado; 2 fotos no se subieron' }),
    );

    component.reintentarFotosPendientes();

    expect(nombresSubidos(2)).toEqual(['f11.jpg', 'f12.jpg']);
    expect(productos.crear).toHaveBeenCalledTimes(1);
    expect(component.fotosPendientes).toEqual([]);
  });

  it('no deja crear mientras se preparan las fotos', async () => {
    const preparando = component.agregarFotosPendientes(fotos(1));
    expect(component.preparandoFotos).toBe(true);

    component.guardar();
    expect(productos.crear).not.toHaveBeenCalled();
    expect(alerta.toast).toHaveBeenCalledWith(expect.objectContaining({ type: 'warning' }));

    await preparando;
    expect(component.preparandoFotos).toBe(false);
  });

  it('cancelar el panel y destruir el componente liberan las miniaturas', async () => {
    await component.agregarFotosPendientes(fotos(2));
    component.cerrarPanel();
    expect(component.fotosPendientes).toEqual([]);
    expect(revocadas.sort()).toEqual(['blob:foto-1', 'blob:foto-2']);

    component.abrirNuevo();
    await component.agregarFotosPendientes(fotos(1));
    component.ngOnDestroy();
    expect(revocadas).toContain('blob:foto-3');
  });
});

describe('ProductosComponent · corregir y subir varias fotos (producto existente)', () => {
  let component: ProductosComponent;
  let puntoVenta: PuntoVentaService;
  const existente: any = {
    id_producto: 8, nombre: 'Cemento', sku: 'CEM', codigo_barras: '', categoria: 'Obra', marca: '',
    id_categoria: 7, estado: true, stock_total: 5, total_imagenes: 3, imagen_url: 'a.jpg', thumb_url: 'a.jpg',
  };
  const galeria = (...nombres: string[]) =>
    nombres.map((n, i) => ({ id_imagen: i + 1, url: n, thumb_url: n, is_primary: i === 0 }));
  const productos = {
    listar: vi.fn(() => of([existente])),
    categorias: vi.fn(() => of([])),
    marcas: vi.fn(() => of([])),
    catalogoSunat25: vi.fn(() => of([])),
    actualizar: vi.fn(() => of(existente)),
  };
  const imagenes = {
    listar: vi.fn((_id: number) => of(galeria('a.jpg', 'b.jpg', 'c.jpg'))),
    subir: vi.fn((_id: number, archivos: File[]) => of(galeria(...archivos.map((a) => a.name)))),
    reemplazar: vi.fn((_id: number, _img: number, archivo: File) => of(galeria('a.jpg', archivo.name, 'c.jpg'))),
  };
  const alerta = { toast: vi.fn(), error: vi.fn(), confirm: vi.fn() };

  const foto = (nombre: string, tipo = 'image/jpeg') => new File(['x'], nombre, { type: tipo });
  const fotos = (n: number) => Array.from({ length: n }, (_, i) => foto(`f${i + 1}.jpg`));
  const nombresSubidos = (llamada: number) => (imagenes.subir.mock.calls[llamada][1] as File[]).map((a) => a.name);

  beforeEach(async () => {
    vi.clearAllMocks();
    await TestBed.configureTestingModule({
      imports: [ProductosComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ProductoAdminService, useValue: productos },
        { provide: ProductoImagenService, useValue: imagenes },
        { provide: AlertService, useValue: alerta },
        { provide: AuthService, useValue: { puedeEditarCatalogo: () => true } },
      ],
    })
      .overrideComponent(ProductosComponent, { set: { template: '' } })
      .compileComponents();
    puntoVenta = TestBed.inject(PuntoVentaService);
    vi.spyOn(puntoVenta, 'invalidarCatalogo');
    const fixture = TestBed.createComponent(ProductosComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    component.abrirEdicion(existente);
    vi.clearAllMocks();
  });

  it('reemplazar llama al servicio con la foto preparada, refresca la galería y la lista, e invalida el POS', async () => {
    await component.reemplazarImagen(component.imagenes[1], foto('nueva.jpg'));

    expect(imagenes.reemplazar).toHaveBeenCalledTimes(1);
    expect(imagenes.reemplazar.mock.calls[0].slice(0, 2)).toEqual([8, 2]);
    expect((imagenes.reemplazar.mock.calls[0][2] as File).name).toBe('nueva.jpg');
    expect(component.imagenes.map((i) => i.url)).toEqual(['a.jpg', 'nueva.jpg', 'c.jpg']);
    expect(component.imagenes[0].is_primary).toBe(true);
    expect(puntoVenta.invalidarCatalogo).toHaveBeenCalled();
    expect(component.productos.find((p) => p.id_producto === 8)).toEqual(
      expect.objectContaining({ imagen_url: 'a.jpg', total_imagenes: 3 }),
    );
    expect(alerta.toast).toHaveBeenCalledWith(expect.objectContaining({ type: 'success', title: 'Foto reemplazada' }));
    expect(component.reemplazandoId).toBeNull();
  });

  it('reemplazar con un formato no admitido avisa por nombre y no llama al servicio', async () => {
    await component.reemplazarImagen(component.imagenes[0], foto('iphone.heic', 'image/heic'));

    expect(imagenes.reemplazar).not.toHaveBeenCalled();
    expect(alerta.toast).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'warning', title: 'iphone.heic: formato HEIC no admitido, use JPG o PNG' }),
    );
    expect(component.reemplazandoId).toBeNull();
  });

  it('si el reemplazo falla avisa, recarga la galería y deja libre el botón', async () => {
    imagenes.reemplazar.mockReturnValueOnce(throwError(() => new Error('red caída')));

    await component.reemplazarImagen(component.imagenes[1], foto('nueva.jpg'));

    expect(alerta.error).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo reemplazar la foto' }));
    expect(imagenes.listar).toHaveBeenCalledWith(8);
    expect(component.reemplazandoId).toBeNull();
  });

  it('subir varias valida cada foto, las parte en lotes de 10 y muestra «Subiendo 1–10 de 23…»', async () => {
    const textos: string[] = [];
    imagenes.subir.mockImplementation((_id: number, archivos: File[]) => {
      textos.push(component.textoSubida);
      return of(galeria(...archivos.map((a) => a.name)));
    });

    await component.subirArchivos([...fotos(23), foto('raro.bmp', 'image/bmp')]);

    expect(imagenes.subir).toHaveBeenCalledTimes(3);
    expect([0, 1, 2].map((i) => nombresSubidos(i).length)).toEqual([10, 10, 3]);
    expect(textos).toEqual(['Subiendo 1–10 de 23…', 'Subiendo 11–20 de 23…', 'Subiendo 21–23 de 23…']);
    expect(alerta.toast).toHaveBeenCalledWith(expect.objectContaining({ type: 'warning' }));
    expect(alerta.toast).toHaveBeenCalledWith(expect.objectContaining({ type: 'success', title: '23 imágenes subidas' }));
    expect(component.subiendo).toBe(false);
    expect(component.progresoSubida).toBeNull();
    expect(puntoVenta.invalidarCatalogo).toHaveBeenCalled();
  });

  it('con una foto el avance dice «Subiendo 1 de 1…»', async () => {
    let texto = '';
    imagenes.subir.mockImplementation((_id: number, archivos: File[]) => {
      texto = component.textoSubida;
      return of(galeria(...archivos.map((a) => a.name)));
    });

    await component.subirArchivos([foto('sola.jpg')]);

    expect(texto).toBe('Subiendo 1 de 1…');
  });

  it('si un lote falla, recarga la galería para mostrar lo que sí quedó guardado y no sigue con los demás', async () => {
    imagenes.subir
      .mockImplementationOnce((_id: number, archivos: File[]) => of(galeria(...archivos.map((a) => a.name))))
      .mockImplementationOnce(() => throwError(() => new Error('Cloudinary caído')));

    await component.subirArchivos(fotos(25));

    expect(imagenes.subir).toHaveBeenCalledTimes(2);
    expect(alerta.error).toHaveBeenCalledWith(expect.objectContaining({ title: 'Se subieron 10 de 25; el resto no' }));
    expect(imagenes.listar).toHaveBeenCalledWith(8);
    expect(component.imagenes.map((i) => i.url)).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
    expect(component.subiendo).toBe(false);
    expect(component.progresoSubida).toBeNull();
  });

  it('si todas las fotos elegidas son inválidas no sube nada', async () => {
    await component.subirArchivos([foto('a.heic', 'image/heic')]);

    expect(imagenes.subir).not.toHaveBeenCalled();
    expect(component.subiendo).toBe(false);
    expect(component.preparandoFotos).toBe(false);
  });
});

describe('ProductosComponent · código interno y etiquetas', () => {
  let component: ProductosComponent;
  const productos = {
    listar: vi.fn(() => of([])),
    categorias: vi.fn(() => of([])),
    marcas: vi.fn(() => of([])),
    catalogoSunat25: vi.fn(() => of([])),
    generarCodigoInterno: vi.fn(),
  };
  const alerta = { toast: vi.fn(), error: vi.fn(), confirm: vi.fn() };

  beforeEach(async () => {
    vi.clearAllMocks();
    productos.generarCodigoInterno.mockReturnValue(of({ codigo: '2000000000015' }));
    await TestBed.configureTestingModule({
      imports: [ProductosComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ProductoAdminService, useValue: productos },
        { provide: ProductoImagenService, useValue: { listar: vi.fn(() => of([])) } },
        { provide: AlertService, useValue: alerta },
        { provide: AuthService, useValue: { puedeEditarCatalogo: () => true } },
      ],
    })
      .overrideComponent(ProductosComponent, { set: { template: '' } })
      .compileComponents();
    const fixture = TestBed.createComponent(ProductosComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('generar código escribe el código del servidor en el campo de barras', () => {
    component.abrirNuevo();
    component.generarCodigoInterno();

    expect(productos.generarCodigoInterno).toHaveBeenCalledTimes(1);
    expect(component.formulario.codigo_barras).toBe('2000000000015');
    expect(component.generandoCodigo).toBe(false);
  });

  it('si el campo ya tiene valor no pide nada ni lo pisa', () => {
    component.abrirNuevo();
    component.formulario.codigo_barras = '7501234567893';
    component.generarCodigoInterno();

    expect(productos.generarCodigoInterno).not.toHaveBeenCalled();
    expect(component.formulario.codigo_barras).toBe('7501234567893');
  });

  it('mientras pide no lanza una segunda petición; si el usuario escribió, no lo pisa', () => {
    const respuesta = new Subject<{ codigo: string }>();
    productos.generarCodigoInterno.mockReturnValue(respuesta);
    component.abrirNuevo();

    component.generarCodigoInterno();
    component.generarCodigoInterno();
    expect(productos.generarCodigoInterno).toHaveBeenCalledTimes(1);
    expect(component.generandoCodigo).toBe(true);

    component.formulario.codigo_barras = 'ESCANEADO-1';
    respuesta.next({ codigo: '2000000000015' });
    respuesta.complete();

    expect(component.formulario.codigo_barras).toBe('ESCANEADO-1');
    expect(component.generandoCodigo).toBe(false);
  });

  it('si el servidor falla avisa con el mensaje y deja el campo vacío', () => {
    productos.generarCodigoInterno.mockReturnValue(
      throwError(() => ({ status: 500, error: { message: 'Falta correr sql/codigo_interno_secuencia.sql' } })),
    );
    component.abrirNuevo();
    component.generarCodigoInterno();

    expect(alerta.error).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo generar el código' }));
    expect(component.formulario.codigo_barras).toBe('');
    expect(component.generandoCodigo).toBe(false);
  });

  it('abrir y cerrar etiquetas guarda y limpia el producto', () => {
    const producto: any = { id_producto: 1, nombre: 'Martillo', precio_venta: 10, codigo_barras: '2000000000015' };
    component.abrirEtiquetas(producto);
    expect(component.etiquetasProducto).toBe(producto);
    component.cerrarEtiquetas();
    expect(component.etiquetasProducto).toBeNull();
  });
});

/**
 * Listado: orden por columna, paginación en el navegador, CSV de la lista filtrada y filtros
 * que viajan en la URL (R17d).
 */
describe('ProductosComponent · listado (orden, páginas, CSV y URL)', () => {
  const lista: any[] = Array.from({ length: 60 }, (_, i) => ({
    id_producto: i + 1, nombre: `Producto ${String(i + 1).padStart(2, '0')}`, sku: `SKU-${i + 1}`, codigo_barras: '',
    categoria: i % 2 ? 'Pinturas' : 'Herramientas', id_categoria: i % 2 ? 2 : 1, marca: '', unidad_medida: 'NIU',
    precio_compra: 1, precio_venta: 100 - i, descuento: 0, estado: i % 3 !== 0, destacado: false,
    stock_total: i % 5 === 0 ? 0 : i, total_imagenes: 1, codigo_sunat: null,
  }));
  const productos = {
    listar: vi.fn(() => of(lista)),
    categorias: vi.fn(() => of([])),
    marcas: vi.fn(() => of([])),
  };
  const alerta = { toast: vi.fn(), error: vi.fn(), confirm: vi.fn() };
  let router: Router;

  async function montar(url = '/productos') {
    await TestBed.configureTestingModule({
      imports: [ProductosComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'productos', component: ProductosComponent }]),
        { provide: ProductoAdminService, useValue: productos },
        { provide: ProductoImagenService, useValue: { listar: vi.fn(() => of([])) } },
        { provide: AlertService, useValue: alerta },
        { provide: AuthService, useValue: { puedeEditarCatalogo: () => true } },
      ],
    })
      .overrideComponent(ProductosComponent, { set: { template: '' } })
      .compileComponents();
    router = TestBed.inject(Router);
    await router.navigateByUrl(url);
    const fixture = TestBed.createComponent(ProductosComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();
  });
  afterEach(() => vi.useRealTimers());

  it('la búsqueda perdona tildes y el orden de las palabras', async () => {
    const c = await montar();
    (c as any).productos = [
      { ...lista[0], id_producto: 901, nombre: 'Caña para pescar', sku: 'CAN-1', estado: true, categoria: 'Pesca' },
      { ...lista[1], id_producto: 902, nombre: 'TUBO PVC', sku: 'TUB-1', estado: true, categoria: 'Gasfitería' },
    ];
    c.filtro = 'pescar cana';
    expect(c.productosFiltrados.map((p) => p.id_producto)).toEqual([901]);
    c.filtro = 'pvc tubo';
    expect(c.productosFiltrados.map((p) => p.id_producto)).toEqual([902]);
    c.filtro = 'gasfiteria';
    expect(c.productosFiltrados.map((p) => p.id_producto)).toEqual([902]);
  });

  it('ordena por columna: ascendente, descendente y sin orden, y recuerda el orden en la pestaña', async () => {
    const c = await montar();
    c.ordenar('precio');
    expect(c.ariaSort('precio')).toBe('ascending');
    expect(c.productosFiltrados[0].precio_venta).toBe(41);
    expect(JSON.parse(sessionStorage.getItem('hs.orden.productos')!)).toEqual({ clave: 'precio', dir: 'asc' });

    c.ordenar('precio');
    expect(c.ariaSort('precio')).toBe('descending');
    expect(c.productosFiltrados[0].precio_venta).toBe(100);

    c.ordenar('precio');
    expect(c.ariaSort('precio')).toBe('none');
    expect(c.productosFiltrados[0].id_producto).toBe(1);
    expect(sessionStorage.getItem('hs.orden.productos')).toBeNull();
  });

  it('pagina en el navegador: 25 por página, cambia de página y recuerda «Mostrar»', async () => {
    const c = await montar();
    expect(c.paginaProductos.filas.length).toBe(25);
    expect(c.paginaProductos).toMatchObject({ desde: 1, hasta: 25, total: 60, totalPaginas: 3 });

    c.irAPagina(3);
    expect(c.paginaProductos).toMatchObject({ desde: 51, hasta: 60 });
    expect(c.paginaProductos.filas[0].id_producto).toBe(51);

    c.cambiarFilasPorPagina(50);
    expect(c.pagina).toBe(1);
    expect(c.paginaProductos.filas.length).toBe(50);
    expect(localStorage.getItem('hs.panel.filas-por-pagina')).toBe('50');

    // Un filtro nuevo vuelve a la primera página y el orden se aplica antes de paginar.
    c.irAPagina(2);
    c.filtroEstado = 'sin_stock';
    expect(c.pagina).toBe(1);
    c.ordenar('nombre');
    c.ordenar('nombre');
    expect(c.paginaProductos.filas[0].nombre).toBe('Producto 56');
  });

  it('exporta la lista filtrada completa (no solo la página) y avisa cuántas filas', async () => {
    const c = await montar();
    let blob: Blob | null = null;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => { blob = b as Blob; return 'blob:x'; });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    c.filtroCategoria = 2;
    c.exportarCsv();

    const texto = await blob!.text();
    expect(texto.split('\r\n').filter(Boolean).length).toBe(31); // cabecera + 30 productos, aunque la página muestre 25
    expect(texto).toContain('"Producto","SKU"');
    expect(alerta.toast).toHaveBeenCalledWith(expect.objectContaining({ type: 'success', title: 'CSV descargado: 30 filas' }));
    vi.restoreAllMocks();
  });

  it('lee los filtros de la URL antes de la primera carga y los vuelve a escribir al cambiarlos', async () => {
    const c = await montar('/productos?q=producto&categoria=1&estado=activos&pagina=2');
    expect(c.filtro).toBe('producto');
    expect(c.filtroCategoria).toBe(1);
    expect(c.filtroEstado).toBe('activos');
    expect(c.pagina).toBe(2);
    expect(c.productosFiltrados.every((p) => p.estado && p.id_categoria === 1)).toBe(true);

    c.filtroEstado = '';
    await vi.waitFor(() => expect(router.url).not.toContain('estado='));
    expect(router.url).toContain('q=producto');
    expect(router.url).not.toContain('pagina=');

    // Ir a la ruta limpia (menú o paleta) vacía los filtros.
    await router.navigateByUrl('/productos');
    expect(c.filtro).toBe('');
    expect(c.filtroCategoria).toBe('');
    expect(c.hayFiltros).toBe(false);
  });

  it('limpiar filtros también limpia la URL', async () => {
    const c = await montar('/productos?q=producto&estado=inactivos');
    c.limpiarFiltros();
    await vi.waitFor(() => expect(router.url).toBe('/productos'));
    expect(c.hayFiltros).toBe(false);
  });
});

/**
 * Mejora automática de fotos: la subida devuelve solo las filas nuevas (se suman a la galería), los
 * avisos salen de `…/images/mejoras` y, sin esa ruta, todo se comporta como antes.
 */
describe('ProductosComponent · mejora de fotos', () => {
  let component: ProductosComponent;
  const existente: any = {
    id_producto: 8, nombre: 'Cemento', sku: 'CEM', codigo_barras: '', categoria: 'Obra', marca: '',
    id_categoria: 7, estado: true, stock_total: 5, total_imagenes: 2, imagen_url: 'a.jpg', thumb_url: 'a.jpg',
  };
  const img = (id: number, url: string, is_primary = false) => ({ id_imagen: id, url, thumb_url: url, is_primary, orden: id });
  const resumen = (id: number, extra: Record<string, unknown> = {}) => ({
    id_imagen: id, estado: 'sin_cambios', publicada: 'original', url_original: `o${id}`, url_mejorada: null,
    ancho_original: 1200, alto_original: 900, acciones: [], avisos: [], version: 1, ...extra,
  });
  const mejorada = (id: number, extra: Record<string, unknown> = {}) =>
    resumen(id, { estado: 'mejorada', publicada: 'mejorada', url_mejorada: `m${id}`, ...extra });
  const productos = {
    listar: vi.fn(() => of([existente])),
    categorias: vi.fn(() => of([])),
    marcas: vi.fn(() => of([])),
    catalogoSunat25: vi.fn(() => of([])),
  };
  let disponible: boolean;
  let filas: any[];
  const imagenes = {
    listar: vi.fn(() => of([img(1, 'a.jpg', true), img(2, 'b.jpg')])),
    subir: vi.fn(() => of([img(3, 'c.jpg')])),
    mejoras: vi.fn(() => of({ disponible, activa: true, version: 1, mejoras: disponible ? filas : [] })),
    usarOriginal: vi.fn(() => of({
      imagenes: [img(1, 'a.jpg', true), img(2, 'b.jpg'), img(3, 'o3')],
      mejoras: [resumen(1), resumen(2), mejorada(3, { estado: 'original_elegido', publicada: 'original' })],
    })),
    usarMejorada: vi.fn(() => throwError(() => new Error('red caída'))),
  };
  const alerta = { toast: vi.fn(), error: vi.fn(), confirm: vi.fn() };
  const foto = () => new File(['x'], 'c.jpg', { type: 'image/jpeg' });

  async function montar(): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [ProductosComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ProductoAdminService, useValue: productos },
        { provide: ProductoImagenService, useValue: imagenes },
        { provide: AlertService, useValue: alerta },
        { provide: AuthService, useValue: { puedeEditarCatalogo: () => true } },
      ],
    })
      .overrideComponent(ProductosComponent, { set: { template: '' } })
      .compileComponents();
    const fixture = TestBed.createComponent(ProductosComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    component.abrirEdicion(existente);
  }

  beforeEach(() => {
    vi.clearAllMocks();
    disponible = true;
    filas = [resumen(1), resumen(2), mejorada(3, { avisos: ['MUY_CHICA'], ancho_original: 240, alto_original: 180 })];
  });

  it('subir suma las fotos nuevas a las que ya estaban y la fila de la lista cuenta todas', async () => {
    await montar();
    await component.subirArchivos([foto()]);

    expect(component.imagenes.map((i) => i.url)).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
    expect(component.productos.find((p) => p.id_producto === 8)).toEqual(
      expect.objectContaining({ total_imagenes: 3, imagen_url: 'a.jpg' }),
    );
  });

  it('con mejoras: el aviso cuenta las mejoradas, hay insignias y banda arriba', async () => {
    await montar();
    await component.subirArchivos([foto()]);

    expect(alerta.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: '1 imagen subida · 1 mejorada automáticamente' }),
    );
    expect(component.marcasFotos.get(3)).toEqual(expect.objectContaining({ version: 'Mejorada' }));
    expect(component.bandaFotos?.idImagen).toBe(3);
    expect(component.bandaFotos?.lineas[0]).toContain('240 × 180');
  });

  it('sin la tabla (disponible: false) no hay insignias, banda ni panel, y el aviso es el de siempre', async () => {
    disponible = false;
    await montar();
    await component.subirArchivos([foto()]);

    expect(component.marcasFotos.size).toBe(0);
    expect(component.bandaFotos).toBeNull();
    component.abrirAntesDespues(3);
    expect(component.fotoComparada).toBeNull();
    expect(alerta.toast).toHaveBeenCalledWith(expect.objectContaining({ title: '1 imagen subida' }));
  });

  it('si la ruta de mejoras falla (servidor antiguo) la subida funciona igual y sin errores', async () => {
    imagenes.mejoras.mockImplementation(() => throwError(() => new Error('404')));
    await montar();
    await component.subirArchivos([foto()]);

    expect(component.imagenes.length).toBe(3);
    expect(component.marcasFotos.size).toBe(0);
    expect(alerta.error).not.toHaveBeenCalled();
    expect(alerta.toast).toHaveBeenCalledWith(expect.objectContaining({ title: '1 imagen subida' }));
    imagenes.mejoras.mockImplementation(() =>
      of({ disponible, activa: true, version: 1, mejoras: disponible ? filas : [] }));
  });

  it('«Usar la original» cambia la galería, las insignias y la fila sin recargar la lista', async () => {
    await montar();
    await component.subirArchivos([foto()]);
    productos.listar.mockClear();

    component.abrirAntesDespues(3);
    expect(component.numeroFotoComparada).toBe(3);
    component.cambiarVersion('original');

    expect(imagenes.usarOriginal).toHaveBeenCalledWith(8, 3);
    expect(component.imagenes[2].url).toBe('o3');
    expect(component.marcasFotos.get(3)?.version).toBe('Original');
    expect(component.fotoComparada?.publicada).toBe('original');
    expect(component.cambiandoVersion).toBe(false);
    expect(productos.listar).not.toHaveBeenCalled();
    expect(alerta.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Ahora se ve la original' }));
  });

  it('si el cambio falla avisa, libera los botones y vuelve a leer la galería; cerrar la ficha cierra el panel', async () => {
    await montar();
    imagenes.listar.mockClear();
    component.abrirAntesDespues(1);
    component.cambiarVersion('mejorada');

    expect(alerta.error).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo cambiar la foto' }));
    expect(component.cambiandoVersion).toBe(false);
    expect(imagenes.listar).toHaveBeenCalledWith(8);

    component.cerrarPanel();
    expect(component.comparando).toBeNull();
    expect(component.marcasFotos.size).toBe(0);
  });
});
