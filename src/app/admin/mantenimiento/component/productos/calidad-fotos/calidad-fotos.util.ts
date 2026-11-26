/**
 * Lo que dice el panel «Calidad de fotos» (doc/PLAN_MEJORA_AUTOMATICA_DE_FOTOS.md §10.4). Convierte los
 * números del servidor en palabras sencillas. Es puro: no usa Angular.
 */
import type {
  CodigoEjemploFoto, EjemploRevisionFoto, EstadoCalidadFotos, PasadaFotos, RevisionFotos,
} from '../../../../models/admin.models';

/** Cuántas fotos mejora cada tanda; la primera es la prueba. */
export const FOTOS_POR_TANDA = 200;
/** Cuántas fotos mira una revisión (el máximo que admite el servidor). */
export const FOTOS_POR_REVISION = 500;
/** Cada cuánto se consulta el avance, solo mientras hay una pasada en marcha. */
export const ESPERA_AVANCE_MS = 3_000;

export interface FilaMotivo {
  codigo: CodigoEjemploFoto;
  titulo: string;
  ayuda: string;
  cuantas: number;
  ejemplos: EjemploRevisionFoto[];
}

type Texto = readonly [CodigoEjemploFoto, string, string];

const MEJORAS: readonly Texto[] = [
  ['RECORTE', 'Recortar el borde vacío', 'El producto se verá más grande.'],
  ['ACLARAR', 'Aclarar', 'Fotos oscuras.'],
  ['CONTRASTE', 'Devolver contraste', 'Fotos lavadas o pálidas.'],
  ['ENFOQUE', 'Enfocar', 'Fotos algo suaves.'],
  ['AMPLIAR', 'Agrandar con cuidado', 'Fotos chicas. No aparece detalle que no estaba.'],
  ['BALANCE', 'Quitar el tono amarillo', 'Solo con fondo casi blanco.'],
  ['RUIDO', 'Reducir el grano', 'Fotos con mucho grano.'],
  ['FONDO_BLANCO', 'Blanquear el fondo', 'Fondos gris claro.'],
];

/** De lo que más pide otra foto a lo que menos. */
const PROBLEMAS: readonly Texto[] = [
  ['MUY_CHICA', 'Muy chicas', 'Se ven borrosas. Conviene volver a fotografiar.'],
  ['BORROSA', 'Borrosas', 'Mejoran poco. Conviene volver a fotografiar.'],
  ['MUY_OSCURA', 'Muy oscuras', 'Se aclaran, pero con más luz saldrían mejor.'],
  ['RUIDO', 'Con mucho grano', 'Con más luz saldrían mejor.'],
  ['CHICA', 'Chicas', 'Se ven bien en la lista, flojas al ampliar.'],
  ['COMPRIMIDA', 'Muy comprimidas', 'Se ven cuadritos; eso no se puede quitar.'],
];

function filas(textos: readonly Texto[], cuantasDe: (codigo: CodigoEjemploFoto) => number, revision: RevisionFotos): FilaMotivo[] {
  return textos
    .map(([codigo, titulo, ayuda]) => ({
      codigo,
      titulo,
      ayuda,
      cuantas: cuantasDe(codigo),
      ejemplos: revision.ejemplos.filter((e) => e.codigo === codigo),
    }))
    .filter((f) => f.cuantas > 0);
}

/** En qué mejorarían. */
export function filasDeMejoras(revision: RevisionFotos): FilaMotivo[] {
  return filas(MEJORAS, (c) => revision.por_accion[c as keyof RevisionFotos['por_accion']] ?? 0, revision);
}

/** Problemas de la foto de origen. */
export function filasDeProblemas(revision: RevisionFotos): FilaMotivo[] {
  return filas(PROBLEMAS, (c) => revision.por_aviso[c as keyof RevisionFotos['por_aviso']] ?? 0, revision);
}

/** Las que ya están bien, las que no se mejoran y las que no se pudieron abrir. */
export function filasDeResto(revision: RevisionFotos): FilaMotivo[] {
  const cuantas: Record<string, number> = {
    SIN_CAMBIOS: revision.sin_cambios,
    OMITIDA: revision.omitidas,
    NO_LEIDA: revision.no_leidas,
  };
  return filas([
    ['SIN_CAMBIOS', 'No necesitan cambios', 'Se quedan tal cual.'],
    ['OMITIDA', 'No se mejoran', 'Animadas, con transparencia o demasiado grandes.'],
    ['NO_LEIDA', 'No se pudieron abrir', 'El archivo ya no está o está dañado.'],
  ], (c) => cuantas[c] ?? 0, revision);
}

const fotos = (n: number): string => `${n} ${n === 1 ? 'foto' : 'fotos'}`;

export function titularDeRevision(revision: RevisionFotos): string {
  if (!revision.total) return 'No hay fotos pendientes de revisar.';
  if (revision.en_curso) return `Revisando… ${revision.revisadas} de ${revision.total}`;
  return `${revision.revisadas === 1 ? 'Se revisó' : 'Se revisaron'} ${fotos(revision.revisadas)} sin cambiar nada`;
}

/** Por qué terminó antes de tiempo, o cuántas quedaron fuera. `null` si no hay nada que advertir. */
export function notaDeRevision(revision: RevisionFotos, pendientes: number): string | null {
  if (revision.en_curso || !revision.total) return null;
  if (revision.motivo_fin === 'detenida') return `Usted la detuvo: son números de ${revision.revisadas} de ${revision.total}.`;
  if (revision.motivo_fin === 'fallos') {
    return `Se detuvo sola por varios fallos seguidos (${revision.revisadas} de ${revision.total}). Vuelva a intentarlo más tarde.`;
  }
  const fuera = pendientes - revision.revisadas;
  return fuera > 0 ? `${fuera === 1 ? 'Queda' : 'Quedan'} ${fotos(fuera)} sin revisar (se miran primero las principales).` : null;
}

export function porcentaje(hechas: number, total: number): number {
  if (!total) return 0;
  return Math.min(100, Math.max(0, Math.round((hechas / total) * 100)));
}

export function hayPasada(estado: EstadoCalidadFotos | null, revision: RevisionFotos | null): boolean {
  return !!estado?.lote.en_curso || !!revision?.en_curso;
}

/** La pasada en marcha, dicha en una frase. */
export function textoDeAvance(pasada: PasadaFotos): string {
  const verbo = pasada.tipo === 'mejora' ? 'Mejorando' : 'Revisando';
  const cola = pasada.deteniendo ? ' · deteniendo…' : '';
  return `${verbo} ${pasada.procesadas} de ${pasada.total}${cola}`;
}

export function medidaDe(ejemplo: EjemploRevisionFoto): string {
  return ejemplo.ancho && ejemplo.alto ? `${ejemplo.ancho} × ${ejemplo.alto}` : '';
}

/** Mensaje de un fallo al hablar con el servidor, en palabras sencillas. */
export function textoDeFallo(estado: number | undefined, delServidor: string): string {
  if (estado === 404) return 'El servidor todavía no tiene esta función: falta desplegar la última versión.';
  if (estado === 403) return 'Solo un administrador puede usar «Calidad de fotos».';
  if (estado === 0) return 'No se pudo conectar con el servidor. Revise la conexión e intente de nuevo.';
  return delServidor || 'No se pudo consultar. Intente de nuevo.';
}

// ── Mejorar ────────────────────────────────────────────────────

/** Fotos que ya pasaron por la mejora (con cualquier resultado). */
const procesadas = (estado: EstadoCalidadFotos): number => estado.totales.fotos - estado.totales.pendientes;

export interface PasoMejorar {
  boton: string;
  /** Cuántas tomará la tanda. */
  cuantas: number;
  /** Por qué no se puede todavía; `null` si se puede. */
  impedimento: string | null;
}

/** El segundo paso: solo se ofrece después de haber visto una revisión. */
export function pasoMejorar(estado: EstadoCalidadFotos, revision: RevisionFotos | null): PasoMejorar {
  const cuantas = Math.min(FOTOS_POR_TANDA, estado.totales.pendientes);
  const primera = procesadas(estado) === 0;
  const boton = primera
    ? `Mejorar ${cuantas || FOTOS_POR_TANDA} de prueba`
    : `Mejorar las siguientes ${cuantas || FOTOS_POR_TANDA}`;
  let impedimento: string | null = null;
  if (!estado.disponible) {
    impedimento = 'Todavía no se puede mejorar: falta ejecutar sql/fase23_mejora_fotos.sql en la base de datos.';
  } else if (!estado.totales.pendientes) {
    impedimento = 'No quedan fotos por procesar.';
  } else if (!revision?.hay_revision || revision.en_curso || !revision.revisadas) {
    impedimento = 'Primero revise (paso 1) y mire los resultados.';
  }
  return { boton, cuantas, impedimento };
}

/** Cómo terminó la última tanda; `null` si no hubo ninguna desde que arrancó el servidor. */
export function resumenDeTanda(lote: PasadaFotos): { titulo: string; detalle: string; problema: string | null } | null {
  if (lote.tipo !== 'mejora' || lote.en_curso) return null;
  const partes = [
    `${lote.mejoradas} ${lote.mejoradas === 1 ? 'mejorada' : 'mejoradas'}`,
    `${lote.sin_cambios} sin cambios`,
  ];
  if (lote.omitidas) partes.push(`${lote.omitidas} que no se mejoran`);
  if (lote.errores) partes.push(`${lote.errores} con error`);
  if (lote.saltadas) partes.push(`${lote.saltadas} que alguien cambió mientras tanto`);
  let problema: string | null = null;
  if (lote.motivo_fin === 'fallos') {
    problema = `Se detuvo sola por varios fallos seguidos${lote.ultimo_error ? ` (${lote.ultimo_error})` : ''}.`;
  }
  const titulo = !lote.total
    ? 'No había fotos por procesar'
    : lote.motivo_fin === 'detenida'
      ? `Tanda detenida: ${lote.procesadas} de ${lote.total}`
      : `Última tanda: ${lote.procesadas} de ${lote.total}`;
  return { titulo, detalle: partes.join(' · '), problema };
}

/** La revisión que está a la vista se hizo antes de la última tanda. */
export function revisionVieja(revision: RevisionFotos | null, lote: PasadaFotos): boolean {
  if (lote.tipo !== 'mejora' || !revision?.terminado_en || !lote.iniciado_en) return false;
  return revision.terminado_en <= lote.iniciado_en;
}

export function textoDeEspacio(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb <= 0) return '';
  return mb < 1 ? 'menos de 1 MB' : `${Math.round(mb)} MB`;
}
