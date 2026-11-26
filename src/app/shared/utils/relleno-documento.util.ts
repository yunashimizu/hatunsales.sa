import { normalizarBusqueda } from './texto-busqueda';

/**
 * Qué hacer con los datos que devuelve la consulta de un DNI o RUC (nombre, dirección,
 * teléfono, estado y condición en SUNAT) respecto de lo que el usuario ya tiene en el formulario.
 *
 * Regla de oro: **nunca pisar lo que el usuario escribió**. Lo que está vacío se rellena solo;
 * lo que ya tiene algo distinto queda «pendiente» y se ofrece con un botón («Usar datos de SUNAT»).
 * Todo es puro: el componente `app-campo-documento` solo lo conecta con la pantalla.
 */

/** Campos del formulario que una consulta puede rellenar. */
export type CampoRelleno = 'nombre' | 'direccion' | 'telefono';

/** Valores por campo; los que faltan simplemente no están. */
export type ValoresRelleno = Partial<Record<CampoRelleno, string>>;

/** Lo que entrega `app-campo-documento` al terminar una consulta. */
export interface DatosDocumento {
  nombre: string;
  direccion: string;
  /** El servicio de consulta de hoy no lo devuelve: queda vacío hasta que lo haga. */
  ubigeo: string;
  estado: string;
  condicion: string;
  /** Un solo teléfono (el primero si SUNAT devolvió varios). */
  telefono: string;
  nombreComercial: string;
}

/** Forma mínima de la respuesta de `receptor/buscar` y `receptor/consultar` (compatible con `Receptor`). */
export interface RespuestaReceptor {
  denominacion?: string | null;
  nombre_comercial?: string | null;
  direccion?: string | null;
  telefono?: string | null;
  ubigeo?: string | null;
  estado?: string | null;
  condicion?: string | null;
}

export interface PlanRelleno {
  /** Campos vacíos del formulario: se rellenan solos. */
  rellenar: ValoresRelleno;
  /** Campos que el usuario ya llenó con algo distinto: solo se cambian si pulsa «Usar datos de SUNAT». */
  pendientes: ValoresRelleno;
}

const texto = (valor: unknown): string => String(valor ?? '').trim();

/** De la respuesta del servidor a los datos que entrega el campo. */
export function datosDesdeReceptor(respuesta: RespuestaReceptor | null | undefined): DatosDocumento {
  const r = respuesta ?? {};
  const primerTelefono =
    texto(r.telefono)
      .split(/[,;/]/)
      .map((t) => t.trim())
      .find(Boolean) ?? '';
  return {
    nombre: texto(r.denominacion),
    direccion: texto(r.direccion),
    ubigeo: texto(r.ubigeo),
    estado: texto(r.estado),
    condicion: texto(r.condicion),
    telefono: primerTelefono,
    nombreComercial: texto(r.nombre_comercial),
  };
}

/**
 * Compara lo que hay en el formulario con lo que trae la consulta, solo para los `campos` que la pantalla tiene.
 *  - dato vacío en la consulta → no se toca nada;
 *  - campo vacío en el formulario → `rellenar`;
 *  - campo con lo mismo (sin tildes, mayúsculas ni espacios de más) → no se toca nada;
 *  - campo con algo distinto → `pendientes`.
 */
export function decidirRelleno(
  actual: ValoresRelleno | null | undefined,
  datos: Pick<DatosDocumento, CampoRelleno>,
  campos: readonly CampoRelleno[],
): PlanRelleno {
  const rellenar: ValoresRelleno = {};
  const pendientes: ValoresRelleno = {};

  for (const campo of campos) {
    const nuevo = texto(datos[campo]);
    if (!nuevo) continue;
    const viejo = texto(actual?.[campo]);
    if (!viejo) rellenar[campo] = nuevo;
    else if (normalizarBusqueda(viejo) !== normalizarBusqueda(nuevo)) pendientes[campo] = nuevo;
  }
  return { rellenar, pendientes };
}

/** ¿Hay algo en el plan (para mostrar u ocultar el botón «Usar datos de SUNAT»)? */
export function planTieneCambios(plan: PlanRelleno): boolean {
  return Object.keys(plan.rellenar).length > 0 || Object.keys(plan.pendientes).length > 0;
}

/** Todo lo que pide el usuario al pulsar «Usar datos de SUNAT»: lo vacío y también lo que ya tenía escrito. */
export function todoElPlan(plan: PlanRelleno): ValoresRelleno {
  return { ...plan.rellenar, ...plan.pendientes };
}

/** Nombre en español de cada campo (para el texto del botón). */
export const ETIQUETA_CAMPO: Record<CampoRelleno, string> = {
  nombre: 'nombre',
  direccion: 'dirección',
  telefono: 'teléfono',
};

/** «nombre y dirección» a partir de los campos que cambiaría el botón. */
export function listarCampos(valores: ValoresRelleno): string {
  const nombres = (Object.keys(valores) as CampoRelleno[]).map((c) => ETIQUETA_CAMPO[c]);
  if (nombres.length <= 1) return nombres.join('');
  return `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`;
}

// ── Estado y condición en SUNAT ─────────────────────────────────

export interface SituacionRuc {
  /** En mayúsculas ('' si no vino). */
  estado: string;
  condicion: string;
  /** Clase de la insignia de estado ('' = no mostrar insignia). */
  claseEstado: string;
  claseCondicion: string;
  noHabido: boolean;
  /** Aviso para mostrar arriba del formulario ('' si no hay nada que avisar). */
  aviso: string;
}

/**
 * Cómo se muestra el estado (ACTIVO, BAJA…) y la condición (HABIDO, NO HABIDO) de un RUC.
 * Mismo criterio de colores que la lista de clientes. Un RUC NO HABIDO se avisa porque
 * las compras a ese RUC pueden perder el crédito fiscal.
 */
export function situacionRuc(estado: string | null | undefined, condicion: string | null | undefined): SituacionRuc {
  const e = texto(estado).toUpperCase();
  const c = texto(condicion).toUpperCase();
  const noHabido = c.includes('NO HABIDO');

  const claseEstado = !e ? '' : e === 'ACTIVO' ? 'adm-insignia--exito' : e.startsWith('BAJA') ? 'adm-insignia--peligro' : 'adm-insignia--aviso';
  const claseCondicion = !c ? '' : c === 'HABIDO' ? 'adm-insignia--exito' : c.startsWith('NO ') ? 'adm-insignia--peligro' : 'adm-insignia--neutra';

  let aviso = '';
  if (noHabido) {
    aviso = 'NO HABIDO: SUNAT no ubica su domicilio fiscal. Las compras a este RUC pueden perder el crédito fiscal.';
  } else if (e && e !== 'ACTIVO') {
    aviso = `Este RUC figura en SUNAT como ${e}.`;
  }

  return { estado: e, condicion: c, claseEstado, claseCondicion, noHabido, aviso };
}
