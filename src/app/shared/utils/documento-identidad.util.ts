/**
 * Validación de DNI y RUC en el navegador.
 *
 * Tiene que decir EXACTAMENTE lo mismo que el servidor: `esRucValido` y `esDniValido`
 * (hatunsales/src/sunat/nucleo/documentos-identidad.ts). Los casos del spec están
 * copiados en el spec del servidor (documentos-identidad.spec.ts): si se cambia uno,
 * se cambia el otro.
 */

/** Pesos del dígito verificador del RUC (módulo 11). */
const PESOS_RUC = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2] as const;
/** 10 persona natural · 15, 16, 17 otros sujetos · 20 persona jurídica. */
const PREFIJOS_RUC = ['10', '15', '16', '17', '20'];

export type TipoDocumento = 'dni' | 'ruc';

/** Qué documentos acepta un campo: personas y empresas, o solo empresas. */
export type DocumentosAceptados = 'dni-ruc' | 'ruc';

/** `vacio` sin dígitos · `incompleto` aún falta escribir · `valido` · `invalido` ya tiene el largo y está mal. */
export type EstadoDocumento = 'vacio' | 'incompleto' | 'valido' | 'invalido';

export interface EvaluacionDocumento {
  /** Solo los dígitos que hay en el texto. */
  digitos: string;
  /** Según el largo: 8 → dni, 11 → ruc, otro → null. */
  tipo: TipoDocumento | null;
  estado: EstadoDocumento;
  /** Texto en español para mostrar junto al campo ('' si no hay nada que decir). */
  mensaje: string;
}

/**
 * RUC válido: 11 dígitos, prefijo de contribuyente (10, 15, 16, 17 o 20) y dígito
 * verificador correcto (dv = 11 − suma ponderada % 11; 10 → 0, 11 → 1).
 */
export function validarRuc(texto: string | null | undefined): boolean {
  const valor = String(texto ?? '').trim();
  if (!/^\d{11}$/.test(valor) || !PREFIJOS_RUC.includes(valor.slice(0, 2))) return false;
  const suma = PESOS_RUC.reduce((acumulado, peso, i) => acumulado + peso * Number(valor[i]), 0);
  const resto = 11 - (suma % 11);
  const digito = resto === 10 ? 0 : resto === 11 ? 1 : resto;
  return digito === Number(valor[10]);
}

/** DNI válido: exactamente 8 dígitos. */
export function validarDni(texto: string | null | undefined): boolean {
  return /^\d{8}$/.test(String(texto ?? '').trim());
}

/** Deja solo los dígitos (lo que haría la máscara numérica del campo). */
export function soloDigitos(texto: string | null | undefined): string {
  return String(texto ?? '').replace(/\D/g, '');
}

/** Tipo según el largo de los dígitos escritos: 8 → 'dni', 11 → 'ruc', otro → null. */
export function tipoDocumento(texto: string | null | undefined): TipoDocumento | null {
  const largo = soloDigitos(texto).length;
  return largo === 8 ? 'dni' : largo === 11 ? 'ruc' : null;
}

/**
 * Estado de lo escrito en un campo de documento. Mientras el usuario va escribiendo
 * (menos de 8 u 11 dígitos) es `incompleto` y no se muestra ningún error: solo
 * se avisa cuando ya tiene el largo de un documento y no pasa la validación.
 */
export function evaluarDocumento(
  texto: string | null | undefined,
  aceptados: DocumentosAceptados = 'dni-ruc',
): EvaluacionDocumento {
  const digitos = soloDigitos(texto);
  const tipo = tipoDocumento(digitos);

  if (!digitos) return { digitos, tipo: null, estado: 'vacio', mensaje: '' };

  if (tipo === 'ruc') {
    return validarRuc(digitos)
      ? { digitos, tipo, estado: 'valido', mensaje: '' }
      : { digitos, tipo, estado: 'invalido', mensaje: 'RUC no válido: revise los dígitos.' };
  }

  if (tipo === 'dni' && aceptados === 'dni-ruc') {
    return { digitos, tipo, estado: 'valido', mensaje: '' };
  }

  // 8 dígitos en un campo solo-RUC, o un largo intermedio: todavía se está escribiendo.
  return { digitos, tipo, estado: 'incompleto', mensaje: '' };
}

/** Espera normal antes de consultar: lo escrito ya es un documento completo (un RUC de 11 dígitos). */
export const ESPERA_CONSULTA_MS = 280;

/**
 * Espera más larga cuando hay 8 dígitos en un campo que acepta DNI y RUC: puede ser un RUC a
 * medio escribir («2012 3456 789» con una pausa tras el octavo dígito) y consultarlo como DNI
 * sería gastar la consulta (y, si el campo registra, guardar a la persona equivocada).
 */
export const ESPERA_CONSULTA_DNI_MS = 700;

/** Cuántos milisegundos esperar tras la última tecla antes de consultar este número. */
export function esperaConsultaMs(
  texto: string | null | undefined,
  aceptados: DocumentosAceptados = 'dni-ruc',
): number {
  return aceptados === 'dni-ruc' && tipoDocumento(texto) === 'dni' ? ESPERA_CONSULTA_DNI_MS : ESPERA_CONSULTA_MS;
}

/**
 * ¿Se puede guardar este RUC? Vacío, válido, o —solo al EDITAR— el mismo que ya estaba guardado
 * (un RUC antiguo mal digitado que nadie tocó no impide cambiar el teléfono). Al crear no se
 * pasa `rucGuardado` y el RUC informado tiene que ser válido. Igual que la regla del servidor.
 */
export function rucPermitidoAlGuardar(
  ruc: string | null | undefined,
  rucGuardado?: string | null,
): boolean {
  const nuevo = String(ruc ?? '').trim();
  if (!nuevo || validarRuc(nuevo)) return true;
  return rucGuardado !== undefined && rucGuardado !== null && nuevo === String(rucGuardado).trim();
}
