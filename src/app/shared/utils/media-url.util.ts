import { dominio } from '../../constants/urlConstants';

/**
 * Convierte rutas de imagen de la API en URLs que el navegador puede cargar.
 *
 * - Cloudinary / http(s) → se dejan igual
 * - `/archivos/12` → `https://api.../archivos/12`
 * - `uploads/...` (legado) → `https://api.../uploads/...`
 */
export function urlMedia(
  ruta: string | null | undefined,
  placeholder = '',
): string {
  if (!ruta?.trim()) return placeholder;

  const valor = ruta.trim();
  if (/^https?:\/\//i.test(valor) || valor.startsWith('data:') || valor.startsWith('blob:') || valor.startsWith('assets/')) {
    return valor;
  }

  // Evita duplicar el dominio si alguna vez llega absoluto sin protocolo raro.
  if (valor.startsWith(dominio)) return valor;

  return `${dominio}${valor.replace(/^\/+/, '')}`;
}

/**
 * Anchos que el servidor sabe entregar (los mismos que `ANCHOS_IMAGEN` del back). Con otros
 * valores el back sube al más cercano, pero conviene pedir justo estos para aprovechar la caché.
 */
export const ANCHOS_IMAGEN = [160, 320, 480, 640, 800, 1200, 1600] as const;

/** Imagen guardada en la base de datos: la sirve `GET /archivos/:id`, que admite `?w=`. */
const RUTA_ARCHIVO = /\/archivos\/\d+$/;
/** URL de Cloudinary con las transformaciones que genera el back (`f_auto,q_auto,…`). */
const URL_CLOUDINARY = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)([^/]+)(\/.+)$/;

/**
 * Igual que `urlMedia`, pero pidiendo la imagen reducida a `ancho` píxeles.
 *
 * Sirve para tarjetas, listas y miniaturas: bajar la foto de 1600 px para pintarla en 120 px
 * es el peso más grande de las pantallas con muchas fotos. Funciona con los dos almacenes:
 * - `/archivos/N` → `?w=ancho` (el back la reduce y la guarda en caché)
 * - Cloudinary → se cambia la transformación por `w_ancho,c_limit`; esto también corrige las
 *   miniaturas viejas, que se pidieron con `c_fill` y salían recortadas.
 * Cualquier otra ruta (legado `uploads/`, `assets/`, `blob:`) se devuelve sin tocar.
 */
export function urlImagenAncho(
  ruta: string | null | undefined,
  ancho: number,
  placeholder = '',
): string {
  const url = urlMedia(ruta, placeholder);
  if (!url || url === placeholder) return url;

  const corte = url.indexOf('?');
  const sinConsulta = corte >= 0 ? url.slice(0, corte) : url;
  if (corte < 0 && RUTA_ARCHIVO.test(sinConsulta)) return `${sinConsulta}?w=${ancho}`;

  const cloudinary = URL_CLOUDINARY.exec(url);
  if (cloudinary && /(^|,)f_auto(,|$)/.test(cloudinary[2])) {
    return `${cloudinary[1]}f_auto,q_auto,w_${ancho},c_limit${cloudinary[3]}`;
  }

  return url;
}

/**
 * Valor para `srcset` con una versión por ancho (`url 480w, url 800w…`), de modo que el
 * navegador elija la que necesita según su pantalla. Devuelve '' si la imagen no se puede
 * reducir: en ese caso basta con el `src`.
 */
export function srcsetImagen(ruta: string | null | undefined, anchos: readonly number[]): string {
  const original = urlMedia(ruta);
  const versiones = anchos.map((ancho) => ({ ancho, url: urlImagenAncho(ruta, ancho) }));
  if (!versiones.length || versiones.every((v) => v.url === original)) return '';
  return versiones.map((v) => `${v.url} ${v.ancho}w`).join(', ');
}

