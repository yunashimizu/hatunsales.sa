import { telefonoValidoPe } from './whatsapp.util';

export type EstadoTelefono = 'vacio' | 'valido' | 'invalido';

export interface EvaluacionTelefono {
  estado: EstadoTelefono;
  /** Texto en español para junto al campo ('' si el número está bien o vacío). */
  mensaje: string;
}

export const MENSAJE_TELEFONO_INVALIDO = 'Revise el número: un celular tiene 9 dígitos y empieza con 9.';

/**
 * Un teléfono opcional: vacío está bien; si se escribió algo tiene que ser un número que
 * `telefonoValidoPe` acepta (el mismo criterio con el que se arman los enlaces de WhatsApp).
 */
export function evaluarTelefono(texto: string | null | undefined): EvaluacionTelefono {
  const valor = String(texto ?? '').trim();
  if (!valor) return { estado: 'vacio', mensaje: '' };
  return telefonoValidoPe(valor)
    ? { estado: 'valido', mensaje: '' }
    : { estado: 'invalido', mensaje: MENSAJE_TELEFONO_INVALIDO };
}
