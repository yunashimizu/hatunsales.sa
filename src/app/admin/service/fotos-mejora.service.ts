import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { urlConstants } from '../../constants/urlConstants';
import { peticionSilenciosa } from '../../interceptors/contexto-http';
import { EstadoCalidadFotos, RevisionFotos } from '../models/admin.models';
import { opcionesHttp } from './api-base.service';

/**
 * Fotos ya subidas (panel «Calidad de fotos»). Las lecturas son silenciosas: se consultan cada pocos
 * segundos mientras hay una pasada y el panel dice él mismo si algo falla.
 */
@Injectable({ providedIn: 'root' })
export class FotosMejoraService {
  private readonly http = inject(HttpClient);

  estado(): Observable<EstadoCalidadFotos> {
    return this.http.get<EstadoCalidadFotos>(urlConstants.fotosMejora.estado, this.silenciosa());
  }

  verRevision(): Observable<RevisionFotos> {
    return this.http.get<RevisionFotos>(urlConstants.fotosMejora.diagnostico, this.silenciosa());
  }

  /** «Revisar sin cambiar nada»: el servidor arranca y responde enseguida. */
  revisar(limite: number): Observable<RevisionFotos> {
    return this.http.post<RevisionFotos>(urlConstants.fotosMejora.diagnostico, { limite }, this.silenciosa());
  }

  detener(): Observable<{ detenido: boolean }> {
    return this.http.post<{ detenido: boolean }>(urlConstants.fotosMejora.detener, {}, this.silenciosa());
  }

  /** Mejora una tanda de las que faltan. */
  mejorar(limite: number): Observable<unknown> {
    return this.http.post(urlConstants.fotosMejora.reprocesar, { limite }, this.silenciosa());
  }

  /** Todas las mejoradas vuelven a la original. */
  deshacer(): Observable<{ revertidas: number }> {
    return this.http.post<{ revertidas: number }>(urlConstants.fotosMejora.deshacer, {}, this.silenciosa());
  }

  /** «Mejorar automáticamente lo que se suba». */
  configurar(activa: boolean): Observable<{ activa: boolean }> {
    return this.http.put<{ activa: boolean }>(urlConstants.fotosMejora.config, { activa }, this.silenciosa());
  }

  private silenciosa() {
    return { ...opcionesHttp(), context: peticionSilenciosa() };
  }
}
