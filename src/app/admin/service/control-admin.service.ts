import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { dominio } from '../../constants/urlConstants';
import { sinAvisoGlobal } from '../../interceptors/contexto-http';
import { opcionesHttp } from './api-base.service';

/**
 * «Vender con control» (tanda C1a): bitácora, interruptores, estado del sistema, ventas por vendedor y
 * usuarios por local. Todo es del administrador.
 *
 * Van **sin aviso global**: un 404 (servidor sin actualizar) o un esquema sin aplicar se explica dentro de la
 * propia pantalla. La sesión vencida la sigue gestionando el interceptor.
 */
@Injectable({ providedIn: 'root' })
export class ControlAdminService {
  constructor(private readonly http: HttpClient) {}

  bitacora(parametros: Record<string, string>): Observable<unknown> {
    return this.get('bitacora', parametros);
  }

  accionesBitacora(): Observable<unknown> {
    return this.get('bitacora/acciones');
  }

  control(seccion: SeccionControl): Observable<unknown> {
    return this.get(`configuracion/control-${seccion}`);
  }

  /** El servidor cambia solo las claves que llegan. */
  guardarControl(seccion: SeccionControl, cambios: object): Observable<unknown> {
    return this.http.put<unknown>(`${dominio}configuracion/control-${seccion}`, cambios, this.opciones());
  }

  estadoSistema(): Observable<unknown> {
    return this.get('sistema/estado');
  }

  ventasPorVendedor(parametros: Record<string, string>): Observable<unknown> {
    return this.get('reportes/ventas-por-vendedor', parametros);
  }

  sucursales(): Observable<unknown> {
    return this.get('almacen/sucursales');
  }

  localesDeUsuarios(): Observable<unknown> {
    return this.get('admin/usuarios/locales');
  }

  /** `[]` quita la restricción. */
  guardarLocales(idUsuario: number, idSucursales: number[]): Observable<unknown> {
    return this.http.put<unknown>(`${dominio}admin/usuarios/${idUsuario}/locales`, { id_sucursales: idSucursales }, this.opciones());
  }

  private get(ruta: string, parametros?: Record<string, string>): Observable<unknown> {
    return this.http.get<unknown>(`${dominio}${ruta}`, { ...this.opciones(), ...(parametros ? { params: parametros } : {}) });
  }

  private opciones() {
    return { ...opcionesHttp(), context: sinAvisoGlobal() };
  }
}

export type SeccionControl = 'rebaja' | 'caja' | 'stock';
