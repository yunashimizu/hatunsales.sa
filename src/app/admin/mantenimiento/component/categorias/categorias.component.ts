import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  OnDestroy,
  OnInit,
  inject,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../../../auth/service/auth.service';
import { GestionService } from '../../service/gestion.service';
import { AlertService } from '../../../../shared/services/alert.service';
import { NotificationService } from '../../../../shared/services/notification.service';
import { CatalogoService } from '../../../../store/service/catalogo.service';
import { ProductoAdminService } from '../../../service/producto-admin.service';
import { urlMedia } from '../../../../shared/utils/media-url.util';
import { CountUpDirective } from '../../../../shared/ui/count-up.directive';
import { RevealDirective } from '../../../../shared/ui/reveal.directive';
import { BandaErrorComponent } from '../../../../shared/components/banda-error/banda-error.component';
import { FICHA, FichaDirective, despedirFila, mostrarFila, trasDescartar } from '../../../../shared/ficha';
import { obligatorio } from '../../../../shared/utils/campo-errores.util';
import { avisoCreado, modeloParaOtro } from '../../../../shared/utils/crear-otro.util';
import { mensajeDeError } from '../../../../shared/utils/errores-http.util';
import { Resaltado, quitarFila, reflejarFila, selectorFila } from '../../../../shared/utils/reflejo-lista.util';

/** Ficha en blanco. El color solo pinta la tarjeta de esta lista (no se envía); «Crear otro» lo conserva. */
const CATEGORIA_VACIA = { nombre: '', descripcion: '', color: '#b8975a' };

@Component({
  selector: 'app-categorias',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, CountUpDirective, RevealDirective, FICHA, BandaErrorComponent],
  templateUrl: './categorias.component.html',
  styleUrl: './categorias.component.css',
})
export class CategoriasComponent implements OnInit, OnDestroy {
  categorias: any[] = [];
  cargando = false;
  /** La última carga de la lista falló (solo para mostrar el estado de error en pantalla). */
  errorCarga = false;
  /** Motivo de ese fallo, en español, para la banda con «Reintentar» (app-banda-error). */
  motivoCarga = '';
  modelo: any = { ...CATEGORIA_VACIA };
  /** Reglas del campo Nombre (error junto al campo, ver appCampo). */
  readonly reglasNombre = [obligatorio('Ingrese el nombre de la categoría.')];
  editandoId: number | null = null;
  /** Ficha lateral de alta y edición abierta. */
  panelAbierto = false;

  private readonly cdr = inject(ChangeDetectorRef);
  private readonly alerta = inject(AlertService);
  /** La ficha abierta (foco, Esc, guardia de cambios, errores y guardado). */
  readonly ficha = viewChild(FichaDirective);
  /** Fila resaltada en oro tras guardar. */
  readonly resaltado = new Resaltado(() => this.cdr.markForCheck());

  constructor(
    private gestion: GestionService,
    private ns: NotificationService,
    private catalogoTienda: CatalogoService,
    private readonly auth: AuthService,
    private readonly productosAdmin: ProductoAdminService,
  ) {}

  get puedeEditar(): boolean {
    return this.auth.puedeEditarCatalogo();
  }

  ngOnInit(): void {
    this.cargar();
  }

  ngOnDestroy(): void {
    this.resaltado.destruir();
  }

  identificarCategoria(_i: number, c: any): number {
    return c.id_categoria;
  }

  /** Categorías que no están marcadas como inactivas. */
  get totalActivas(): number {
    return this.categorias.filter((c) => c.activo !== false).length;
  }

  get totalSinDescripcion(): number {
    return this.categorias.filter((c) => !String(c.descripcion ?? '').trim()).length;
  }

  /** Icono de la categoría que se edita (para la vista previa del formulario). */
  get iconoVista(): string {
    const c = this.categorias.find((x) => x.id_categoria === this.editandoId);
    return c?.icono || 'bi-tag';
  }

  urlDe(ruta?: string | null): string {
    return urlMedia(ruta);
  }

  cargar(): void {
    this.cargando = true;
    this.errorCarga = false;
    this.cdr.markForCheck();
    this.gestion.getCategorias().subscribe({
      next: (r) => {
        this.categorias = Array.isArray(r) ? [...r] : [];
        this.cargando = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.cargando = false;
        this.errorCarga = true;
        this.motivoCarga = mensajeDeError(error, 'Revise la conexión e intente de nuevo.');
        this.cdr.markForCheck();
      },
    });
  }

  /** Abre la ficha en blanco para un alta (solo con permiso de edición). */
  nuevo(): void {
    if (!this.puedeEditar) return;
    trasDescartar(this.ficha(), () => {
      this.reiniciarModelo();
      this.abrirPanel();
    });
  }

  /** Velo o ✕: la ficha pregunta si hay cambios sin guardar (Esc lo atiende la propia ficha). */
  cancelar(): void {
    const ficha = this.ficha();
    if (ficha) void ficha.pedirCierre();
    else this.cerrarPanel();
  }

  cerrarPanel(): void {
    if (!this.panelAbierto) return;
    this.panelAbierto = false;
    this.reiniciarModelo();
    this.cdr.markForCheck();
  }

  private reiniciarModelo(): void {
    this.editandoId = null;
    this.modelo = { ...CATEGORIA_VACIA };
  }

  /** El foco inicial, la trampa de foco y Esc los pone la ficha (appFicha). */
  private abrirPanel(): void {
    this.panelAbierto = true;
    this.cdr.markForCheck();
  }

  /** Enter o «Crear categoría»: valida junto a cada campo y, si todo está bien, guarda sin recargar la lista. */
  guardar(): void {
    const ficha = this.ficha();
    if (!this.puedeEditar || !ficha || !ficha.validar()) return;
    const payload = {
      nombre: String(this.modelo.nombre ?? '').trim(),
      descripcion: this.modelo.descripcion?.trim() ?? '',
    };
    const idEdicion: number | null = this.editandoId;

    ficha.enviar(
      () => (idEdicion ? this.gestion.actualizarCategoria(idEdicion, payload) : this.gestion.crearCategoria(payload)),
      {
        motivo: (error) => mensajeDeError(error, 'Intente de nuevo en unos segundos.'),
        exito: (categoria: any) => {
          const fila = {
            ...(categoria ?? {}),
            id_categoria: Number(categoria?.id_categoria ?? idEdicion),
            nombre: categoria?.nombre ?? payload.nombre,
            descripcion: categoria?.descripcion ?? payload.descripcion,
          };
          if (!fila.id_categoria) {
            this.ns.error('El servidor no devolvió la categoría guardada. Actualice la lista para verla.');
            this.cerrarPanel();
            this.cdr.markForCheck();
            return;
          }
          this.categorias = reflejarFila(this.categorias, fila, (c) => c.id_categoria).lista;
          this.resaltado.marcar(fila.id_categoria);
          this.catalogoTienda.invalidarCatalogos();
          this.productosAdmin.invalidarCatalogos();

          if (!idEdicion && ficha.crearOtro()) {
            this.modelo = modeloParaOtro(this.modelo, CATEGORIA_VACIA, ['color']);
            ficha.avisarCreado(avisoCreado(fila.nombre, 'la siguiente categoría'));
            mostrarFila(selectorFila(fila.id_categoria));
          } else {
            if (!idEdicion) ficha.cerrarEnFila(selectorFila(fila.id_categoria));
            this.cerrarPanel();
            this.ns.success(idEdicion ? 'Categoría actualizada' : 'Categoría creada');
          }
          this.cdr.markForCheck();
        },
      },
    );
  }

  /** Abre la ficha con los datos de la categoría (solo con permiso de edición). */
  editar(c: any): void {
    if (!this.puedeEditar) return;
    trasDescartar(this.ficha(), () => {
      this.editandoId = c.id_categoria;
      this.modelo = {
        nombre: c.nombre ?? '',
        descripcion: c.descripcion ?? '',
        color: c.color?.trim() || CATEGORIA_VACIA.color,
      };
      this.abrirPanel();
    });
  }

  async eliminar(id: number): Promise<void> {
    if (!this.puedeEditar) return;
    const nombre = this.categorias.find((c) => c.id_categoria === id)?.nombre;
    const ok = await this.alerta.confirmarPeligro({
      verbo: 'Eliminar',
      objeto: 'categoría',
      articulo: 'la',
      nombre: nombre ?? '',
      mensaje: 'Esta acción no se puede deshacer.',
    });
    if (!ok) return;
    this.gestion.eliminarCategoria(id).subscribe({
      next: () => {
        despedirFila(selectorFila(id));
        this.categorias = quitarFila(this.categorias, id, (c) => c.id_categoria);
        if (this.editandoId === id) this.cerrarPanel();
        this.catalogoTienda.invalidarCatalogos();
        this.productosAdmin.invalidarCatalogos();
        this.cdr.markForCheck();
        this.ns.success('Categoría eliminada');
      },
      error: () => {
        this.cdr.markForCheck();
        this.ns.error('No se pudo eliminar la categoría. Intente de nuevo.');
      },
    });
  }
}
