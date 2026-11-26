import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { urlConstants } from '../../constants/urlConstants';
import { peticionSilenciosa } from '../../interceptors/contexto-http';
import { CambioVersionFoto, ImagenProducto, ResumenMejorasFotos } from '../models/admin.models';
import { cabecerasAutenticadas, opcionesHttp } from './api-base.service';

@Injectable({ providedIn: 'root' })
export class ProductoImagenService {

  constructor(private http: HttpClient) {}

  listar(idProducto: number): Observable<ImagenProducto[]> {
    return this.http.get<ImagenProducto[]>(urlConstants.producto.images(idProducto), opcionesHttp());
  }

  /** Sube varias imágenes en una sola petición. */
  subir(idProducto: number, archivos: File[]): Observable<ImagenProducto[]> {
    const cuerpo = new FormData();
    archivos.forEach((archivo) => cuerpo.append('files', archivo, archivo.name));

    // No se fija Content-Type a propósito: el navegador tiene que agregar el
    // boundary del multipart, y ponerlo a mano lo rompe.
    return this.http.post<ImagenProducto[]>(urlConstants.producto.imagesLote(idProducto), cuerpo, {
      headers: cabecerasAutenticadas(),
      withCredentials: true,
    });
  }

  /**
   * Cambia el archivo de una imagen que ya existe, sin mover su lugar en la galería ni su condición
   * de principal. Devuelve la galería completa.
   */
  reemplazar(idProducto: number, idImagen: number, archivo: File): Observable<ImagenProducto[]> {
    const cuerpo = new FormData();
    cuerpo.append('file', archivo, archivo.name);

    return this.http.put<ImagenProducto[]>(urlConstants.producto.imageArchivo(idProducto, idImagen), cuerpo, {
      headers: cabecerasAutenticadas(),
      withCredentials: true,
    });
  }

  /** Pone o quita el texto de una foto. Texto vacío = sin texto. Devuelve la galería completa. */
  actualizarTexto(idProducto: number, idImagen: number, descripcion: string): Observable<ImagenProducto[]> {
    return this.http.patch<ImagenProducto[]>(
      urlConstants.producto.imageDelete(idProducto, idImagen),
      { descripcion },
      opcionesHttp(),
    );
  }

  marcarPrincipal(idProducto: number, idImagen: number): Observable<ImagenProducto[]> {
    return this.http.patch<ImagenProducto[]>(
      urlConstants.producto.imagePrimary(idProducto, idImagen),
      {},
      opcionesHttp(),
    );
  }

  reordenar(idProducto: number, ids: number[]): Observable<ImagenProducto[]> {
    return this.http.put<ImagenProducto[]>(
      urlConstants.producto.imagesOrden(idProducto),
      { ids },
      opcionesHttp(),
    );
  }

  eliminar(idProducto: number, idImagen: number): Observable<ImagenProducto[]> {
    return this.http.delete<ImagenProducto[]>(
      urlConstants.producto.imageDelete(idProducto, idImagen),
      opcionesHttp(),
    );
  }

  /**
   * Cómo quedó cada foto (original, mejorada, avisos). Silenciosa: con un servidor que aún no la ofrece
   * no debe salir ningún aviso de error, la pantalla queda como siempre.
   */
  mejoras(idProducto: number): Observable<ResumenMejorasFotos> {
    return this.http.get<ResumenMejorasFotos>(urlConstants.producto.imagesMejoras(idProducto), {
      ...opcionesHttp(),
      context: peticionSilenciosa(),
    });
  }

  /** «Usar la original». Los dos archivos se conservan. */
  usarOriginal(idProducto: number, idImagen: number): Observable<CambioVersionFoto> {
    return this.http.post<CambioVersionFoto>(
      urlConstants.producto.imageMejoraOriginal(idProducto, idImagen),
      {},
      opcionesHttp(),
    );
  }

  /** «Usar la mejorada» (o «Mejorar ahora»: el servidor la calcula si aún no existe). */
  usarMejorada(idProducto: number, idImagen: number): Observable<CambioVersionFoto> {
    return this.http.post<CambioVersionFoto>(
      urlConstants.producto.imageMejoraAplicar(idProducto, idImagen),
      {},
      opcionesHttp(),
    );
  }
}
