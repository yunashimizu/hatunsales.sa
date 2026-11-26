/** Usuarios por local (Fase 8.5, D7: `admin/usuarios/locales`). Puro. */

export interface LocalAsignado { id_sucursal: number; nombre: string; }
export interface AsignacionLocal extends LocalAsignado { id_usuario: number; }
export interface Sucursal { id_sucursal: number; nombre: string; }

/** Solo el personal se ata a locales; el administrador ve y hace todo. */
export function admiteLocales(rol: unknown): boolean {
  return ['vendedor', 'caja', 'consulta'].includes(String(rol ?? '').trim().toLowerCase());
}

export function leerSucursales(r: unknown): Sucursal[] {
  if (!Array.isArray(r)) return [];
  return r
    .map((s: any) => ({ id_sucursal: Number(s?.id_sucursal), nombre: String(s?.nombre ?? '').trim() || `Local ${s?.id_sucursal}` }))
    .filter((s) => Number.isInteger(s.id_sucursal) && s.id_sucursal > 0);
}

export function asignacionesPorUsuario(lista: readonly AsignacionLocal[] | null | undefined): Map<number, LocalAsignado[]> {
  const mapa = new Map<number, LocalAsignado[]>();
  for (const a of lista ?? []) {
    const id = Number(a.id_usuario);
    mapa.set(id, [...(mapa.get(id) ?? []), { id_sucursal: Number(a.id_sucursal), nombre: a.nombre || `Local ${a.id_sucursal}` }]);
  }
  return mapa;
}

export function textoLocales(rol: unknown, locales: readonly LocalAsignado[] | undefined): string {
  if (String(rol ?? '').trim().toLowerCase() === 'admin') return 'Todos (administrador)';
  if (!admiteLocales(rol)) return 'No aplica';
  if (!locales?.length) return 'Todos';
  return locales.map((l) => l.nombre).join(', ');
}

/** Marca o desmarca un local, sin repetir y en orden (así «sin cambios» se reconoce). */
export function alternarLocal(ids: readonly number[], id: number, marcado: boolean): number[] {
  const nuevo = new Set(ids);
  if (marcado) nuevo.add(id);
  else nuevo.delete(id);
  return [...nuevo].sort((a, b) => a - b);
}
