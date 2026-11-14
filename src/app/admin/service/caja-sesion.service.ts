import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { urlConstants } from '../../constants/urlConstants';
import { peticionSilenciosa } from '../../interceptors/contexto-http';
import { cacheCorto, opcionesHttp } from './api-base.service';
import { EventosPanelService } from './eventos-panel.service';
import {
  FiltroTurnosCaja,
  ListadoTurnosCaja,
  ResumenSucursalesCaja,
} from '../models/caja-arqueo.models';

export interface AperturaCaja {
  id_apertura: number;
  id_caja: number;
  caja_nombre: string;
  id_sucursal: number | null;
  sucursal_nombre: string | null;
  id_usuario: number | null;
  fecha: string | null;
  monto_inicial: number | null;
  /** Solo en la respuesta de abrir: efectivo que dejó el último cierre de la caja y diferencia con lo declarado. */
  sugerido_inicial?: number | null;
  diferencia_sugerido?: number | null;
}

export interface ResumenTurnoCaja {
  ventas: number;
  total: number;
  por_metodo: { metodo: string; total: number; cantidad: number }[];
}

export interface SesionCaja {
  modo: 'blando' | 'estricto';
  abierta: boolean;
  apertura: AperturaCaja | null;
  resumen?: ResumenTurnoCaja | null;
}

export interface CajaDisponible {
  id_caja: number;
  nombre: string;
  id_sucursal: number | null;
  sucursal_nombre: string | null;
  ocupada: boolean;
  /** false = caja desactivada (back Fase 7; ausente en servidores anteriores, donde toda caja es activa). */
  activa?: boolean;
  /** Efectivo contado en el último cierre de esta caja; null si no hay cierre previo. */
  sugerido_inicial?: number | null;
  /** Quién tiene el turno abierto en esta caja (back R20; ausente en servidores anteriores). */
  ocupada_por?: string | null;
  /** Fecha y hora ISO de esa apertura. */
  abierta_en?: string | null;
  /** El turno abierto en esta caja es del usuario que consulta. */
  es_mia?: boolean;
}

/** Un local (sucursal) tal como lo lista GET /caja/disponibles. */
export interface LocalCaja {
  id_sucursal: number;
  nombre: string;
  direccion: string | null;
}

/** Respuesta de GET /caja/disponibles. `sucursales` solo llega desde el back de la Fase 7. */
export interface RespuestaDisponibles {
  items: CajaDisponible[];
  sucursales?: LocalCaja[];
}

/** Cuerpo de POST /caja/cajas (solo admin). Sin nombre el servidor pone «Caja N». */
export interface CrearCajaBody {
  id_sucursal: number;
  nombre?: string;
}

/** Cuerpo de PATCH /caja/cajas/:id (solo admin). */
export interface ActualizarCajaBody {
  nombre?: string;
  activa?: boolean;
}

/** Cuerpo de POST /caja/abrir. `sin_efectivo: true` guarda 0.00 e ignora `monto_inicial`. */
export interface AbrirCajaBody {
  id_caja: number;
  monto_inicial?: number | null;
  sin_efectivo?: boolean;
}

function parametros(valores: object): Record<string, string | number> {
  const salida: Record<string, string | number> = {};
  for (const [clave, valor] of Object.entries(valores)) {
    if (valor !== null && valor !== undefined && valor !== '') salida[clave] = valor as string | number;
  }
  return salida;
}

@Injectable({ providedIn: 'root' })
export class CajaSesionService {
  /** El Inicio, la campana y el POS piden la sesión a la vez: una sola petición cada 5 s. No es readonly: abrir/cerrar la recrean. */
  private sesionCompartida = cacheCorto<SesionCaja>(5000);
  private readonly eventos = inject(EventosPanelService);

  constructor(private readonly http: HttpClient) {}

  sesion(opciones: { silenciosa?: boolean } = {}): Observable<SesionCaja> {
    return this.sesionCompartida(() =>
      this.http.get<SesionCaja>(urlConstants.caja.sesion, {
        ...opcionesHttp(),
        ...(opciones.silenciosa ? { context: peticionSilenciosa() } : {}),
      }),
    );
  }

  /** Olvida la sesión guardada: la siguiente lectura consulta de nuevo (tras abrir o cerrar caja). */
  invalidarSesion(): void {
    this.sesionCompartida = cacheCorto<SesionCaja>(5000);
  }

  disponibles(): Observable<RespuestaDisponibles> {
    return this.http.get<RespuestaDisponibles>(urlConstants.caja.disponibles, opcionesHttp());
  }

  /** Crea una caja en un local (solo admin). Devuelve la caja con la forma de `disponibles`. */
  crearCaja(body: CrearCajaBody): Observable<CajaDisponible> {
    return this.http.post<CajaDisponible>(urlConstants.caja.cajas, body, opcionesHttp());
  }

  /** Renombra o activa/desactiva una caja (solo admin). */
  actualizarCaja(id: number, body: ActualizarCajaBody): Observable<CajaDisponible> {
    return this.http.patch<CajaDisponible>(`${urlConstants.caja.cajas}/${id}`, body, opcionesHttp());
  }

  abrir(body: AbrirCajaBody): Observable<AperturaCaja> {
    return this.http
      .post<AperturaCaja>(urlConstants.caja.abrir, body, opcionesHttp())
      .pipe(
        tap(() => {
          this.invalidarSesion();
          this.eventos.emitir({ tipo: 'caja-cambio' });
        }),
      );
  }

  /** Turnos paginados. Solo se mandan los filtros con valor. */
  aperturas(filtro: FiltroTurnosCaja = {}): Observable<ListadoTurnosCaja> {
    return this.http.get<ListadoTurnosCaja>(urlConstants.caja.aperturas, {
      ...opcionesHttp(),
      params: parametros(filtro),
    });
  }

  resumenSucursales(rango: { desde?: string | null; hasta?: string | null } = {}): Observable<ResumenSucursalesCaja> {
    return this.http.get<ResumenSucursalesCaja>(urlConstants.caja.resumenSucursales, {
      ...opcionesHttp(),
      params: parametros(rango),
    });
  }

  /** PDF del resumen por sucursal. `id_sucursal` solo viaja si hay una sucursal elegida. */
  resumenSucursalesPdf(
    filtro: { desde?: string | null; hasta?: string | null; id_sucursal?: number | null } = {},
  ): Observable<Blob> {
    return this.http.get(urlConstants.caja.resumenSucursalesPdf, {
      ...opcionesHttp(),
      params: parametros(filtro),
      responseType: 'blob',
    });
  }

  cerrar(body: {
    id_apertura?: number;
    monto_conteo?: number | null;
    observacion?: string | null;
    id_arqueo?: number;
  }): Observable<{
    id_apertura: number;
    id_cierre: number | null;
    cerrada: boolean;
    monto_conteo: number | null;
    resumen?: ResumenTurnoCaja;
  }> {
    return this.http
      .post<{
        id_apertura: number;
        id_cierre: number | null;
        cerrada: boolean;
        monto_conteo: number | null;
        resumen?: ResumenTurnoCaja;
      }>(urlConstants.caja.cerrar, body, opcionesHttp())
      .pipe(
        tap(() => {
          this.invalidarSesion();
          this.eventos.emitir({ tipo: 'caja-cambio' });
        }),
      );
  }
}
