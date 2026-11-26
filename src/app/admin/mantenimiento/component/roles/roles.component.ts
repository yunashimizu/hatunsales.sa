import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  HostListener,
  OnDestroy,
  OnInit,
  inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { esRolStaff } from '../../../../auth/roles.constants';
import { Subject, takeUntil } from 'rxjs';
import { BandaErrorComponent } from '../../../../shared/components/banda-error/banda-error.component';
import { AlertService } from '../../../../shared/services/alert.service';
import { CountUpDirective } from '../../../../shared/ui/count-up.directive';
import { RevealDirective } from '../../../../shared/ui/reveal.directive';
import { mensajeDeError } from '../../../service/api-base.service';
import { RolAdmin, RolesAdminCrudService } from '../../../service/roles-crud.service';

@Component({
  selector: 'app-roles',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, CountUpDirective, RevealDirective, BandaErrorComponent],
  templateUrl: './roles.component.html',
  styleUrl: './roles.component.css',
})
export class RolesComponent implements OnInit, OnDestroy {
  roles: RolAdmin[] = [];
  cargando = false;
  /** La última carga de la lista falló: la página muestra la banda con «Reintentar» (app-banda-error). */
  errorCarga = false;
  /** Motivo de ese fallo, en español, para la banda. */
  motivoCarga = '';
  guardando = false;
  editando: RolAdmin | null = null;
  nombre = '';
  /** Ficha lateral de alta y edición abierta. */
  panelAbierto = false;
  idDestacado: number | null = null;

  private readonly destruir$ = new Subject<void>();
  private readonly cdr = inject(ChangeDetectorRef);

  constructor(
    private readonly service: RolesAdminCrudService,
    private readonly alerta: AlertService,
  ) {}

  ngOnInit(): void {
    this.cargar();
  }

  ngOnDestroy(): void {
    this.destruir$.next();
    this.destruir$.complete();
  }

  identificarRol(_i: number, r: RolAdmin): number {
    return r.id_rol;
  }

  cargar(): void {
    this.cargando = true;
    this.errorCarga = false;
    this.cdr.markForCheck();
    this.service.listar().pipe(takeUntil(this.destruir$)).subscribe({
      next: (roles) => {
        this.roles = Array.isArray(roles) ? [...roles] : [];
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

  /** Abre la ficha en blanco para un alta. */
  nuevo(): void {
    this.editando = null;
    this.nombre = '';
    this.abrirPanel();
  }

  /** Abre la ficha con los datos del rol. */
  editar(rol: RolAdmin): void {
    this.editando = rol;
    this.nombre = rol.nombre;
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
    this.editando = null;
    this.nombre = '';
    this.cdr.markForCheck();
  }

  private abrirPanel(): void {
    this.panelAbierto = true;
    this.cdr.markForCheck();
    setTimeout(() => document.getElementById('rol-nombre')?.focus(), 0);
  }

  guardar(): void {
    if (this.guardando) return;
    const nombre = this.nombre.trim().toLowerCase();
    if (nombre.length < 2) {
      this.alerta.toast({ type: 'warning', title: 'Escriba un nombre de rol válido' });
      return;
    }

    this.guardando = true;
    this.cdr.markForCheck();
    const esEdicion = !!this.editando;
    const peticion = this.editando
      ? this.service.actualizar(this.editando.id_rol, nombre)
      : this.service.crear(nombre);

    peticion.pipe(takeUntil(this.destruir$)).subscribe({
      next: (rol) => {
        this.guardando = false;

        const fila: RolAdmin = {
          id_rol: Number(rol?.id_rol ?? this.editando?.id_rol),
          nombre: rol?.nombre ?? nombre,
          usuarios: rol?.usuarios ?? this.editando?.usuarios ?? 0,
          protegido: rol?.protegido ?? this.editando?.protegido ?? false,
        };

        if (!fila.id_rol) {
          this.cdr.markForCheck();
          this.alerta.error({ title: 'No se recibió el rol guardado' });
          return;
        }

        // Igual que productos: aparece al toque y el form queda limpio.
        this.reflejarEnLista(fila);
        this.destacar(fila.id_rol);
        this.cancelar();
        this.cdr.markForCheck();
        this.alerta.toast({
          type: 'success',
          title: esEdicion ? 'Rol actualizado' : 'Rol creado',
        });
      },
      error: (error) => {
        this.guardando = false;
        this.cdr.markForCheck();
        this.alerta.error({ title: 'No se pudo guardar', message: mensajeDeError(error) });
      },
    });
  }

  async eliminar(rol: RolAdmin): Promise<void> {
    if (rol.protegido) {
      this.alerta.toast({ type: 'warning', title: 'Este rol del sistema no se puede eliminar' });
      return;
    }

    const ok = await this.alerta.confirmarPeligro({
      verbo: 'Eliminar',
      objeto: 'rol',
      nombre: rol.nombre,
      mensaje: `ID ${rol.id_rol}. Solo si no tiene usuarios asignados.`,
    });
    if (!ok) return;

    this.service.eliminar(rol.id_rol).pipe(takeUntil(this.destruir$)).subscribe({
      next: () => {
        this.roles = this.roles.filter((r) => r.id_rol !== rol.id_rol);
        if (this.editando?.id_rol === rol.id_rol) this.cancelar();
        this.cdr.markForCheck();
        this.alerta.toast({ type: 'success', title: 'Rol eliminado' });
      },
      error: (error) => {
        this.cdr.markForCheck();
        this.alerta.error({ title: 'No se pudo eliminar', message: mensajeDeError(error) });
      },
    });
  }

  /** Inserta o reemplaza en la tabla sin recargar el listado. */
  private reflejarEnLista(rol: RolAdmin): void {
    const indice = this.roles.findIndex((r) => Number(r.id_rol) === Number(rol.id_rol));
    if (indice >= 0) {
      this.roles[indice] = { ...this.roles[indice], ...rol };
      this.roles = [...this.roles];
    } else {
      this.roles = [rol, ...this.roles];
    }
  }

  private destacar(id: number): void {
    this.idDestacado = id;
    setTimeout(() => {
      this.idDestacado = null;
      this.cdr.markForCheck();
    }, 2600);
  }

  destinoDe(rol: RolAdmin): string {
    if (esRolStaff(rol.id_rol, rol.nombre)) return 'Panel admin';
    if (Number(rol.id_rol) === 5 || (rol.nombre || '').toLowerCase() === 'cliente') return 'Store (cuenta)';
    return 'Store (por defecto)';
  }

  esPanel(rol: RolAdmin): boolean {
    return this.destinoDe(rol).startsWith('Panel');
  }

  get totalPanel(): number {
    return this.roles.filter((r) => this.esPanel(r)).length;
  }

  get totalStore(): number {
    return this.roles.filter((r) => !this.esPanel(r)).length;
  }
}
