import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, map, of, shareReplay } from 'rxjs';
import { urlConstants } from '../../constants/urlConstants';
import { OpcionCategoria, OpcionMarca, ProductoAdmin } from '../models/admin.models';
import { cacheCorto, opcionesHttp } from './api-base.service';
import {
  ClaseCatalogo25, RUTA_CATALOGO_25, leerCatalogo25,
} from '../template/facturacion-sunat/productos-sin-codigo/catalogo-sunat-25';
import { leerSkuSugerido } from '../mantenimiento/component/productos/productos-ficha.util';

/** Campos que acepta el backend al crear o editar. */
export interface ProductoFormulario {
  nombre: string;
  descripcion?: string;
  descripcion_corta?: string;
  codigo_barras?: string;
  sku?: string;
  /** 8 dígitos (catálogo 25 de SUNAT); cadena vacía lo quita. */
  codigo_sunat?: string;
  precio_compra?: number;
  precio_venta?: number;
  descuento?: number;
  unidad_medida?: string;
  id_categoria?: number;
  id_marca?: number;
  estado?: boolean;
  destacado?: boolean;
  /** Solo al crear: cantidad inicial en inventario. */
  stock?: number;
  /**
   * Solo al editar: ajuste de stock que viaja en el mismo PUT (el servidor lo aplica en la misma
   * transacción y responde 409 `STOCK_DESACTUALIZADO` si el stock real ya no es `stock_anterior`).
   */
  ajuste_stock?: { id_almacen: number; stock_nuevo: number; stock_anterior: number };
}

/** Producto activo que todavía no tiene código de producto SUNAT. */
export interface ProductoSinCodigoSunat {
  id_producto: number;
  nombre: string;
  sku: string;
  codigo_barras: string;
  categoria: string | null;
  unidad_medida: string;
}

export interface AsignacionCodigoSunat {
  id_producto: number;
  codigo_sunat: string;
}

export interface ResultadoAsignacionCodigoSunat {
  actualizados: number;
  rechazados: { id_producto: number; motivo: string }[];
}

@Injectable({ providedIn: 'root' })
export class ProductoAdminService {

  /**
   * Categorías y marcas casi no cambian y las piden «Nuevo» y «Editar» en cada apertura:
   * se comparten 60 s. Marcas y Categorías llaman a `invalidarCatalogos()` tras guardar o borrar.
   */
  private categoriasCompartidas = cacheCorto<OpcionCategoria[]>(60_000);
  private marcasCompartidas = cacheCorto<OpcionMarca[]>(60_000);

  constructor(private http: HttpClient) {}

  listar(): Observable<ProductoAdmin[]> {
    return this.http.get<any>(urlConstants.producto.base, opcionesHttp())
      .pipe(map((respuesta) => (Array.isArray(respuesta) ? respuesta : respuesta?.data ?? [])));
  }

  obtener(id: number): Observable<ProductoAdmin> {
    return this.http.get<ProductoAdmin>(urlConstants.producto.byId(id), opcionesHttp());
  }

  crear(datos: ProductoFormulario): Observable<ProductoAdmin> {
    return this.http.post<ProductoAdmin>(urlConstants.producto.base, datos, opcionesHttp());
  }

  actualizar(id: number, datos: ProductoFormulario): Observable<ProductoAdmin> {
    return this.http.put<ProductoAdmin>(urlConstants.producto.byId(id), datos, opcionesHttp());
  }

  eliminar(id: number): Observable<any> {
    return this.http.delete(urlConstants.producto.byId(id), opcionesHttp());
  }

  /** Pide al servidor un código EAN-13 interno libre («2…») para un producto sin código de fábrica. */
  generarCodigoInterno(): Observable<{ codigo: string }> {
    return this.http.post<{ codigo: string }>(urlConstants.producto.codigoInterno, {}, opcionesHttp());
  }

  /** Productos activos sin código SUNAT (el servidor devuelve hasta `limite` y el total real). */
  sinCodigoSunat(limite = 500): Observable<{ total: number; datos: ProductoSinCodigoSunat[] }> {
    return this.http.get<{ total: number; datos: ProductoSinCodigoSunat[] }>(
      urlConstants.producto.sinCodigoSunat,
      { ...opcionesHttp(), params: { limite } },
    );
  }

  /** Asigna códigos SUNAT en bloque; devuelve cuántos se actualizaron y cuáles se rechazaron. */
  asignarCodigoSunat(asignaciones: AsignacionCodigoSunat[]): Observable<ResultadoAsignacionCodigoSunat> {
    return this.http.put<ResultadoAsignacionCodigoSunat>(
      urlConstants.producto.codigoSunat,
      { asignaciones },
      opcionesHttp(),
    );
  }

  categorias(): Observable<OpcionCategoria[]> {
    return this.categoriasCompartidas(() =>
      this.http.get<any>(urlConstants.categoria, opcionesHttp())
        .pipe(map((respuesta) => (Array.isArray(respuesta) ? respuesta : respuesta?.data ?? []))),
    );
  }

  /**
   * Marcas activas desde el CRUD `/marca` (misma tabla que Productos).
   * Si el endpoint aún no está desplegado, cae a `/tienda/marcas`. Si ambos fallan entrega `[]`,
   * pero ese resultado vacío no se guarda en la caché (un error no se cachea).
   */
  marcas(): Observable<OpcionMarca[]> {
    const mapear = (respuesta: any): OpcionMarca[] => {
      const lista = Array.isArray(respuesta) ? respuesta : respuesta?.data ?? [];
      return lista
        .filter((m: any) => m?.activo !== false)
        .map((m: any) => ({ id_marca: Number(m.id_marca), nombre: String(m.nombre ?? '') }));
    };

    return this.marcasCompartidas(() =>
      this.http.get<any>(urlConstants.marca, opcionesHttp()).pipe(
        map(mapear),
        catchError(() =>
          this.http.get<any>(urlConstants.tienda.marcas, opcionesHttp()).pipe(map(mapear)),
        ),
      ),
    ).pipe(catchError(() => of([] as OpcionMarca[])));
  }

  /**
   * SKU sugerido para la categoría (plan 2.8, `GET producto/siguiente-sku?categoria=`). Tolerante: si el
   * servidor aún no tiene la ruta (404) o falla, emite null y la ficha no muestra la sugerencia.
   */
  siguienteSku(idCategoria: number): Observable<string | null> {
    return this.http
      .get<unknown>(`${urlConstants.producto.base}/siguiente-sku`, { ...opcionesHttp(), params: { categoria: String(idCategoria) } })
      .pipe(map(leerSkuSugerido), catchError(() => of(null)));
  }

  /** Catálogo 25 de SUNAT (lista de apoyo en assets), cargado una sola vez y solo cuando se abre la ficha. Si falla, lista vacía (sin guardar el fallo). */
  catalogoSunat25(): Observable<ClaseCatalogo25[]> {
    if (!this.catalogo25$) {
      this.catalogo25$ = this.http.get<unknown>(RUTA_CATALOGO_25).pipe(
        map((crudo) => leerCatalogo25(crudo).clases),
        catchError(() => {
          this.catalogo25$ = null;
          return of([] as ClaseCatalogo25[]);
        }),
        shareReplay(1),
      );
    }
    return this.catalogo25$;
  }
  private catalogo25$: Observable<ClaseCatalogo25[]> | null = null;

  /** Descarta la caché de categorías y marcas (se llama tras crear, editar o borrar una de ellas). */
  invalidarCatalogos(): void {
    this.categoriasCompartidas = cacheCorto<OpcionCategoria[]>(60_000);
    this.marcasCompartidas = cacheCorto<OpcionMarca[]>(60_000);
  }
}
