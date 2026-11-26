import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  Input,
  OnInit,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterModule } from '@angular/router';
import { forkJoin, interval, of } from 'rxjs';
import { catchError, filter } from 'rxjs/operators';
import { AuthService, SesionUsuario } from '../../../auth/service/auth.service';
import { ComprobanteService } from '../../service/comprobante.service';
import { EventosPanelService } from '../../service/eventos-panel.service';
import { PedidoAdminService, ResumenPedidosWeb } from '../../service/pedido-admin.service';
import { InventarioAdminService } from '../../service/inventario-admin.service';

/** Cada cuánto se renueva el número de «Pedidos web» del menú. */
const PERIODO_PEDIDOS_MS = 60_000;
const ROLES_PEDIDOS_MENU = ['admin', 'superadmin', 'vendedor', 'caja'];

export interface ItemMenu {
  /** Texto del ítem (también lo usa la paleta de comandos). */
  etiqueta: string;
  /** Texto que muestra el menú lateral si debe ser distinto (p. ej. «Vender» en vez de «Ventas»). */
  etiquetaMenu?: string;
  ruta: string;
  icono: string;
  roles: string[];
  permisos?: string[];
  /** Clave de badge opcional (ej. cpe_atencion). */
  badgeKey?: string;
}

export interface SeccionMenu {
  titulo: string;
  items: ItemMenu[];
  /** Grupo suelto, siempre visible y sin rótulo (p. ej. «Inicio» arriba del todo). */
  sinRotulo?: boolean;
}

/** Mismas rutas/roles; agrupadas por tarea. Iconos Bootstrap Icons (ya cargados en el admin). */
export const SECCIONES_MENU: SeccionMenu[] = [
  {
    titulo: 'Inicio',
    sinRotulo: true,
    items: [
      {
        etiqueta: 'Dashboard',
        etiquetaMenu: 'Inicio',
        ruta: '/dashboard/home',
        icono: 'bi-house-door',
        roles: ['admin', 'superadmin', 'vendedor', 'caja', 'consulta'],
      },
    ],
  },
  {
    titulo: 'Hoy',
    items: [
      {
        etiqueta: 'Ventas',
        etiquetaMenu: 'Vender',
        ruta: '/dashboard/mantenimiento/ventas',
        icono: 'bi-receipt',
        roles: ['admin', 'superadmin', 'vendedor', 'caja'],
      },
      {
        etiqueta: 'Historial de ventas',
        ruta: '/dashboard/mantenimiento/ventas-historial',
        icono: 'bi-clock-history',
        roles: ['admin', 'superadmin', 'vendedor', 'caja'],
      },
      {
        etiqueta: 'Caja',
        ruta: '/dashboard/mantenimiento/caja-sesion',
        icono: 'bi-cash-stack',
        roles: ['admin', 'superadmin', 'vendedor', 'caja'],
      },
      {
        etiqueta: 'Arqueo de caja',
        ruta: '/dashboard/mantenimiento/arqueo-caja',
        icono: 'bi-calculator',
        roles: ['admin', 'superadmin', 'vendedor', 'caja'],
      },
      {
        etiqueta: 'Pedidos web',
        ruta: '/dashboard/mantenimiento/pedidos',
        icono: 'bi-bag-check',
        roles: ['admin', 'superadmin', 'vendedor', 'caja'],
        badgeKey: 'pedidos_web',
      },
      {
        etiqueta: 'Cotizaciones',
        ruta: '/dashboard/mantenimiento/cotizaciones',
        icono: 'bi-file-earmark-ruled',
        roles: ['admin', 'superadmin', 'vendedor', 'caja'],
      },
      {
        etiqueta: 'Documentos',
        ruta: '/dashboard/mantenimiento/doc',
        icono: 'bi-file-earmark-text',
        roles: ['admin', 'superadmin', 'vendedor', 'caja'],
        badgeKey: 'cpe_atencion',
      },
    ],
  },
  {
    titulo: 'Catálogo',
    items: [
      {
        etiqueta: 'Productos',
        ruta: '/dashboard/mantenimiento/productos',
        icono: 'bi-box-seam',
        roles: ['admin', 'superadmin', 'vendedor', 'consulta'],
      },
      {
        etiqueta: 'Categorías',
        ruta: '/dashboard/mantenimiento/categorias',
        icono: 'bi-tags',
        roles: ['admin', 'superadmin', 'vendedor', 'consulta'],
      },
      {
        etiqueta: 'Marcas',
        ruta: '/dashboard/mantenimiento/marcas',
        icono: 'bi-award',
        roles: ['admin', 'superadmin', 'vendedor', 'consulta'],
      },
    ],
  },
  {
    titulo: 'Inventario',
    items: [
      {
        etiqueta: 'Inventario',
        ruta: '/dashboard/mantenimiento/inventario',
        icono: 'bi-building',
        roles: ['admin', 'superadmin', 'vendedor'],
        badgeKey: 'stock_alerta',
      },
      {
        etiqueta: 'Stock',
        ruta: '/dashboard/mantenimiento/stock',
        icono: 'bi-layers',
        roles: ['admin', 'superadmin', 'vendedor', 'consulta'],
        badgeKey: 'stock_alerta',
      },
      {
        etiqueta: 'Almacén',
        ruta: '/dashboard/mantenimiento/almacen',
        icono: 'bi-houses',
        roles: ['admin', 'superadmin'],
      },
      {
        etiqueta: 'Proveedores',
        ruta: '/dashboard/mantenimiento/proveedores',
        icono: 'bi-truck',
        roles: ['admin', 'superadmin', 'vendedor'],
      },
      {
        etiqueta: 'Recepción',
        ruta: '/dashboard/mantenimiento/recepcion',
        icono: 'bi-clipboard-check',
        roles: ['admin', 'superadmin', 'vendedor'],
      },
    ],
  },
  {
    titulo: 'Clientes',
    items: [
      {
        etiqueta: 'Clientes',
        ruta: '/dashboard/mantenimiento/clientes',
        icono: 'bi-people',
        roles: ['admin', 'superadmin', 'vendedor', 'caja'],
      },
      {
        etiqueta: 'Cuentas por cobrar',
        ruta: '/dashboard/mantenimiento/cuentas-por-cobrar',
        icono: 'bi-wallet2',
        roles: ['admin', 'superadmin', 'caja', 'vendedor'],
      },
    ],
  },
  {
    titulo: 'SUNAT',
    items: [
      {
        etiqueta: 'Facturación SUNAT',
        ruta: '/dashboard/facturacion-sunat',
        icono: 'bi-file-earmark-check',
        roles: ['admin', 'superadmin'],
      },
      {
        etiqueta: 'Guías de remisión',
        ruta: '/dashboard/mantenimiento/guias-remision',
        icono: 'bi-truck',
        roles: ['admin', 'superadmin', 'vendedor', 'caja'],
      },
    ],
  },
  {
    titulo: 'Reportes',
    items: [
      {
        etiqueta: 'Reportes',
        ruta: '/dashboard/mantenimiento/reportes',
        icono: 'bi-bar-chart',
        roles: ['admin', 'superadmin', 'vendedor', 'caja'],
      },
    ],
  },
  {
    titulo: 'Ajustes',
    items: [
      {
        etiqueta: 'Usuarios',
        ruta: '/dashboard/mantenimiento/usuarios',
        icono: 'bi-person-gear',
        roles: ['admin', 'superadmin'],
      },
      {
        etiqueta: 'Roles',
        ruta: '/dashboard/mantenimiento/roles',
        icono: 'bi-shield-lock',
        roles: ['admin', 'superadmin'],
      },
      {
        etiqueta: 'Control',
        ruta: '/dashboard/mantenimiento/control',
        icono: 'bi-sliders',
        roles: ['admin', 'superadmin'],
      },
      {
        etiqueta: 'Actividad',
        ruta: '/dashboard/mantenimiento/actividad',
        icono: 'bi-activity',
        roles: ['admin', 'superadmin'],
      },
      {
        etiqueta: 'Estado del sistema',
        ruta: '/dashboard/mantenimiento/estado-sistema',
        icono: 'bi-heart-pulse',
        roles: ['admin', 'superadmin'],
      },
    ],
  },
];

/** Sin cambios de rutas: siempre al final y siempre visible (no accordion). */
export const CUENTA_MENU: ItemMenu[] = [
  {
    etiqueta: 'Mi perfil',
    ruta: '/dashboard/perfil',
    icono: 'bi-person',
    roles: ['admin', 'superadmin', 'vendedor', 'caja', 'consulta'],
  },
  {
    etiqueta: 'Configuración',
    ruta: '/dashboard/configuracion',
    icono: 'bi-gear',
    roles: ['admin', 'superadmin'],
  },
];

@Component({
  selector: 'app-sidebar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, RouterModule],
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.scss',
})
export class SidebarComponent implements OnInit {
  @Input() collapsed = false;

  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly comprobantes = inject(ComprobanteService);
  private readonly inventario = inject(InventarioAdminService);
  private readonly pedidos = inject(PedidoAdminService);
  private readonly eventos = inject(EventosPanelService);

  sesion: SesionUsuario = {
    idUsuario: 0,
    nombre: '',
    email: '',
    rolId: 0,
    rolNombre: '',
    permisos: [],
    iniciales: '?',
  };

  /** Contadores para badges del menú. */
  badges: Record<string, number> = {};

  /** Secciones abiertas (varias a la vez). */
  abiertas: Record<string, boolean> = {};

  /** Mismas rutas/roles; iconos Bootstrap Icons (ya cargados en el admin). */
  readonly secciones: SeccionMenu[] = SECCIONES_MENU;

  /** Sin cambios de rutas: siempre al final y siempre visible (no accordion). */
  readonly cuenta: ItemMenu[] = CUENTA_MENU;

  ngOnInit(): void {
    this.refrescar();
    this.abrirSeccionActiva(this.router.url);
    this.cargarBadges();

    this.auth.data$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.refrescar();
      this.abrirSeccionActiva(this.router.url);
      this.cargarBadges();
      this.cdr.markForCheck();
    });

    // El número de «Pedidos web» lo publica el servicio: lo recalcula la propia pantalla de pedidos
    // al cargar o al cambiar un estado, y aquí se renueva cada minuto (sin WebSocket).
    this.pedidos.resumen.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((r) => {
      this.aplicarPedidos(r);
      this.cdr.markForCheck();
    });
    interval(PERIODO_PEDIDOS_MS)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.cargarBadgePedidos());
    // Un pedido que cambia de estado o una venta cobrada: el número del menú se renueva al instante, sin esperar al minuto.
    this.eventos
      .de('pedido-cambio', 'venta-registrada')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.pedidos.invalidarResumen();
        this.cargarBadgePedidos();
      });

    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((e) => {
        this.abrirSeccionActiva(e.urlAfterRedirects);
        const u = e.urlAfterRedirects;
        if (
          u.includes('/mantenimiento/doc')
          || u.includes('/mantenimiento/stock')
          || u.includes('/mantenimiento/inventario')
          || u.includes('/mantenimiento/pedidos')
        ) {
          this.cargarBadges();
        }
        this.cdr.markForCheck();
      });
  }

  get etiquetaRol(): string {
    return this.auth.etiquetaRol(this.sesion.rolNombre);
  }

  visible(item: ItemMenu): boolean {
    return this.auth.puedeVer(item.roles, item.permisos ?? []);
  }

  /** Texto del ítem en el menú (puede diferir de la etiqueta que usa la paleta). */
  textoItem(item: ItemMenu): string {
    return item.etiquetaMenu ?? item.etiqueta;
  }

  seccionVisible(seccion: SeccionMenu): boolean {
    return seccion.items.some((i) => this.visible(i));
  }

  estaAbierta(titulo: string): boolean {
    return !!this.abiertas[titulo];
  }

  toggleSeccion(titulo: string): void {
    this.abiertas = { ...this.abiertas, [titulo]: !this.abiertas[titulo] };
  }

  badgeDe(item: ItemMenu): number {
    if (!item.badgeKey) return 0;
    return Number(this.badges[item.badgeKey] ?? 0) || 0;
  }

  /** Rojo si hay sin stock; ámbar si solo mínimos. CPE sigue rojo por defecto. */
  tonoBadge(item: ItemMenu): 'peligro' | 'aviso' | 'neutra' {
    if (item.badgeKey === 'stock_alerta') {
      return Number(this.badges['stock_sin'] ?? 0) > 0 ? 'peligro' : 'aviso';
    }
    if (item.badgeKey === 'cpe_atencion') return 'peligro';
    if (item.badgeKey === 'pedidos_web') return 'aviso';
    return 'neutra';
  }

  tituloBadge(item: ItemMenu): string {
    const n = this.badgeDe(item);
    if (item.badgeKey === 'stock_alerta') {
      const sin = Number(this.badges['stock_sin'] ?? 0);
      const bajo = Number(this.badges['stock_bajo'] ?? 0);
      return `Stock: ${sin} en cero · ${bajo} bajo mínimo (${n} alertas)`;
    }
    if (item.badgeKey === 'pedidos_web') {
      const pend = Number(this.badges['pedidos_pendientes'] ?? 0);
      const pag = Number(this.badges['pedidos_pagados'] ?? 0);
      return `Pedidos web: ${pend} por cobrar · ${pag} pagados por preparar`;
    }
    return `${n} por revisar`;
  }

  /** Abre la sección de la ruta actual (sin cerrar las que el usuario ya abrió). */
  private abrirSeccionActiva(url: string): void {
    const path = url.split('?')[0];
    const seccion = this.secciones.find((s) =>
      s.items.some((i) => this.visible(i) && (path === i.ruta || path.startsWith(i.ruta + '/'))),
    );
    if (seccion && !this.abiertas[seccion.titulo]) {
      this.abiertas = { ...this.abiertas, [seccion.titulo]: true };
    }
  }

  private aplicarPedidos(r: ResumenPedidosWeb | null): void {
    if (!r) return;
    this.badges = {
      ...this.badges,
      pedidos_pendientes: r.pendientes,
      pedidos_pagados: r.pagados,
      pedidos_web: r.total,
    };
  }

  /** Lee el resumen de pedidos web (el servicio lo publica y `aplicarPedidos` lo recibe). */
  private cargarBadgePedidos(): void {
    if (!this.sesion.idUsuario || !this.auth.puedeVer(ROLES_PEDIDOS_MENU)) return;
    this.pedidos
      .porPreparar()
      .pipe(catchError(() => of(null)))
      .subscribe();
  }

  private refrescar(): void {
    this.sesion = this.auth.getSesion();
  }

  private cargarBadges(): void {
    if (!this.sesion.idUsuario) return;
    this.cargarBadgePedidos();

    const veDocumentos = this.auth.puedeVer(['admin', 'superadmin', 'vendedor', 'caja']);
    const veStock = this.auth.puedeVer(['admin', 'superadmin', 'vendedor', 'consulta']);

    const cpe$ = veDocumentos
      ? this.comprobantes.monitorAtencion().pipe(catchError(() => of({ total: 0 })))
      : of({ total: 0 });

    const stock$ = veStock
      ? this.inventario.resumen().pipe(catchError(() => of({ sin_stock: 0, bajo_stock: 0 })))
      : of({ sin_stock: 0, bajo_stock: 0 });

    forkJoin({ cpe: cpe$, stock: stock$ }).subscribe({
      next: ({ cpe, stock }) => {
        const sin = Number((stock as { sin_stock?: number }).sin_stock ?? 0) || 0;
        const bajo = Number((stock as { bajo_stock?: number }).bajo_stock ?? 0) || 0;
        this.badges = {
          ...this.badges,
          cpe_atencion: Number((cpe as { total?: number }).total ?? 0) || 0,
          stock_sin: sin,
          stock_bajo: bajo,
          stock_alerta: sin + bajo,
        };
        this.cdr.markForCheck();
      },
      error: () => {
        this.badges = {
          ...this.badges,
          cpe_atencion: 0,
          stock_sin: 0,
          stock_bajo: 0,
          stock_alerta: 0,
        };
        this.cdr.markForCheck();
      },
    });
  }
}
