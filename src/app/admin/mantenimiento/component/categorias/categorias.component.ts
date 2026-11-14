import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  HostListener,
  OnInit,
  inject,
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

@Component({
  selector: 'app-categorias',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, CountUpDirective, RevealDirective],
  templateUrl: './categorias.component.html',
  styleUrl: './categorias.component.css',
})
export class CategoriasComponent implements OnInit {
  categorias: any[] = [];
  cargando = false;
  /** La última carga de la lista falló (solo para mostrar el estado de error en pantalla). */
  errorCarga = false;
  guardando = false;
  idDestacado: number | null = null;

  modelo: any = { nombre: '', descripcion: '', color: '#2563eb' };
  editandoId: number | null = null;
  /** Ficha lateral de alta y edición abierta. */
  panelAbierto = false;

  private readonly cdr = inject(ChangeDetectorRef);
  private readonly alerta = inject(AlertService);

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
      error: () => {
        this.cargando = false;
        this.errorCarga = true;
        this.cdr.markForCheck();
        this.ns.error('No se pudieron cargar las categorías');
      },
    });
  }

  /** Abre la ficha en blanco para un alta (solo con permiso de edición). */
  nuevo(): void {
    if (!this.puedeEditar) return;
    this.reiniciarModelo();
    this.abrirPanel();
  }

  /** Cierra la ficha y deja el formulario en blanco. */
  cancelar(): void {
    this.cerrarPanel();
  }

  /** Esc cierra la ficha, salvo que haya un diálogo (SweetAlert) abierto: ese se queda con la tecla. */
  @HostListener('document:keydown.escape')
  alPulsarEscape(): void {
    if (document.querySelector('.swal2-container')) return;
    this.cerrarPanel();
  }

  cerrarPanel(): void {
    if (!this.panelAbierto) return;
    this.panelAbierto = false;
    this.reiniciarModelo();
    this.cdr.markForCheck();
  }

  private reiniciarModelo(): void {
    this.editandoId = null;
    this.modelo = { nombre: '', descripcion: '', color: '#2563eb' };
  }

  private abrirPanel(): void {
    this.panelAbierto = true;
    this.cdr.markForCheck();
    setTimeout(() => document.getElementById('cat-nombre')?.focus(), 0);
  }

  guardar(): void {
    if (!this.puedeEditar || this.guardando) return;
    const nombre = this.modelo.nombre?.trim();
    if (!nombre) {
      this.ns.error('Nombre requerido');
      return;
    }

    const payload = {
      nombre,
      descripcion: this.modelo.descripcion?.trim() ?? '',
    };

    this.guardando = true;
    this.cdr.markForCheck();
    const esEdicion = !!this.editandoId;
    const enCurso = esEdicion
      ? this.gestion.actualizarCategoria(this.editandoId!, payload)
      : this.gestion.crearCategoria(payload);

    enCurso.subscribe({
      next: (categoria) => {
        this.guardando = false;

        const fila = {
          ...(categoria ?? {}),
          id_categoria: Number(categoria?.id_categoria ?? this.editandoId),
          nombre: categoria?.nombre ?? payload.nombre,
          descripcion: categoria?.descripcion ?? payload.descripcion,
        };

        if (!fila.id_categoria) {
          this.cdr.markForCheck();
          this.ns.error('No se recibió la categoría guardada');
          return;
        }

        // Igual que productos: se ve al toque y el form queda limpio / listo.
        this.reflejarEnLista(fila);
        this.destacar(fila.id_categoria);
        this.cancelar();
        this.catalogoTienda.invalidarCatalogos();
        this.productosAdmin.invalidarCatalogos();
        this.cdr.markForCheck();
        this.ns.success(esEdicion ? 'Categoría actualizada' : 'Categoría creada');
      },
      error: () => {
        this.guardando = false;
        this.cdr.markForCheck();
        this.ns.error(esEdicion ? 'Error al actualizar categoría' : 'Error al crear categoría');
      },
    });
  }

  /** Abre la ficha con los datos de la categoría (solo con permiso de edición). */
  editar(c: any): void {
    if (!this.puedeEditar) return;
    this.editandoId = c.id_categoria;
    this.modelo = {
      nombre: c.nombre,
      descripcion: c.descripcion,
      color: c.color?.trim() || '#2563eb',
    };
    this.abrirPanel();
  }

  async eliminar(id: number): Promise<void> {
    if (!this.puedeEditar) return;
    const nombre = this.categorias.find((c) => c.id_categoria === id)?.nombre;
    const ok = await this.alerta.confirm({
      title: nombre ? `¿Eliminar la categoría "${nombre}"?` : '¿Eliminar la categoría?',
      message: 'Esta acción no se puede deshacer.',
      confirmText: 'Sí, eliminar',
    });
    if (!ok.isConfirmed) return;
    this.gestion.eliminarCategoria(id).subscribe({
      next: () => {
        this.categorias = this.categorias.filter((c) => c.id_categoria !== id);
        if (this.editandoId === id) this.cancelar();
        this.catalogoTienda.invalidarCatalogos();
        this.productosAdmin.invalidarCatalogos();
        this.cdr.markForCheck();
        this.ns.success('Categoría eliminada');
      },
      error: () => {
        this.cdr.markForCheck();
        this.ns.error('Error al eliminar');
      },
    });
  }

  /** Inserta o reemplaza en la tabla sin recargar el listado. */
  private reflejarEnLista(categoria: any): void {
    const indice = this.categorias.findIndex(
      (c) => Number(c.id_categoria) === Number(categoria.id_categoria),
    );
    if (indice >= 0) {
      this.categorias[indice] = { ...this.categorias[indice], ...categoria };
      this.categorias = [...this.categorias];
    } else {
      this.categorias = [categoria, ...this.categorias];
    }
  }

  private destacar(id: number): void {
    this.idDestacado = id;
    setTimeout(() => {
      this.idDestacado = null;
      this.cdr.markForCheck();
    }, 2600);
  }
}
