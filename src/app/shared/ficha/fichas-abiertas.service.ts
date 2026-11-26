import { Injectable, inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';

/** Lo que la guardia de ruta necesita de una ficha abierta (lo cumple `FichaDirective`). */
export interface FichaConCambios {
  hayCambios(): boolean;
  /** Pregunta «¿Descartar los cambios?» si hace falta. true = se puede seguir. */
  confirmarDescarte(): Promise<boolean>;
}

/**
 * Fichas abiertas en la pantalla. `appFicha` se apunta al abrir y se borra al cerrar; la guardia
 * `fichaSinCambiosGuard` le pregunta antes de cambiar de ruta.
 */
@Injectable({ providedIn: 'root' })
export class FichasAbiertasService {
  private readonly abiertas = new Set<FichaConCambios>();

  registrar(ficha: FichaConCambios): void {
    this.abiertas.add(ficha);
  }

  quitar(ficha: FichaConCambios): void {
    this.abiertas.delete(ficha);
  }

  /** true si no hay nada que perder, o si el usuario eligió «Descartar». */
  async puedeSalir(): Promise<boolean> {
    for (const ficha of this.abiertas) {
      if (ficha.hayCambios() && !(await ficha.confirmarDescarte())) return false;
    }
    return true;
  }
}

/**
 * Guardia de ruta: con una ficha abierta y cambios sin guardar, pregunta antes de irse.
 *   { path: 'marcas', canDeactivate: [fichaSinCambiosGuard], loadComponent: … }
 */
export const fichaSinCambiosGuard: CanDeactivateFn<unknown> = () => inject(FichasAbiertasService).puedeSalir();
