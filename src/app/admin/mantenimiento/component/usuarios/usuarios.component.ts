import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  HostListener,
  OnInit,
  inject,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { GestionService } from '../../service/gestion.service';
import { BandaErrorComponent } from '../../../../shared/components/banda-error/banda-error.component';
import { NotificationService } from '../../../../shared/services/notification.service';
import { AlertService } from '../../../../shared/services/alert.service';
import { CountUpDirective } from '../../../../shared/ui/count-up.directive';
import { RevealDirective } from '../../../../shared/ui/reveal.directive';
import { mensajeDeError } from '../../../../shared/utils/errores-http.util';
import { FalloPantalla, describirFallo } from '../../../../shared/utils/fallo-servidor.util';
import { trasDescartar } from '../../../../shared/ficha';
import { ControlAdminService } from '../../../service/control-admin.service';
import { UsuarioLocalesFichaComponent } from './usuario-locales-ficha.component';
import { LocalAsignado, Sucursal, admiteLocales, asignacionesPorUsuario, leerSucursales, textoLocales } from './usuarios-locales.util';

/** Mínimo de la contraseña del panel: igual que la tienda (8). Solo se exige al crear o al cambiarla. */
export const CONTRASENA_MINIMA = 8;

@Component({
  selector: 'app-usuarios',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, CountUpDirective, RevealDirective, BandaErrorComponent, UsuarioLocalesFichaComponent],
  templateUrl: './usuarios.component.html',
  styleUrl: './usuarios.component.css',
})
export class UsuariosComponent implements OnInit {
  usuarios: any[] = [];
  cargando = false;
  /** La última carga de la lista falló: la página muestra la banda con «Reintentar» (app-banda-error). */
  errorCarga = false;
  /** Motivo de ese fallo, en español, para la banda. */
  motivoCarga = '';
  guardando = false;
  idDestacado: number | null = null;
  editando: any = null;
  /** Ficha lateral de alta y edición abierta. */
  panelAbierto = false;
  formulario = { nombre: '', email: '', password: '', id_rol: 0 as number, estado: true };
  roles: any[] = [];

  /* Usuarios por local (plan 8.5): null mientras se consulta. */
  localesDisponibles: boolean | null = null;
  falloLocales: FalloPantalla | null = null;
  sucursales: Sucursal[] = [];
  private locales = new Map<number, LocalAsignado[]>();
  /** Usuario cuya ficha de locales está abierta. */
  usuarioLocales: any = null;
  readonly admiteLocales = admiteLocales;
  private readonly fichaLocales = viewChild(UsuarioLocalesFichaComponent);

  private readonly cdr = inject(ChangeDetectorRef);
  private readonly apiControl = inject(ControlAdminService);

  constructor(
    private gestionService: GestionService,
    private ns: NotificationService,
    private alerta: AlertService,
  ) {}

  ngOnInit(): void {
    this.cargarTodo();
  }

  identificarUsuario(_i: number, u: any): number {
    return u.id_usuario;
  }

  get rolesEmpleado(): any[] {
    return (this.roles ?? []).filter((r) => !this.esRolCliente(r));
  }

  get totalActivos(): number {
    return this.usuarios.filter((u) => u.estado !== false).length;
  }

  cargarTodo(): void {
    this.cargarUsuarios();
    this.cargarRoles();
    this.cargarLocales();
  }

  /** Aparte de la lista: si falla o la función no existe, Usuarios sigue funcionando igual. */
  cargarLocales(): void {
    this.falloLocales = null;
    forkJoin([this.apiControl.sucursales(), this.apiControl.localesDeUsuarios()]).subscribe({
      next: ([sucursales, r]) => {
        const datos = r as { disponible?: boolean; asignaciones?: any[] } | null;
        this.sucursales = leerSucursales(sucursales);
        this.localesDisponibles = datos?.disponible === true;
        this.locales = asignacionesPorUsuario(datos?.asignaciones);
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.localesDisponibles = false;
        this.falloLocales = describirFallo(e?.status, mensajeDeError(e, ''), 'los locales de cada usuario');
        this.cdr.markForCheck();
      },
    });
  }

  localesDe(u: any): LocalAsignado[] {
    return this.locales.get(Number(u.id_usuario)) ?? [];
  }

  textoLocalesDe(u: any): string {
    return textoLocales(u.rol, this.localesDe(u));
  }

  abrirLocales(u: any): void {
    trasDescartar(this.fichaLocales()?.ficha(), () => {
      this.cerrarPanel();
      this.usuarioLocales = u;
      this.cdr.markForCheck();
    });
  }

  cerrarLocales(): void {
    this.usuarioLocales = null;
    this.cdr.markForCheck();
  }

  alGuardarLocales(r: { id_usuario: number; locales: LocalAsignado[] }): void {
    this.locales.set(r.id_usuario, r.locales);
    this.destacar(r.id_usuario);
    this.cerrarLocales();
  }

  /** Antes de abrir el alta o la edición: la ficha de locales se cierra (preguntando si tiene cambios). */
  private sinFichaDeLocales(accion: () => void): void {
    trasDescartar(this.fichaLocales()?.ficha(), () => {
      this.usuarioLocales = null;
      accion();
    });
  }

  cargarUsuarios(): void {
    this.cargando = true;
    this.errorCarga = false;
    this.cdr.markForCheck();
    this.gestionService.getUsuariosAdmin().subscribe({
      next: (data) => {
        this.usuarios = this.soloStaff(Array.isArray(data) ? data : []);
        this.cargando = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.gestionService.getUsuariosAdminAlt().subscribe({
          next: (data) => {
            this.usuarios = this.soloStaff(Array.isArray(data) ? data : []);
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
      },
    });
  }

  cargarRoles(): void {
    this.gestionService.getRoles().subscribe({
      next: (r) => {
        this.roles = Array.isArray(r) ? [...r] : [];
        this.asegurarRolPorDefecto();
        this.cdr.markForCheck();
      },
      error: () => {
        this.gestionService.getRolesAdmin().subscribe({
          next: (lista) => {
            this.roles = Array.isArray(lista) ? [...lista] : [];
            this.asegurarRolPorDefecto();
            this.cdr.markForCheck();
          },
          error: () => {
            this.roles = [];
            this.cdr.markForCheck();
          },
        });
      },
    });
  }

  /** Abre la ficha en blanco para un alta. */
  nuevo(): void {
    this.sinFichaDeLocales(() => {
      this.editando = null;
      this.limpiarFormulario();
      this.abrirPanel();
    });
  }

  editar(usuario: any): void {
    this.sinFichaDeLocales(() => this.abrirEdicion(usuario));
  }

  private abrirEdicion(usuario: any): void {
    this.editando = { ...usuario };
    const idRol =
      Number(usuario.id_rol) ||
      Number(
        this.rolesEmpleado.find(
          (r) => String(r.nombre).toLowerCase() === String(usuario.rol || '').toLowerCase(),
        )?.id_rol,
      ) ||
      0;

    this.formulario = {
      nombre: usuario.nombre ?? '',
      email: usuario.email ?? '',
      password: '',
      id_rol: idRol,
      estado: usuario.estado !== false,
    };
    this.asegurarRolPorDefecto();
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
    this.limpiarFormulario();
    this.cdr.markForCheck();
  }

  private abrirPanel(): void {
    this.panelAbierto = true;
    this.cdr.markForCheck();
    setTimeout(() => document.getElementById('usr-nombre')?.focus(), 0);
  }

  guardar(): void {
    if (this.guardando) return;
    const nombre = this.formulario.nombre?.trim();
    const email = this.formulario.email?.trim().toLowerCase();
    const password = this.formulario.password ?? '';
    const idRol = Number(this.formulario.id_rol);
    const rolElegido = this.rolesEmpleado.find((r) => Number(r.id_rol) === idRol);

    if (!nombre || !email) {
      this.ns.error('Complete nombre y correo');
      return;
    }
    if (!rolElegido) {
      this.ns.error('Seleccione un rol de la lista');
      return;
    }

    if (!this.editando) {
      if (!password || password.length < CONTRASENA_MINIMA) {
        this.ns.error(`La contraseña debe tener al menos ${CONTRASENA_MINIMA} caracteres`);
        return;
      }
      if (this.usuarios.some((u) => String(u.email || '').toLowerCase() === email)) {
        this.ns.error('Ese correo ya está en la lista. Use otro.');
        return;
      }

      this.guardando = true;
      this.cdr.markForCheck();
      this.gestionService.crearUsuarioAdmin({ nombre, email, password, id_rol: idRol }).subscribe({
        next: (respuesta) => {
          this.guardando = false;
          if (respuesta?.success === false) {
            this.cdr.markForCheck();
            this.ns.error(respuesta?.message || 'No se pudo crear el usuario');
            return;
          }
          const id = Number(respuesta?.id_usuario);
          if (!id) {
            this.cdr.markForCheck();
            this.ns.error('No se recibió el usuario creado');
            return;
          }
          this.reflejarEnLista({
            id_usuario: id,
            nombre: respuesta?.nombre ?? nombre,
            email: respuesta?.email ?? email,
            id_rol: idRol,
            rol: respuesta?.rol || rolElegido.nombre,
            estado: respuesta?.estado ?? true,
          });
          this.destacar(id);
          this.cancelar();
          this.cdr.markForCheck();
          this.ns.success('Usuario creado correctamente');
        },
        error: (err) => this.manejarErrorGuardar(err),
      });
      return;
    }

    if (password && password.length < CONTRASENA_MINIMA) {
      this.ns.error(`La contraseña debe tener al menos ${CONTRASENA_MINIMA} caracteres`);
      return;
    }

    const idUsuario = Number(this.editando.id_usuario);
    const payload: any = {
      id_usuario: idUsuario,
      nombre,
      email,
      id_rol: idRol,
      estado: this.formulario.estado,
    };
    if (password.trim()) payload.password = password.trim();

    this.guardando = true;
    this.cdr.markForCheck();
    this.gestionService.actualizarUsuarioAdmin(payload).subscribe({
      next: (respuesta) => {
        this.guardando = false;
        this.reflejarEnLista({
          id_usuario: idUsuario,
          nombre: respuesta?.nombre ?? nombre,
          email: respuesta?.email ?? email,
          id_rol: Number(respuesta?.id_rol ?? idRol),
          rol: respuesta?.rol || rolElegido.nombre,
          estado: respuesta?.estado ?? this.formulario.estado,
        });
        this.destacar(idUsuario);
        this.cancelar();
        this.cdr.markForCheck();
        this.ns.success('Usuario actualizado');
      },
      error: (err) => {
        if (err?.status === 404) {
          this.gestionService.cambiarRolAdmin(idUsuario, idRol).subscribe({
            next: (r) => {
              this.guardando = false;
              this.reflejarEnLista({
                ...this.editando,
                nombre,
                email,
                id_rol: idRol,
                rol: r?.rol || rolElegido.nombre,
                estado: this.formulario.estado,
              });
              this.destacar(idUsuario);
              this.cancelar();
              this.cdr.markForCheck();
              this.ns.success('Rol actualizado. Redeploy del backend para editar nombre/correo/clave.');
            },
            error: (e) => this.manejarErrorGuardar(e),
          });
          return;
        }
        this.manejarErrorGuardar(err);
      },
    });
  }

  async eliminar(usuario: any): Promise<void> {
    if (Number(usuario.id_usuario) === 1) {
      this.ns.error('No se puede eliminar al admin principal');
      return;
    }

    const ok = await this.alerta.confirmarPeligro({
      verbo: 'Eliminar',
      objeto: 'usuario',
      articulo: 'al',
      nombre: usuario.nombre || usuario.email,
      mensaje: 'Se quitará del sistema. Esta acción no se puede deshacer.',
    });
    if (!ok) return;

    this.gestionService.eliminarUsuarioAdmin(Number(usuario.id_usuario)).subscribe({
      next: () => {
        this.usuarios = this.usuarios.filter((u) => Number(u.id_usuario) !== Number(usuario.id_usuario));
        if (this.usuarioLocales && Number(this.usuarioLocales.id_usuario) === Number(usuario.id_usuario)) this.cerrarLocales();
        if (this.editando && Number(this.editando.id_usuario) === Number(usuario.id_usuario)) {
          this.cancelar();
        }
        this.cdr.markForCheck();
        this.ns.success('Usuario eliminado');
      },
      error: (err) => {
        this.cdr.markForCheck();
        const msg = err?.error?.message || 'No se pudo eliminar el usuario';
        this.ns.error(Array.isArray(msg) ? msg.join('. ') : msg);
      },
    });
  }

  private manejarErrorGuardar(err: any): void {
    this.guardando = false;
    this.cdr.markForCheck();
    const status = err?.status;
    const msg = err?.error?.message || 'No se pudo guardar el usuario';
    const texto = Array.isArray(msg) ? msg.join('. ') : msg;
    if (status === 409) {
      this.ns.error(texto || 'Ese correo ya está registrado. Use otro.');
      return;
    }
    this.ns.error(texto);
  }

  private esRolCliente(rol: any): boolean {
    const id = Number(rol?.id_rol ?? rol);
    const nombre = String(rol?.nombre || rol?.rol || '').trim().toLowerCase();
    return id === 5 || nombre === 'cliente';
  }

  /** Refuerzo: el API ya filtra; evita mostrar clientes si llega un listado viejo. */
  private soloStaff(lista: any[]): any[] {
    return lista.filter((u) => !this.esRolCliente(u));
  }

  private asegurarRolPorDefecto(): void {
    const actuales = this.rolesEmpleado;
    if (!actuales.length) {
      this.formulario.id_rol = 0;
      return;
    }
    const sigueValido = actuales.some((r) => Number(r.id_rol) === Number(this.formulario.id_rol));
    if (!sigueValido) {
      const vendedor = actuales.find((r) => String(r.nombre).toLowerCase() === 'vendedor');
      this.formulario.id_rol = Number((vendedor ?? actuales[0]).id_rol);
    }
  }

  private reflejarEnLista(usuario: any): void {
    if (this.esRolCliente(usuario)) return;
    const indice = this.usuarios.findIndex((u) => Number(u.id_usuario) === Number(usuario.id_usuario));
    if (indice >= 0) {
      this.usuarios[indice] = { ...this.usuarios[indice], ...usuario };
      this.usuarios = [...this.usuarios];
    } else {
      this.usuarios = [usuario, ...this.usuarios];
    }
  }

  private limpiarFormulario(): void {
    this.formulario = { nombre: '', email: '', password: '', id_rol: 0, estado: true };
    this.asegurarRolPorDefecto();
  }

  private destacar(id: number): void {
    this.idDestacado = id;
    setTimeout(() => {
      this.idDestacado = null;
      this.cdr.markForCheck();
    }, 2600);
  }
}
