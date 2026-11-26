import { NgClass } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  EventEmitter,
  Input,
  OnChanges,
  OnInit,
  Output,
  SimpleChanges,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Observable, Subject, catchError, map, of, switchMap, tap, timer } from 'rxjs';
import { Receptor } from '../../../admin/models/admin.models';
import { ReceptorService } from '../../../admin/service/receptor.service';
import {
  DocumentosAceptados,
  EvaluacionDocumento,
  esperaConsultaMs,
  evaluarDocumento,
  soloDigitos,
} from '../../utils/documento-identidad.util';
import { mensajeDeError } from '../../utils/errores-http.util';
import {
  CampoRelleno,
  DatosDocumento,
  PlanRelleno,
  SituacionRuc,
  ValoresRelleno,
  datosDesdeReceptor,
  decidirRelleno,
  listarCampos,
  planTieneCambios,
  situacionRuc,
  todoElPlan,
} from '../../utils/relleno-documento.util';

/** Lo que entrega `(consultado)`: la respuesta completa y los datos ya ordenados. */
export interface ConsultaDocumento {
  receptor: Receptor;
  datos: DatosDocumento;
}

/** Lo que se muestra debajo del campo cuando la consulta del número actual ya llegó. */
interface VistaConsulta {
  datos: DatosDocumento;
  situacion: SituacionRuc;
  plan: PlanRelleno;
  hayCambios: boolean;
  /** «nombre y dirección»: lo que cambiaría «Usar datos de SUNAT». */
  etiquetas: string;
  /** Aviso del servidor cuando no pudo consultar (p. ej. sin token): hay que completar a mano. */
  advertencia: string;
}

/**
 * Campo de DNI/RUC con consulta automática.
 *
 *   <app-campo-documento inputId="prov-ruc" aceptados="ruc" [(documento)]="modelo.ruc"
 *       [campos]="['nombre','direccion']" [actual]="{ nombre: modelo.nombre, direccion: modelo.direccion }"
 *       (rellenar)="aplicar($event)" />
 *
 * - Solo acepta dígitos (máscara numérica) y valida con `documento-identidad.util` (módulo 11 para el RUC).
 * - Al completar un DNI (8) o un RUC (11) **válido** consulta solo, tras 280 ms (700 ms con 8 dígitos si el campo
 *   acepta DNI y RUC: puede ser un RUC a medio escribir, ver `esperaConsultaMs`). Un número que no pasa la
 *   validación local jamás sale a la red. Si el usuario sigue escribiendo, la consulta se cancela.
 *   El mismo número no se vuelve a consultar mientras el campo siga abierto.
 * - Nunca pisa lo que el usuario escribió: `(rellenar)` trae solo los campos vacíos; el resto queda
 *   a un clic en «Usar datos de SUNAT».
 * - `guardar`: true → `receptor/buscar` (registra en clientes/empresas); false → `receptor/consultar`
 *   (solo lee; para proveedores, transportistas y conductores).
 * - Cambiar `documento` desde afuera (abrir una ficha para editar) NO consulta ni rellena: solo escribir lo hace.
 * - Si la consulta falla (sin red, 404 de un servidor viejo, SUNAT caída) se avisa en una línea y el formulario sigue igual.
 *
 * Usa las clases globales `adm-*`; el contenido proyectado (p. ej. un botón «SUNAT») queda pegado al campo.
 */
@Component({
  selector: 'app-campo-documento',
  standalone: true,
  imports: [NgClass],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './campo-documento.component.html',
  styleUrl: './campo-documento.component.css',
})
export class CampoDocumentoComponent implements OnInit, OnChanges {
  /** Número escrito (solo dígitos). Úselo con `[(documento)]`. */
  @Input() documento = '';
  @Output() documentoChange = new EventEmitter<string>();

  /** `dni-ruc`: personas y empresas · `ruc`: solo empresas. */
  @Input() aceptados: DocumentosAceptados = 'dni-ruc';
  /** true: registra lo encontrado (`receptor/buscar`) · false: solo lee (`receptor/consultar`). */
  @Input() guardar = false;
  @Input() consultaAutomatica = true;
  @Input() inputId = 'campo-documento';
  @Input() placeholder = '';
  /** Icono de bootstrap-icons a la izquierda del campo, p. ej. `bi-person-vcard`. Vacío = sin icono. */
  @Input() icono = '';
  /** Clases extra del `<input>`, p. ej. `adm-input--grande`. */
  @Input() claseInput = '';
  /** Cifras en tipografía monoespaciada (como la tarjeta «Registrar por documento»). */
  @Input() mono = false;
  @Input() deshabilitado = false;
  /** ids de otros textos de ayuda que describen el campo (se suman al propio). */
  @Input() describedBy = '';
  /** Campos del formulario que una consulta puede rellenar. */
  @Input() campos: readonly CampoRelleno[] = [];
  /** Lo que el formulario tiene escrito hoy en esos campos (para no pisarlo). */
  @Input() actual: ValoresRelleno | null = null;

  /** Terminó una consulta (o se reutilizó la de este mismo número). */
  @Output() consultado = new EventEmitter<ConsultaDocumento>();
  /** Campos a poner en el formulario: tras consultar, solo los vacíos; con «Usar datos de SUNAT», todos. */
  @Output() rellenar = new EventEmitter<ValoresRelleno>();
  /** Enter dentro del campo. */
  @Output() confirmar = new EventEmitter<void>();

  evaluacion: EvaluacionDocumento = evaluarDocumento('');
  consultando = false;
  errorConsulta = '';
  vista: VistaConsulta | null = null;

  private resultado: Receptor | null = null;
  private resultadoDoc = '';
  private ultimoEmitido = '';
  private readonly cache = new Map<string, Receptor>();
  private readonly entrada$ = new Subject<string | null>();
  private readonly receptores = inject(ReceptorService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destruir = inject(DestroyRef);

  ngOnInit(): void {
    this.entrada$
      .pipe(
        // Cada valor nuevo (también el null de «sigue escribiendo») cancela la espera y la petición anterior.
        switchMap((doc): Observable<{ doc: string; receptor: Receptor; deCache: boolean }> => {
          if (!doc) return EMPTY;
          const guardado = this.cache.get(doc);
          if (guardado) return of({ doc, receptor: guardado, deCache: true });
          return timer(esperaConsultaMs(doc, this.aceptados)).pipe(
            tap(() => {
              this.consultando = true;
              this.errorConsulta = '';
              this.cdr.markForCheck();
            }),
            switchMap(() =>
              this.llamar(doc).pipe(
                map((receptor) => ({ doc, receptor, deCache: false })),
                catchError((error) => {
                  this.consultando = false;
                  this.errorConsulta = this.textoError(error);
                  this.cdr.markForCheck();
                  return EMPTY;
                }),
              ),
            ),
          );
        }),
        takeUntilDestroyed(this.destruir),
      )
      .subscribe(({ doc, receptor, deCache }) => this.alLlegar(doc, receptor, deCache));
    this.recalcular();
  }

  ngOnChanges(cambios: SimpleChanges): void {
    // El número lo cambió la pantalla (no el teclado): no se consulta y se descarta lo que estuviera esperando.
    if (cambios['documento'] && this.documento !== this.ultimoEmitido) {
      this.entrada$.next(null);
      this.consultando = false;
      this.errorConsulta = '';
    }
    this.recalcular();
  }

  /** Máscara numérica + validación + consulta automática. */
  alEscribir(evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const limpio = soloDigitos(campo.value).slice(0, 11);
    if (campo.value !== limpio) campo.value = limpio;

    this.documento = limpio;
    this.ultimoEmitido = limpio;
    this.consultando = false;
    this.errorConsulta = '';
    this.documentoChange.emit(limpio);
    this.recalcular();

    const listo = this.consultaAutomatica && !this.deshabilitado && this.evaluacion.estado === 'valido';
    this.entrada$.next(listo ? this.evaluacion.digitos : null);
  }

  /** «Usar datos de SUNAT»: aplica todo, también lo que el usuario ya había escrito (lo pidió él). */
  usarDatos(): void {
    if (this.vista) this.rellenar.emit(todoElPlan(this.vista.plan));
  }

  get descripcion(): string {
    return [this.describedBy, `${this.inputId}-estado`].filter(Boolean).join(' ');
  }

  private llamar(doc: string): Observable<Receptor> {
    return this.guardar ? this.receptores.buscar(doc) : this.receptores.consultar(doc);
  }

  private alLlegar(doc: string, receptor: Receptor, deCache: boolean): void {
    this.consultando = false;
    // El usuario ya cambió el número mientras esperaba: esta respuesta ya no es para este campo.
    if (doc !== this.evaluacion.digitos) {
      this.cdr.markForCheck();
      return;
    }
    if (!deCache) this.cache.set(doc, receptor);
    // Lo que ya se registró en esta sesión se muestra como «ya estaba registrado».
    const respuesta: Receptor = deCache && this.guardar ? { ...receptor, origen: 'base' } : receptor;
    this.resultado = respuesta;
    this.resultadoDoc = doc;
    this.recalcular();

    const datos = datosDesdeReceptor(respuesta);
    this.consultado.emit({ receptor: respuesta, datos });
    const plan = this.vista?.plan;
    if (plan && Object.keys(plan.rellenar).length > 0) this.rellenar.emit(plan.rellenar);
    this.recalcular();
  }

  private recalcular(): void {
    this.evaluacion = evaluarDocumento(this.documento, this.aceptados);
    if (this.resultado && this.resultadoDoc === this.evaluacion.digitos) {
      const datos = datosDesdeReceptor(this.resultado);
      const plan = decidirRelleno(this.actual, datos, this.campos);
      this.vista = {
        datos,
        situacion: situacionRuc(datos.estado, datos.condicion),
        plan,
        hayCambios: planTieneCambios(plan),
        etiquetas: listarCampos(todoElPlan(plan)),
        advertencia: this.resultado.advertencia ?? '',
      };
    } else {
      this.vista = null;
    }
    this.cdr.markForCheck();
  }

  private textoError(error: any): string {
    const estado = Number(error?.status);
    if (estado === 404) return 'No hay datos para este número. Complete los datos a mano.';
    if (estado === 0 || estado >= 500) return 'No se pudo consultar ahora. Complete los datos a mano.';
    return mensajeDeError(error, 'No se pudo consultar el documento. Complete los datos a mano.');
  }
}
