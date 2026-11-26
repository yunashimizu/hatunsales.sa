/** Reportes · «Ventas por vendedor y por local» (`GET reportes/ventas-por-vendedor`, Fase 6.2). Puro. */

export interface FilaVendedor {
  id_usuario: number | null;
  vendedor: string;
  canal: 'mostrador' | 'tienda';
  id_sucursal: number | null;
  local: string;
  ventas: number;
  total: number;
  descuentos: number;
  rebajas_sobre_tope: number;
  rebajas_monto: number;
  anuladas: number;
  total_anulado: number;
  ticket_promedio: number;
}

export type TotalesVendedor = Omit<FilaVendedor, 'id_usuario' | 'vendedor' | 'canal' | 'id_sucursal' | 'local'>;

export interface ReporteVendedor {
  fecha_inicio: string;
  fecha_fin: string;
  filas: FilaVendedor[];
  totales: TotalesVendedor;
}

export type AgrupacionVentas = 'detalle' | 'local' | 'vendedor';

export interface FilaAgrupada extends TotalesVendedor {
  clave: string;
  vendedor: string;
  local: string;
}

const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const centimos = (v: unknown) => Math.round(n(v) * 100);

export function leerReporteVendedor(r: unknown): ReporteVendedor | null {
  const o = r as Partial<ReporteVendedor> | null;
  if (!o || !Array.isArray(o.filas) || !o.totales) return null;
  return { fecha_inicio: String(o.fecha_inicio ?? ''), fecha_fin: String(o.fecha_fin ?? ''), filas: o.filas, totales: o.totales };
}

/** Detalle (vendedor × local) o sumado por local / por vendedor; siempre de mayor a menor total. */
export function agruparVentas(filas: readonly FilaVendedor[], por: AgrupacionVentas): FilaAgrupada[] {
  const grupos = new Map<string, { vendedor: string; local: string; v: number[] }>();
  for (const f of filas) {
    const quien = f.id_usuario !== null && f.id_usuario !== undefined ? `u${f.id_usuario}` : `c-${f.vendedor}`;
    const donde = `s${f.id_sucursal ?? 0}`;
    const clave = por === 'local' ? donde : por === 'vendedor' ? quien : `${quien}|${donde}`;
    const g = grupos.get(clave) ?? { vendedor: por === 'local' ? '' : f.vendedor, local: por === 'vendedor' ? '' : f.local, v: [0, 0, 0, 0, 0, 0, 0] };
    [n(f.ventas), centimos(f.total), centimos(f.descuentos), n(f.rebajas_sobre_tope), centimos(f.rebajas_monto), n(f.anuladas), centimos(f.total_anulado)]
      .forEach((x, i) => (g.v[i] += x));
    grupos.set(clave, g);
  }
  return [...grupos]
    .map(([clave, g]) => ({
      clave, vendedor: g.vendedor, local: g.local,
      ventas: g.v[0], total: g.v[1] / 100, descuentos: g.v[2] / 100, rebajas_sobre_tope: g.v[3], rebajas_monto: g.v[4] / 100,
      anuladas: g.v[5], total_anulado: g.v[6] / 100,
      ticket_promedio: g.v[0] > 0 ? Math.round(g.v[1] / g.v[0]) / 100 : 0,
    }))
    .sort((a, b) => b.total - a.total || a.vendedor.localeCompare(b.vendedor, 'es') || a.local.localeCompare(b.local, 'es'));
}
