import { CommonModule, DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  Output,
  PLATFORM_ID,
  SimpleChanges,
  ViewChild,
  inject,
} from '@angular/core';
import {
  ESCALA_DOBLE_TOQUE,
  Direccion,
  Medidas,
  Punto,
  VISTA_INICIAL,
  Vista,
  direccionDeslizamiento,
  distancia,
  indiceVecino,
  limitarDesplazamiento,
  limitarEscala,
  puntoMedio,
  tamanoContenido,
  zoomEnPunto,
} from '../../utils/zoom-imagen.util';

/** Un toque que se mueve menos de esto (px) y dura menos de TOQUE_MS cuenta como «toque», no como arrastre. */
const TOQUE_DISTANCIA_PX = 8;
const TOQUE_MS = 350;
/** Dos toques seguidos más cerca que esto (ms y px) son un doble toque. */
const DOBLE_TOQUE_MS = 320;
const DOBLE_TOQUE_PX = 40;
const PASO_ZOOM_BOTON = 1.5;
/** Una foto chica no se estira más de esto sobre su tamaño real: pasado ese punto solo se vería borrosa. */
const AMPLIACION_MAXIMA = 2;

/**
 * Visor de fotos a pantalla completa, para la tienda y el panel.
 *
 * - Pasar de foto: deslizar con el dedo, flechas del teclado o botones; da la vuelta al llegar al final.
 * - Ampliar: pellizco, rueda del mouse, doble toque / doble clic o botones +/−; una foto ampliada se arrastra.
 * - Tira de miniaturas, pie de foto, contador y pantalla completa (donde el navegador la permite).
 * - Cerrar: X, Escape o tocar fuera de la foto. Al cerrar el foco vuelve a donde estaba.
 *
 * Los gestos escriben el `transform` directo en el DOM y fuera de Angular: durante un arrastre no se
 * revisa ningún componente (60 cambios por segundo con el árbol entero serían un tirón en celulares).
 * La matemática vive en `zoom-imagen.util.ts`, que se prueba aparte.
 */
@Component({
  selector: 'app-visor-imagen',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  templateUrl: './visor-imagen.component.html',
  styleUrl: './visor-imagen.component.css',
})
export class VisorImagenComponent implements OnChanges, OnDestroy {
  /** Una sola URL (compatibilidad). */
  @Input() url: string | null = null;
  /** Galería completa; si hay más de una, muestra navegación. */
  @Input() urls: string[] = [];
  @Input() indice = 0;
  @Input() alt = '';
  /** Versiones chicas para la tira, en el mismo orden que `urls`. Sin ellas se usan las mismas fotos. */
  @Input() miniaturas: string[] = [];
  /** Texto de cada foto («vista lateral»), en el mismo orden que `urls`. */
  @Input() pies: string[] = [];
  @Output() readonly cerrar = new EventEmitter<void>();
  @Output() readonly indiceChange = new EventEmitter<number>();

  indiceActual = 0;
  /** Foto actual cargada; mientras no, se muestra la rueda. */
  cargada = false;
  fallo = false;
  pantallaCompleta = false;
  /** true si la foto está ampliada (habilita «restablecer» y cambia el cursor). */
  ampliada = false;
  /** Foto que se pinta; es un arreglo de una sola URL para que Angular recree la imagen y reinicie la animación. */
  fotoVisible: string[] = [];
  entrada: Direccion | null = null;

  private readonly cdr = inject(ChangeDetectorRef);
  private readonly zona = inject(NgZone);
  private readonly doc = inject(DOCUMENT);
  private readonly navegador = isPlatformBrowser(inject(PLATFORM_ID));

  private escenario: HTMLElement | null = null;
  private foto: HTMLImageElement | null = null;
  private dialogo: HTMLElement | null = null;
  private vista: Vista = { ...VISTA_INICIAL };
  private readonly yaCargadas = new Set<string>();
  private focoPrevio: HTMLElement | null = null;
  private desbordePrevio: string | null = null;
  private abierto = false;

  // Estado del gesto en curso
  private readonly punteros = new Map<number, Punto>();
  private modo: 'ninguno' | 'arrastre' | 'deslizar' | 'pellizco' = 'ninguno';
  private inicio = { x: 0, y: 0, t: 0 };
  private vistaInicio: Vista = { ...VISTA_INICIAL };
  private distanciaInicio = 1;
  private medioInicio: Punto = { x: 0, y: 0 };
  private ultimoToque = { t: 0, x: 0, y: 0 };
  private desplazamientoHorizontal = 0;

  private readonly alMoverBind = (e: PointerEvent) => this.alMover(e);
  private readonly alSoltarBind = (e: PointerEvent) => this.alSoltar(e);
  private readonly alPresionarBind = (e: PointerEvent) => this.alPresionar(e);
  private readonly alRodarBind = (e: WheelEvent) => this.alRodar(e);
  private readonly alCambiarPantallaCompletaBind = () => this.sincronizarPantallaCompleta();
  private readonly alTeclearBind = (e: KeyboardEvent) => this.alTeclear(e);

  @ViewChild('escenario')
  set escenarioRef(ref: ElementRef<HTMLElement> | undefined) {
    this.soltarEscenario();
    this.escenario = ref?.nativeElement ?? null;
    if (this.escenario) this.conectarEscenario(this.escenario);
  }

  @ViewChild('foto')
  set fotoRef(ref: ElementRef<HTMLImageElement> | undefined) {
    this.foto = ref?.nativeElement ?? null;
  }

  @ViewChild('dialogo')
  set dialogoRef(ref: ElementRef<HTMLElement> | undefined) {
    this.dialogo = ref?.nativeElement ?? null;
  }

  // ------------------------------------------------------------------ datos

  get lista(): string[] {
    if (this.urls?.length) return this.urls.filter(Boolean);
    return this.url ? [this.url] : [];
  }

  get urlActiva(): string | null {
    return this.lista[this.indiceActual] || this.url || null;
  }

  get tieneVarias(): boolean {
    return this.lista.length > 1;
  }

  get pieActual(): string {
    return (this.pies?.[this.indiceActual] ?? '').trim();
  }

  get textoAlt(): string {
    return this.pieActual || this.alt || 'Imagen';
  }

  get etiquetaDialogo(): string {
    return this.alt ? `Fotos de ${this.alt}` : 'Vista de imagen';
  }

  /** Miniatura de la posición `i` (o la misma foto si no se dieron miniaturas). */
  miniaturaDe(i: number): string {
    return this.miniaturas?.[i] || this.lista[i];
  }

  get puedePantallaCompleta(): boolean {
    return this.navegador && !!this.doc.fullscreenEnabled;
  }

  porUrl = (_: number, url: string): string => url;

  // --------------------------------------------------------------- ciclo de vida

  ngOnChanges(cambios: SimpleChanges): void {
    if (cambios['indice'] || cambios['urls'] || cambios['url']) {
      this.indiceActual = Math.max(0, Number(this.indice) || 0);
      if (this.lista.length && this.indiceActual >= this.lista.length) this.indiceActual = 0;
      this.mostrarActual(null);
    }

    const ahoraAbierto = !!this.urlActiva;
    if (ahoraAbierto && !this.abierto) this.alAbrir();
    if (!ahoraAbierto && this.abierto) this.alCerrar();
    this.abierto = ahoraAbierto;
  }

  ngOnDestroy(): void {
    this.soltarEscenario();
    if (this.abierto) this.alCerrar();
  }

  private alAbrir(): void {
    if (!this.navegador) return;
    this.focoPrevio = this.doc.activeElement as HTMLElement | null;
    this.desbordePrevio = this.doc.documentElement.style.overflow;
    this.doc.documentElement.style.overflow = 'hidden'; // el fondo no se desplaza detrás del visor
    this.doc.addEventListener('fullscreenchange', this.alCambiarPantallaCompletaBind);
    this.zona.runOutsideAngular(() => this.doc.addEventListener('keydown', this.alTeclearBind));
    // Espera a que el diálogo exista en el DOM para darle el foco.
    setTimeout(() => this.dialogo?.focus({ preventScroll: true }));
  }

  private alCerrar(): void {
    if (!this.navegador) return;
    this.doc.documentElement.style.overflow = this.desbordePrevio ?? '';
    this.doc.removeEventListener('fullscreenchange', this.alCambiarPantallaCompletaBind);
    this.doc.removeEventListener('keydown', this.alTeclearBind);
    if (this.doc.fullscreenElement) void this.doc.exitFullscreen?.().catch(() => undefined);
    this.pantallaCompleta = false;
    this.restablecer(false);
    this.focoPrevio?.focus?.({ preventScroll: true });
    this.focoPrevio = null;
  }

  // ------------------------------------------------------------ navegación

  anterior(): void {
    this.navegar('anterior');
  }

  siguiente(): void {
    this.navegar('siguiente');
  }

  irA(indice: number): void {
    if (indice === this.indiceActual || indice < 0 || indice >= this.lista.length) return;
    this.cambiarA(indice, indice > this.indiceActual ? 'siguiente' : 'anterior');
  }

  private navegar(direccion: Direccion): void {
    if (!this.tieneVarias) return;
    this.cambiarA(indiceVecino(this.indiceActual, this.lista.length, direccion), direccion);
  }

  private cambiarA(indice: number, direccion: Direccion): void {
    this.indiceActual = indice;
    this.restablecer(false);
    this.mostrarActual(direccion);
    this.indiceChange.emit(this.indiceActual);
    this.cdr.markForCheck();
  }

  /** Prepara la foto actual: estado de carga, animación de entrada y precarga de las vecinas. */
  private mostrarActual(direccion: Direccion | null): void {
    const url = this.urlActiva;
    this.entrada = direccion;
    this.fotoVisible = url ? [url] : [];
    this.fallo = false;
    this.cargada = !!url && this.yaCargadas.has(url);
    this.precargarVecinas();
    this.centrarMiniatura();
    this.cdr.markForCheck();
  }

  private precargarVecinas(): void {
    if (!this.navegador || !this.tieneVarias) return;
    for (const direccion of ['siguiente', 'anterior'] as const) {
      const url = this.lista[indiceVecino(this.indiceActual, this.lista.length, direccion)];
      if (!url || this.yaCargadas.has(url)) continue;
      const imagen = new Image();
      imagen.onload = () => this.yaCargadas.add(url);
      imagen.src = url;
    }
  }

  private centrarMiniatura(): void {
    if (!this.navegador) return;
    setTimeout(() => {
      this.dialogo
        ?.querySelector<HTMLElement>('.visor__mini--activa')
        ?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    });
  }

  /** Con la foto enmarcada queda fondo a los lados: tocarlo (y solo él) cierra el visor. */
  alClicFondo(evento: MouseEvent): void {
    if (evento.target === evento.currentTarget) this.cerrar.emit();
  }

  /**
   * Al cargar se lee el tamaño REAL de la foto y la caja se encuadra a su proporción: se ve entera, sin
   * franjas vacías ni recortes, y una foto chica no se estira hasta quedar borrosa (ver `.visor__img`).
   */
  alCargar(evento?: Event): void {
    const foto = (evento?.target as HTMLImageElement | null) ?? this.foto;
    if (foto && foto.naturalWidth > 0 && foto.naturalHeight > 0) {
      foto.style.setProperty('--visor-proporcion', String(foto.naturalWidth / foto.naturalHeight));
      foto.style.setProperty('--visor-natural', `${foto.naturalWidth * AMPLIACION_MAXIMA}px`);
    }
    const url = this.urlActiva;
    if (url) this.yaCargadas.add(url);
    this.cargada = true;
    this.fallo = false;
    this.cdr.markForCheck();
  }

  alFallar(): void {
    this.fallo = true;
    this.cargada = true;
    this.cdr.markForCheck();
  }

  // --------------------------------------------------------------- teclado

  private alTeclear(evento: KeyboardEvent): void {
    if (!this.urlActiva || evento.ctrlKey || evento.metaKey || evento.altKey) return;

    const accion = this.accionDeTecla(evento);
    if (!accion) return;
    // Solo las teclas del visor vuelven a Angular; el resto de la página no se entera.
    this.zona.run(accion);
  }

  private accionDeTecla(evento: KeyboardEvent): (() => void) | null {
    const consumir = (accion: () => void) => () => { evento.preventDefault(); accion(); };

    switch (evento.key) {
      case 'Escape': return consumir(() => this.cerrar.emit());
      case 'ArrowLeft': return this.tieneVarias ? consumir(() => this.anterior()) : null;
      case 'ArrowRight': return this.tieneVarias ? consumir(() => this.siguiente()) : null;
      case '+':
      case '=': return consumir(() => this.acercar());
      case '-': return consumir(() => this.alejar());
      case '0': return consumir(() => this.restablecer(true));
      case 'Tab': return () => this.mantenerFoco(evento);
      default: return null;
    }
  }

  /** El Tab da la vuelta dentro del visor: el foco no se escapa a la página de atrás. */
  private mantenerFoco(evento: KeyboardEvent): void {
    const enfocables = Array.from(
      this.dialogo?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? [],
    );
    if (!enfocables.length) return;
    const primero = enfocables[0];
    const ultimo = enfocables[enfocables.length - 1];
    const activo = this.doc.activeElement;

    if (evento.shiftKey && (activo === primero || activo === this.dialogo)) {
      evento.preventDefault();
      ultimo.focus();
    } else if (!evento.shiftKey && activo === ultimo) {
      evento.preventDefault();
      primero.focus();
    }
  }

  // ------------------------------------------------------------------ zoom

  acercar(): void {
    this.cambiarEscala(this.vista.escala * PASO_ZOOM_BOTON, { x: 0, y: 0 });
  }

  alejar(): void {
    this.cambiarEscala(this.vista.escala / PASO_ZOOM_BOTON, { x: 0, y: 0 });
  }

  restablecer(animada: boolean): void {
    this.vista = { ...VISTA_INICIAL };
    this.aplicar(animada);
  }

  private cambiarEscala(escala: number, punto: Punto): void {
    const siguiente = limitarEscala(escala);
    this.vista = siguiente <= 1.02
      ? { ...VISTA_INICIAL }
      : this.acotar(zoomEnPunto(this.vista, siguiente, punto));
    this.aplicar(true);
  }

  private alternarZoomEn(punto: Punto): void {
    if (this.vista.escala > 1.05) {
      this.restablecer(true);
    } else {
      this.vista = this.acotar(zoomEnPunto(VISTA_INICIAL, ESCALA_DOBLE_TOQUE, punto));
      this.aplicar(true);
    }
  }

  /** Mantiene la foto dentro del escenario (sin dejar ver el fondo al arrastrar). */
  private acotar(vista: Vista): Vista {
    const caja = this.medidasEscenario();
    if (!caja) return vista;
    return limitarDesplazamiento(vista, caja, this.medidasContenido(caja));
  }

  private medidasEscenario(): Medidas | null {
    if (!this.escenario) return null;
    const r = this.escenario.getBoundingClientRect();
    return { ancho: r.width, alto: r.height };
  }

  /**
   * Caja que ocupa la foto en pantalla sin zoom. La foto ya se dibuja encuadrada a su proporción, así que
   * se mide tal cual (`offsetWidth/Height` ignoran el transform). Si aún no hay medidas (foto sin cargar,
   * pruebas sin diseño) se calcula con `tamanoContenido`.
   */
  private medidasContenido(caja: Medidas): Medidas {
    const real = { ancho: this.foto?.offsetWidth ?? 0, alto: this.foto?.offsetHeight ?? 0 };
    if (real.ancho > 0 && real.alto > 0) return real;
    return tamanoContenido(caja, {
      ancho: this.foto?.naturalWidth ?? 0,
      alto: this.foto?.naturalHeight ?? 0,
    });
  }

  /** Escribe el transform directo (sin pasar por Angular). `animada` suaviza saltos como el doble toque. */
  private aplicar(animada: boolean): void {
    const { escala, x, y } = this.vista;
    const foto = this.foto;
    if (foto) {
      foto.classList.toggle('visor__img--animada', animada);
      foto.style.transform = escala === 1 && x === 0 && y === 0
        ? ''
        : `translate3d(${x}px, ${y}px, 0) scale(${escala})`;
    }
    const ampliada = escala > 1.01;
    this.escenario?.classList.toggle('visor__escenario--ampliada', ampliada);
    // Solo cuando cambia: durante un arrastre esto no debe revisar ningún componente.
    if (ampliada !== this.ampliada) {
      this.ampliada = ampliada;
      this.zona.run(() => this.cdr.markForCheck());
    }
  }

  // ---------------------------------------------------------- pantalla completa

  alternarPantallaCompleta(): void {
    if (this.doc.fullscreenElement) {
      void this.doc.exitFullscreen?.().catch(() => undefined);
    } else {
      void this.dialogo?.requestFullscreen?.().catch(() => undefined);
    }
  }

  private sincronizarPantallaCompleta(): void {
    this.pantallaCompleta = !!this.doc.fullscreenElement;
    this.cdr.markForCheck();
  }

  // ---------------------------------------------------------------- gestos

  private conectarEscenario(el: HTMLElement): void {
    if (!this.navegador) return;
    this.zona.runOutsideAngular(() => {
      el.addEventListener('pointerdown', this.alPresionarBind);
      el.addEventListener('pointermove', this.alMoverBind);
      el.addEventListener('pointerup', this.alSoltarBind);
      el.addEventListener('pointercancel', this.alSoltarBind);
      el.addEventListener('wheel', this.alRodarBind, { passive: false });
    });
  }

  private soltarEscenario(): void {
    const el = this.escenario;
    if (!el) return;
    el.removeEventListener('pointerdown', this.alPresionarBind);
    el.removeEventListener('pointermove', this.alMoverBind);
    el.removeEventListener('pointerup', this.alSoltarBind);
    el.removeEventListener('pointercancel', this.alSoltarBind);
    el.removeEventListener('wheel', this.alRodarBind);
    this.punteros.clear();
    this.modo = 'ninguno';
    this.escenario = null;
  }

  /** Punto del evento medido desde el CENTRO del escenario (como espera la matemática del zoom). */
  private desdeCentro(x: number, y: number): Punto {
    const r = this.escenario!.getBoundingClientRect();
    return { x: x - (r.left + r.width / 2), y: y - (r.top + r.height / 2) };
  }

  private alPresionar(e: PointerEvent): void {
    if ((e.target as Element).closest('button')) return; // flechas y controles tienen su propio clic
    this.escenario?.setPointerCapture?.(e.pointerId);
    this.punteros.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.foto?.classList.remove('visor__img--animada');

    if (this.punteros.size === 1) {
      this.inicio = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      this.vistaInicio = { ...this.vista };
      this.desplazamientoHorizontal = 0;
      this.modo = this.vista.escala > 1.01 ? 'arrastre' : 'deslizar';
      this.escenario?.classList.add('visor__escenario--agarrada');
    } else if (this.punteros.size === 2) {
      const [a, b] = [...this.punteros.values()];
      this.modo = 'pellizco';
      this.distanciaInicio = Math.max(1, distancia(a, b));
      this.vistaInicio = { ...this.vista };
      const medio = puntoMedio(a, b);
      this.medioInicio = this.desdeCentro(medio.x, medio.y);
    }
  }

  private alMover(e: PointerEvent): void {
    if (!this.punteros.has(e.pointerId)) return;
    this.punteros.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.modo === 'arrastre') {
      this.vista = this.acotar({
        escala: this.vista.escala,
        x: this.vistaInicio.x + (e.clientX - this.inicio.x),
        y: this.vistaInicio.y + (e.clientY - this.inicio.y),
      });
      this.aplicar(false);
    } else if (this.modo === 'deslizar') {
      const dx = e.clientX - this.inicio.x;
      // Con una sola foto no hay a dónde pasar: el arrastre ofrece resistencia y vuelve.
      this.desplazamientoHorizontal = this.tieneVarias ? dx : dx * 0.25;
      if (this.foto) this.foto.style.transform = `translate3d(${this.desplazamientoHorizontal}px, 0, 0)`;
    } else if (this.modo === 'pellizco' && this.punteros.size >= 2) {
      const [a, b] = [...this.punteros.values()];
      const medio = puntoMedio(a, b);
      const medioCentro = this.desdeCentro(medio.x, medio.y);
      const razon = distancia(a, b) / this.distanciaInicio;
      const ampliada = zoomEnPunto(this.vistaInicio, this.vistaInicio.escala * razon, this.medioInicio);
      // Además de ampliar, los dos dedos pueden mover la foto.
      this.vista = this.acotar({
        escala: ampliada.escala,
        x: ampliada.x + (medioCentro.x - this.medioInicio.x),
        y: ampliada.y + (medioCentro.y - this.medioInicio.y),
      });
      this.aplicar(false);
    }
  }

  private alSoltar(e: PointerEvent): void {
    if (!this.punteros.has(e.pointerId)) return;

    if (e.type === 'pointercancel') {
      // El sistema se quedó con el gesto (p. ej. un gesto del borde): sus coordenadas no valen.
      this.punteros.delete(e.pointerId);
      if (!this.punteros.size) {
        this.modo = 'ninguno';
        this.escenario?.classList.remove('visor__escenario--agarrada');
        this.vista = this.vista.escala > 1.02 ? this.acotar(this.vista) : { ...VISTA_INICIAL };
        this.aplicar(true);
      }
      return;
    }

    const modoAnterior = this.modo;
    const dx = e.clientX - this.inicio.x;
    const dy = e.clientY - this.inicio.y;
    const duracion = e.timeStamp - this.inicio.t;
    this.punteros.delete(e.pointerId);

    if (modoAnterior === 'pellizco') {
      if (this.vista.escala <= 1.02) this.restablecer(true);
      // Si queda un dedo, sigue como arrastre desde donde está ahora.
      if (this.punteros.size === 1 && this.vista.escala > 1.01) {
        const [resto] = [...this.punteros.values()];
        this.inicio = { x: resto.x, y: resto.y, t: e.timeStamp };
        this.vistaInicio = { ...this.vista };
        this.modo = 'arrastre';
        return;
      }
    } else if (modoAnterior === 'deslizar') {
      this.terminarDeslizamiento(dx, dy, duracion, e);
    } else if (modoAnterior === 'arrastre') {
      this.vista = this.acotar(this.vista);
      this.aplicar(false);
      if (this.esToque(dx, dy, duracion)) this.alTocar(e);
    }

    if (this.punteros.size === 0) {
      this.modo = 'ninguno';
      this.escenario?.classList.remove('visor__escenario--agarrada');
    }
  }

  private terminarDeslizamiento(dx: number, dy: number, duracion: number, e: PointerEvent): void {
    const ancho = this.medidasEscenario()?.ancho ?? 0;
    const direccion = this.tieneVarias ? direccionDeslizamiento(dx, dy, ancho, duracion) : null;

    if (direccion) {
      this.zona.run(() => this.navegar(direccion));
      return;
    }

    // No alcanzó para cambiar de foto: vuelve a su lugar con suavidad.
    this.restablecer(true);
    if (this.esToque(dx, dy, duracion)) this.alTocar(e);
  }

  private esToque(dx: number, dy: number, duracion: number): boolean {
    return Math.hypot(dx, dy) < TOQUE_DISTANCIA_PX && duracion < TOQUE_MS;
  }

  /** Un toque: doble toque amplía/restablece; un toque fuera de la foto cierra el visor. */
  private alTocar(e: PointerEvent): void {
    const punto = this.desdeCentro(e.clientX, e.clientY);
    const esDoble =
      e.timeStamp - this.ultimoToque.t < DOBLE_TOQUE_MS &&
      Math.hypot(e.clientX - this.ultimoToque.x, e.clientY - this.ultimoToque.y) < DOBLE_TOQUE_PX;

    if (esDoble) {
      this.ultimoToque = { t: 0, x: 0, y: 0 };
      this.alternarZoomEn(punto);
      return;
    }

    this.ultimoToque = { t: e.timeStamp, x: e.clientX, y: e.clientY };
    if (this.fueraDeLaFoto(punto)) this.zona.run(() => this.cerrar.emit());
  }

  private fueraDeLaFoto(punto: Punto): boolean {
    const caja = this.medidasEscenario();
    if (!caja) return false;
    const contenido = this.medidasContenido(caja);
    return (
      Math.abs(punto.x - this.vista.x) > (contenido.ancho * this.vista.escala) / 2 ||
      Math.abs(punto.y - this.vista.y) > (contenido.alto * this.vista.escala) / 2
    );
  }

  private alRodar(e: WheelEvent): void {
    e.preventDefault(); // la rueda amplía la foto, no desplaza la página de atrás
    const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018));
    this.cambiarEscala(this.vista.escala * factor, this.desdeCentro(e.clientX, e.clientY));
  }
}
