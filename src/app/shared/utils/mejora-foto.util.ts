/**
 * Mejora automática de fotos de producto: lo que ve quien sube
 * (doc/PLAN_MEJORA_AUTOMATICA_DE_FOTOS.md §10).
 *
 * El servidor manda códigos; aquí se convierten en palabras sencillas y se decide qué insignia lleva
 * cada miniatura, qué dice la banda de avisos y qué ofrece el panel «Antes y después». Es puro: no usa
 * Angular, así los textos se prueban sin pantalla y no viven en las plantillas.
 */
import type { CodigoAccionFoto, CodigoAvisoFoto, MejoraFotoResumen } from '../../admin/models/admin.models';

/** Mismos límites que el servidor (lado mayor, en píxeles). */
export const LADO_MUY_CHICA = 480;
export const LADO_CHICA = 900;

/** Los que se dicen arriba, con peso: la foto se va a ver mal y conviene subir otra. */
export const AVISOS_FUERTES: readonly CodigoAvisoFoto[] = ['MUY_CHICA', 'BORROSA', 'MUY_OSCURA', 'RUIDO'];

/** De más a menos importante: en la miniatura solo cabe uno. */
const PRIORIDAD: readonly CodigoAvisoFoto[] = ['MUY_CHICA', 'BORROSA', 'MUY_OSCURA', 'RUIDO', 'CHICA', 'COMPRIMIDA'];

const ETIQUETA_AVISO: Record<CodigoAvisoFoto, string> = {
  MUY_CHICA: 'Muy chica',
  CHICA: 'Chica',
  BORROSA: 'Borrosa',
  MUY_OSCURA: 'Muy oscura',
  RUIDO: 'Con grano',
  COMPRIMIDA: 'Comprimida',
};

const FRASE_ACCION: Record<CodigoAccionFoto, string> = {
  RECORTE: 'Se recortó el borde vacío',
  AMPLIAR: 'Se agrandó con cuidado',
  ACLARAR: 'Se aclaró',
  CONTRASTE: 'Se le devolvió el contraste',
  BALANCE: 'Se quitó el tono amarillo',
  RUIDO: 'Se redujo el grano',
  ENFOQUE: 'Se enfocó',
  FONDO_BLANCO: 'Se blanqueó el fondo',
};

const medida = (ancho?: number | null, alto?: number | null): string =>
  ancho && alto ? `${ancho} × ${alto}` : '';

// ── Antes de subir ─────────────────────────────────────────────

export interface AvisoTamano {
  codigo: 'MUY_CHICA' | 'CHICA';
  etiqueta: string;
  medida: string;
  detalle: string;
}

/** Aviso por tamaño de una foto elegida (no bloquea la subida). null si es grande o no se pudo medir. */
export function avisoPorTamano(ancho?: number | null, alto?: number | null): AvisoTamano | null {
  if (!ancho || !alto) return null;
  const lado = Math.max(ancho, alto);
  if (lado >= LADO_CHICA) return null;
  const codigo = lado < LADO_MUY_CHICA ? 'MUY_CHICA' : 'CHICA';
  return {
    codigo,
    etiqueta: ETIQUETA_AVISO[codigo],
    medida: medida(ancho, alto),
    detalle: textoDeAviso(codigo, ancho, alto),
  };
}

// ── Textos ─────────────────────────────────────────────────────

/** Qué le pasa a UNA foto, dicho completo. */
export function textoDeAviso(codigo: CodigoAvisoFoto, ancho?: number | null, alto?: number | null): string {
  const tamano = medida(ancho, alto);
  switch (codigo) {
    case 'MUY_CHICA':
      return `Foto muy chica${tamano ? ` (${tamano})` : ''}. Se verá borrosa: si puede, suba una más grande.`;
    case 'CHICA':
      return 'Foto chica: se ve bien en la lista, floja al ampliar.';
    case 'BORROSA':
      return 'Foto borrosa: mejora poco. Mejor otra toma, con el celular quieto.';
    case 'MUY_OSCURA':
      return 'Foto muy oscura: con más luz saldría mejor.';
    case 'RUIDO':
      return 'Foto con mucho grano: con más luz saldría mejor.';
    case 'COMPRIMIDA':
      return 'Foto muy comprimida: se ven cuadritos.';
    default:
      return '';
  }
}

/** «Se recortó el borde vacío», «Se aclaró»… Un código que este front no conoce se ignora. */
export function frasesDeAcciones(acciones: readonly CodigoAccionFoto[] | null | undefined): string[] {
  return (acciones ?? []).map((a) => FRASE_ACCION[a]).filter(Boolean);
}

/** Avisos conocidos, del más importante al menos. */
export function avisosOrdenados(avisos: readonly CodigoAvisoFoto[] | null | undefined): CodigoAvisoFoto[] {
  return PRIORIDAD.filter((codigo) => (avisos ?? []).includes(codigo));
}

export function esAvisoFuerte(codigo: CodigoAvisoFoto): boolean {
  return AVISOS_FUERTES.includes(codigo);
}

// ── Insignias de la miniatura ──────────────────────────────────

export interface MarcasFoto {
  /** Qué versión se ve en la tienda; null si la foto se publicó tal cual (no hace falta decirlo). */
  version: 'Mejorada' | 'Original' | null;
  aviso: { texto: string; detalle: string; fuerte: boolean } | null;
}

export function marcasDeFoto(foto: MejoraFotoResumen): MarcasFoto {
  const version = foto.publicada === 'mejorada' ? 'Mejorada' : foto.estado === 'original_elegido' ? 'Original' : null;
  const codigo = avisosOrdenados(foto.avisos)[0];
  return {
    version,
    aviso: codigo
      ? {
          texto: ETIQUETA_AVISO[codigo],
          detalle: textoDeAviso(codigo, foto.ancho_original, foto.alto_original),
          fuerte: esAvisoFuerte(codigo),
        }
      : null,
  };
}

// ── Banda de avisos sobre la galería y aviso de subida ─────────

export interface BandaFotos {
  titulo: string;
  lineas: string[];
  /** La primera foto con un aviso fuerte: la que abre «Ver». */
  idImagen: number;
}

function lineaDeBanda(codigo: CodigoAvisoFoto, fotos: MejoraFotoResumen[]): string {
  const n = fotos.length;
  const una = n === 1;
  const sujeto = `${n} ${una ? 'foto' : 'fotos'}`;
  switch (codigo) {
    case 'MUY_CHICA': {
      const tamano = una ? medida(fotos[0].ancho_original, fotos[0].alto_original) : '';
      return una
        ? `${sujeto} es muy chica${tamano ? ` (${tamano})` : ''}. Se verá borrosa en la tienda: si puede, suba una más grande.`
        : `${sujeto} son muy chicas. Se verán borrosas en la tienda: si puede, suba otras más grandes.`;
    }
    case 'BORROSA':
      return `${sujeto} ${una ? 'está borrosa: mejora' : 'están borrosas: mejoran'} poco. Mejor otra toma, con el celular quieto.`;
    case 'MUY_OSCURA':
      return `${sujeto} ${una ? 'está muy oscura' : 'están muy oscuras'}: con más luz ${una ? 'saldría' : 'saldrían'} mejor.`;
    default:
      return `${sujeto} ${una ? 'tiene' : 'tienen'} mucho grano: con más luz ${una ? 'saldría' : 'saldrían'} mejor.`;
  }
}

/** La banda de arriba del bloque de fotos. null si ninguna tiene un aviso fuerte. */
export function bandaDeAvisos(fotos: readonly MejoraFotoResumen[]): BandaFotos | null {
  const conAviso = fotos.filter((f) => (f.avisos ?? []).some(esAvisoFuerte));
  if (!conAviso.length) return null;
  const lineas = AVISOS_FUERTES
    .map((codigo) => ({ codigo, suyas: conAviso.filter((f) => f.avisos.includes(codigo)) }))
    .filter((grupo) => grupo.suyas.length)
    .map((grupo) => lineaDeBanda(grupo.codigo, grupo.suyas));
  return {
    titulo: conAviso.length === 1 ? 'Conviene revisar 1 foto' : `Conviene revisar ${conAviso.length} fotos`,
    lineas,
    idImagen: conAviso[0].id_imagen,
  };
}

/** Se añade al aviso de subida: « · 2 mejoradas automáticamente». Vacío si no se mejoró ninguna. */
export function sufijoDeSubida(fotos: readonly MejoraFotoResumen[]): string {
  const n = fotos.filter((f) => f.publicada === 'mejorada').length;
  return n ? ` · ${n} ${n === 1 ? 'mejorada' : 'mejoradas'} automáticamente` : '';
}

// ── Panel «Antes y después» ────────────────────────────────────

export interface SituacionFoto {
  /** Hay original y mejorada guardadas: se pueden comparar y elegir. */
  dosVersiones: boolean;
  /** Se puede pedir «Mejorar ahora». */
  mejorarAhora: boolean;
  mensaje: string;
}

export function situacionDeFoto(foto: MejoraFotoResumen): SituacionFoto {
  if (foto.url_mejorada) {
    return {
      dosVersiones: true,
      mejorarAhora: false,
      mensaje: foto.publicada === 'mejorada' ? 'En la tienda se ve la mejorada.' : 'En la tienda se ve la original.',
    };
  }
  const sola = (mensaje: string, mejorarAhora = false): SituacionFoto => ({ dosVersiones: false, mejorarAhora, mensaje });
  switch (foto.estado) {
    case 'sin_cambios':
      return sola((foto.avisos ?? []).some(esAvisoFuerte)
        ? 'No se cambió nada: la foto se publicó tal cual.'
        : 'Esta foto ya estaba bien: se publicó tal cual.');
    case 'omitida':
      return sola('Esta foto no se mejora (no se pudo abrir, es animada, tiene transparencia o es demasiado grande): se publicó tal cual.');
    case 'error':
      return sola('No se pudo revisar esta foto: se publicó tal cual.', true);
    case 'original_elegido':
      return sola('Se dejó la original.', true);
    default:
      return sola('Esta foto todavía no se revisó.', true);
  }
}

// ── Galería ────────────────────────────────────────────────────

/**
 * `POST …/images/lote` devuelve SOLO las fotos recién creadas: se agregan al final de las que ya
 * estaban (el servidor les da el siguiente orden). Una foto repetida se reemplaza, no se duplica.
 */
export function unirGaleria<T extends { id_imagen: number }>(actual: readonly T[], nuevas: readonly T[]): T[] {
  const llegan = new Set(nuevas.map((i) => i.id_imagen));
  return [...actual.filter((i) => !llegan.has(i.id_imagen)), ...nuevas];
}
