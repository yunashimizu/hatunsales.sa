/**
 * La ficha del panel (plan V2). Importe `FICHA` en el componente para tener todas las piezas:
 *   imports: [CommonModule, FormsModule, ...FICHA]
 */
import { CampoDirective } from './campo.directive';
import { FichaAvisosComponent } from './ficha-avisos.component';
import { FichaPieComponent } from './ficha-pie.component';
import { FichaDirective } from './ficha.directive';
import { SeccionFichaComponent } from './seccion-ficha.component';

export { CampoDirective } from './campo.directive';
export { FichaAvisosComponent } from './ficha-avisos.component';
export { FichaPieComponent } from './ficha-pie.component';
export { FichaDirective, despedirFila, mostrarFila, trasDescartar } from './ficha.directive';
export type { OpcionesEnvio } from './ficha.directive';
export { FichasAbiertasService, fichaSinCambiosGuard } from './fichas-abiertas.service';
export { SeccionFichaComponent } from './seccion-ficha.component';

export const FICHA = [FichaDirective, CampoDirective, FichaAvisosComponent, FichaPieComponent, SeccionFichaComponent] as const;
