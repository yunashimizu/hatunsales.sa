import { Injectable } from '@angular/core';
import { ClaveReciente, Recientes, TipoReciente, crearRecientes } from '../utils/recientes.util';

/**
 * Lo último que se eligió en cada campo (almacén, proveedor, transportista, placa, conductor,
 * medio de pago): hasta 8 por tipo, el más reciente primero y sin repetidos.
 *
 * Es pegamento sobre `localStorage`; la lógica está en `recientes.util.ts`. Si el
 * almacenamiento no está disponible o falla, la lista se mantiene en memoria y nada se rompe.
 */
@Injectable({ providedIn: 'root' })
export class RecientesService implements Recientes {
  private readonly nucleo = crearRecientes(() => (typeof localStorage === 'undefined' ? null : localStorage));

  listar<T = string>(tipo: TipoReciente): T[] {
    return this.nucleo.listar<T>(tipo);
  }

  agregar<T = string>(tipo: TipoReciente, item: T, clave?: ClaveReciente<T>, max?: number): T[] {
    return this.nucleo.agregar<T>(tipo, item, clave, max);
  }

  limpiar(tipo: TipoReciente): void {
    this.nucleo.limpiar(tipo);
  }
}
