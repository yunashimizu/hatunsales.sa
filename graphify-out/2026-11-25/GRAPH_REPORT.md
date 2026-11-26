# Graph Report - ferreteria  (2026-11-25)

## Corpus Check
- 412 files · ~426,956 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 125 file(s) not represented in the graph (top: .css 94, .woff2 19, .scss 7)

## Summary
- 5488 nodes · 14392 edges · 195 communities (133 shown, 62 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 534 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `63afae4b`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- VentasComponent
- CotizacionesComponent
- campo-documento.component.ts
- tienda.models.ts
- @angular/core
- AuthShellComponent
- aviso-login.util.ts
- VentasHistorialComponent
- hoja-comprobante.model.ts
- GuiaFormularioComponent
- ProductosComponent
- NotaCreditoAsistenteComponent
- doc.component.ts
- component/pedidos/pedidos.component.ts
- guias-remision.component.ts
- CajaSesionComponent
- GuiasRemisionComponent
- mensajeDeError
- activacion-produccion.component.ts
- NotificationService
- contacto.component.ts
- RecepcionComponent
- comprobante-detalle.component.ts
- facturacion-sunat.component.ts
- FacturacionSunatComponent
- CarritoComponent
- ✅ CHECKLIST DE IMPLEMENTACIÓN
- rxjs
- ComprobanteDetalleComponent
- ReporteMercadoComponent
- SelectorUnidadComponent
- 🚀 STORE PREMIUM COMPLETADO - RESUMEN EJECUTIVO
- error.interceptor.ts
- imagen-cliente.util.ts
- CajaArqueoComponent
- VentasSinComprobanteComponent
- NumeroDirective
- CuentasPorCobrarComponent
- producto-rapido.component.ts
- GestionService
- opcionesHttp
- PedidoDetalleComponent
- ClientesComponent
- ProductoTienda
- ProductoDetalleComponent
- guia-remision.service.ts
- inicio-graficos.util.ts
- DocComponent
- guia-formulario.component.ts
- EtiquetasProductoComponent
- ReportesComponent
- UsuariosComponent
- .registrar
- EnviosSunatComponent
- package.json
- RolesComponent
- CheckoutComponent
- HeaderComponent
- Componentes Creados
- productos.component.ts
- roles.constants.ts
- guias-remision.component.spec.ts
- app.config.ts
- dependencies
- InventarioComponent
- PaletaComandosComponent
- LotesSunatComponent
- .confirm
- catalogo.component.ts
- CartService
- avisos-panel.service.ts
- MarcasComponent
- PerfilComponent
- AlertService
- ficha.directive.ts
- AlmacenComponent
- fiscal-estado.service.ts
- ReporteProductosComponent
- UbigeoBuscadorComponent
- ventas.component.spec.ts
- campo-errores.util.ts
- schematics
- dashboard.component.ts
- filtros-url.ts
- ProductosSinCodigoComponent
- HeroBannerComponent
- importe-en-letras.util.ts
- AvisosPanelService
- ArqueoCajaPaginaComponent
- PedidosComponent
- HeaderComponent
- @angular/router
- options
- app.config.server.ts
- errorOperativo
- ProveedoresComponent
- SidebarComponent
- VisorImagenComponent
- ResumenSucursalesCaja
- ResumenDiarioConfigComponent
- Pedido
- reportes.component.ts
- ReporteTiposComponent
- SonidoCajaService
- servir.mjs
- admin/template/header/header.component.ts
- devDependencies
- contraste-tokens.mjs
- DashboardComponent
- ObservadorFalso
- numero.util.ts
- 🎨 GUÍA VISUAL DEL STORE PREMIUM
- ProductoAdminService
- template.component.ts
- Receptor
- ActualizacionAppService
- development
- catalogo.js
- EstadoPedido
- .getSesion
- ConectividadService
- proveedores.component.ts
- scripts
- Ferreteria
- caja-arqueo.component.ts
- RolesAdminService
- TemplateComponent
- caja-sesion.component.ts
- TemaService
- sidebar.component.ts
- angular.json
- build
- LlaveAlertasSunatComponent
- recientes.util.ts
- normalizarCodigo
- arqueo-caja-pagina.component.ts
- LoginComponent
- reveal.directive.ts
- production
- ferreteria
- orden-lista.ts
- cuentas-por-cobrar.component.ts
- ProductoRapidoComponent
- ProductoService
- .ingresarStock
- vercel.json
- LineaVenta
- documentos.models.ts
- FichaDirective
- login-request.model.ts
- general-constants.ts
- EstadoOrden
- EstadoCuentaComponent
- ProductoVenta
- NotificacionesComponent
- ToastsComponent
- calcularDelta
- CategoriaTienda
- tiempoRelativo
- BarraProgresoComponent
- filtrarInstantaneo
- .exportarCsv
- aNumero
- rangoValido
- StockComponent
- borrador-ticket.ts
- ngsw-config.json
- SeguimientoComprobanteService
- CampoDirective
- ProductoCardComponent
- urlMedia
- .guardarBorradorAhora
- orden-movil.component.ts
- hoja-comprobante.component.ts
- CotizacionService
- FilaInventario
- GoogleSignInComponent
- seccion-ficha.component.ts
- guia-formulario.component.spec.ts
- .confirmarPeligro
- numero.directive.ts
- numero.directive.spec.ts
- fichas-abiertas.service.ts
- escapeHtmlAlerta
- admin-routing.module.ts
- server.ts
- GoogleSignInPrueba
- store.module.ts
- .apertura
- recortar-latin.sh

## God Nodes (most connected - your core abstractions)
1. `@angular/core` - 277 edges
2. `mensajeDeError()` - 210 edges
3. `opcionesHttp()` - 196 edges
4. `@angular/common` - 189 edges
5. `VentasComponent` - 186 edges
6. `AlertService` - 135 edges
7. `rxjs` - 129 edges
8. `CotizacionesComponent` - 122 edges
9. `@angular/router` - 121 edges
10. `ProductosComponent` - 102 edges

## Surprising Connections (you probably didn't know these)
- `ArqueoCajaPaginaComponent` --references--> `CajaArqueoComponent`  [EXTRACTED]
  src/app/admin/mantenimiento/component/caja-sesion/arqueo-caja-pagina.component.ts → src/app/admin/mantenimiento/component/caja-sesion/caja-arqueo.component.ts
- `ArqueoCajaPaginaComponent` --references--> `ResumenSucursalesCaja`  [EXTRACTED]
  src/app/admin/mantenimiento/component/caja-sesion/arqueo-caja-pagina.component.ts → src/app/admin/models/caja-arqueo.models.ts
- `ArqueoCajaPaginaComponent` --references--> `TurnoCajaListado`  [EXTRACTED]
  src/app/admin/mantenimiento/component/caja-sesion/arqueo-caja-pagina.component.ts → src/app/admin/models/caja-arqueo.models.ts
- `ArqueoCajaPaginaComponent` --references--> `CajaDisponible`  [EXTRACTED]
  src/app/admin/mantenimiento/component/caja-sesion/arqueo-caja-pagina.component.ts → src/app/admin/service/caja-sesion.service.ts
- `CajaArqueoComponent` --references--> `ArqueoEsperado`  [EXTRACTED]
  src/app/admin/mantenimiento/component/caja-sesion/caja-arqueo.component.ts → src/app/admin/models/caja-arqueo.models.ts

## Import Cycles
- None detected.

## Communities (195 total, 62 thin omitted)

### Community 1 - "CotizacionesComponent"
Cohesion: 0.04
Nodes (5): CotizacionesComponent, numeroOpcional(), redondear2(), soloDigitos(), Cotizacion

### Community 2 - "campo-documento.component.ts"
Cohesion: 0.08
Nodes (36): CampoDocumentoComponent, ConsultaDocumento, VistaConsulta, ResultadoRegla, DocumentosAceptados, ESPERA_CONSULTA_DNI_MS, ESPERA_CONSULTA_MS, esperaConsultaMs() (+28 more)

### Community 3 - "tienda.models.ts"
Cohesion: 0.08
Nodes (13): EstrellasComponent, Especificacion, EstadoComprobantePedido, PedidoComprobante, PedidoItem, ResenaTienda, StockSucursal, ConfianzaProductoComponent (+5 more)

### Community 4 - "@angular/core"
Cohesion: 0.05
Nodes (36): @angular/common, @angular/core, RangoReporteVentas, EventoPanel, EventosPanelService, TipoEventoPanel, cuerpo, FLUJO_PEDIDO (+28 more)

### Community 7 - "aviso-login.util.ts"
Cohesion: 0.17
Nodes (18): authGuard(), roleGuard(), NotFoundComponent, almacen(), AvisoLogin, borrar(), escribir(), esMotivo() (+10 more)

### Community 8 - "VentasHistorialComponent"
Cohesion: 0.08
Nodes (5): enteroPositivo(), hoyEnLima(), rangoDe(), sumarDias(), VentasHistorialComponent

### Community 9 - "hoja-comprobante.model.ts"
Cohesion: 0.07
Nodes (55): ROTULOS_DETALLE, ROTULOS_PDF, ambienteDe(), cantidad(), capitalizar(), conMiles(), conSon(), construirVista() (+47 more)

### Community 10 - "GuiaFormularioComponent"
Cohesion: 0.05
Nodes (10): bloque(), conTresDecimales(), GuiaFormularioComponent, milesimas(), pasoDeCampo(), sumarDiasFecha(), ExcesoCantidadGuia, fechaGuia() (+2 more)

### Community 11 - "ProductosComponent"
Cohesion: 0.04
Nodes (3): ProductosComponent, ImagenProducto, ProductoAdmin

### Community 12 - "NotaCreditoAsistenteComponent"
Cohesion: 0.09
Nodes (8): centesimas(), conDosDecimales(), estimarDevolucion(), NotaCreditoAsistenteComponent, montar(), ItemNotaCredito, MotivoNotaCredito, SolicitudNotaCredito

### Community 13 - "doc.component.ts"
Cohesion: 0.04
Nodes (46): FILTRO_VACIO, FiltroDocumentos, Pestana, HISTORICA, claseInsignia(), RUTA_DOCUMENTOS, RUTA_DOCUMENTOS_VENTA, RUTA_GUIAS (+38 more)

### Community 14 - "component/pedidos/pedidos.component.ts"
Cohesion: 0.10
Nodes (15): COLUMNAS_ORDEN, ESQUEMA_URL, FiltroEstado, META_ESTADO, MetaEstado, ORDEN_CHIPS, ORDEN_INICIAL, TonoInsignia (+7 more)

### Community 15 - "guias-remision.component.ts"
Cohesion: 0.07
Nodes (32): DescargaGuia, GuiaDetalleComponent, NOMBRE_DOCUMENTO, enviada(), pendiente(), enteroPositivo(), FiltroPantalla, FILTROS_ESTADO (+24 more)

### Community 16 - "CajaSesionComponent"
Cohesion: 0.07
Nodes (4): CajaSesionComponent, LocalDeCajas, CajaDisponible, LocalCaja

### Community 17 - "GuiasRemisionComponent"
Cohesion: 0.11
Nodes (5): GuiasRemisionComponent, AccionGuia, numeroGuia(), GuiaRemisionResumen, OperacionGuia

### Community 18 - "mensajeDeError"
Cohesion: 0.07
Nodes (42): codigoPorEstado(), CODIGOS_FRONT, CODIGOS_GLOBALES, CODIGOS_TRANSPORTE, describirError(), DescripcionError, ENTIDADES, esErrorDeRed() (+34 more)

### Community 19 - "activacion-produccion.component.ts"
Cohesion: 0.07
Nodes (17): CambiosConfiguracionFiscal, ConfirmacionesActivacion, ItemChecklistFiscal, SeriesSunat, ActivacionProduccionComponent, CONFIRMACIONES_SOL, Correlativo, correlativosDe() (+9 more)

### Community 20 - "NotificationService"
Cohesion: 0.10
Nodes (5): vigilarLentitud(), claveAvisoDe(), esPromesa(), NotificationService, recortarTexto()

### Community 21 - "contacto.component.ts"
Cohesion: 0.13
Nodes (18): WhatsappFlotanteComponent, EMPRESA_TIENDA, urlMailto(), urlMapaAbrir(), urlMapaEmbed(), urlTelefono(), urlWhatsapp(), ABREVIATURAS (+10 more)

### Community 23 - "comprobante-detalle.component.ts"
Cohesion: 0.09
Nodes (33): correoPlausible(), ESTADO_GUIA, TEXTO_ANULACION, TEXTO_CORREO, FilaDocumento, aunPuedeResumirse(), chipAmbiente, claseAviso() (+25 more)

### Community 24 - "facturacion-sunat.component.ts"
Cohesion: 0.06
Nodes (51): nombreEstadoEnvio(), AlertasFiscalesApi, AmbienteFiscal, AuditoriaFiscal, BloqueoEmision, CertificadoFiscal, ChecklistFiscal, ConfigGre (+43 more)

### Community 25 - "FacturacionSunatComponent"
Cohesion: 0.07
Nodes (5): ConfiguracionSunat, EstadoFiscalGlobal, DestinoFiscal, FacturacionSunatComponent, lecturaSegura()

### Community 26 - "CarritoComponent"
Cohesion: 0.06
Nodes (3): CarritoPanelComponent, CarritoItem, CarritoComponent

### Community 27 - "✅ CHECKLIST DE IMPLEMENTACIÓN"
Cohesion: 0.05
Nodes (39): 1. Instalar dependencias, 1. Servicios, 2. Compilar TypeScript, 2. Componentes Principales, 3. Componentes Actualizados, 3. Ejecutar dev server, 4. Índices y Barrels, 5. Documentación (+31 more)

### Community 28 - "rxjs"
Cohesion: 0.05
Nodes (33): rxjs, CuentaDeposito, DOCUMENTOS, LineaCot, OrigenSugerencias, ResultadoBusqueda, CUENTA_BCP, pintar() (+25 more)

### Community 29 - "ComprobanteDetalleComponent"
Cohesion: 0.06
Nodes (10): ComprobanteDetalleComponent, archivosDescargables(), PagoDetalle, AnulacionComprobante, ComprobanteDetalle, CorreoComprobante, EstadoCorreo, SolicitudAnularComprobante (+2 more)

### Community 30 - "ReporteMercadoComponent"
Cohesion: 0.05
Nodes (22): CeldaVista, DIAS_MAPA, fechaCorta(), HORAS_MAPA, horaTexto(), ReporteMercadoComponent, soles(), Tooltip (+14 more)

### Community 31 - "SelectorUnidadComponent"
Cohesion: 0.15
Nodes (3): UnidadAmigable, GrupoOpciones, SelectorUnidadComponent

### Community 32 - "🚀 STORE PREMIUM COMPLETADO - RESUMEN EJECUTIVO"
Cohesion: 0.06
Nodes (35): 10. **HomeComponent Rediseñado** 🏠, 1. **AlertService** 🔔, 1. Verificar que todo está importado, 2. **HeroBannerComponent** 🎬, 2. Ver en navegador, 3. **CategoriasGridComponent** 🏷️, 3. Probar funcionalidades, 4. Código de prueba descuento (+27 more)

### Community 33 - "error.interceptor.ts"
Cohesion: 0.14
Nodes (25): AVISO_GLOBAL, REINTENTOS, aplicarPolitica(), cantidadDeReintentos(), debeReintentar(), errorInterceptor(), esperaDeReintento(), ESPERAS_REINTENTO_MS (+17 more)

### Community 34 - "imagen-cliente.util.ts"
Cohesion: 0.10
Nodes (25): aBlob(), ArchivoImagen, BitmapLike, CALIDAD_JPEG, CanvasLike, comprimirImagen(), Contexto2DLike, extensionDe() (+17 more)

### Community 36 - "VentasSinComprobanteComponent"
Cohesion: 0.09
Nodes (3): consultaNoPublicada(), soloDigitos(), VentasSinComprobanteComponent

### Community 39 - "producto-rapido.component.ts"
Cohesion: 0.12
Nodes (23): armarComentario(), CampoAltaRapida, cantidadSeLleva(), coincideConTexto(), combinarParecidos(), construirProductoVenta(), EntradaValidacion, esErrorDeRed() (+15 more)

### Community 41 - "opcionesHttp"
Cohesion: 0.06
Nodes (6): opcionesHttp(), CajaArqueoService, FiscalAdminService, GuiaRemisionService, opcionesSunat(), parametros()

### Community 44 - "ProductoTienda"
Cohesion: 0.07
Nodes (7): MarcaTienda, ProductoDetalle, ProductoTienda, FavoritosComponent, HomeComponent, AccionesTiendaService, CatalogoService

### Community 46 - "guia-remision.service.ts"
Cohesion: 0.07
Nodes (24): Paginado, AccionesGuia, ConductorGuia, ConductorGuiaCuerpo, DestinatarioGuia, DestinatarioGuiaCuerpo, DocumentoRelacionadoGuia, EnvioGuia (+16 more)

### Community 47 - "inicio-graficos.util.ts"
Cohesion: 0.10
Nodes (32): VentaPorHora, VentasPorHora, agruparPorHora(), BarraDia, BarraHora, claveDia(), construirBarrasDias(), construirBarrasHora() (+24 more)

### Community 48 - "DocComponent"
Cohesion: 0.11
Nodes (4): AccionDetalle, DocComponent, idDeParametro(), estadoDeComprobante()

### Community 49 - "guia-formulario.component.ts"
Cohesion: 0.10
Nodes (22): aVentaEncontrada(), AVISO_DIAS_INICIO_TRASLADO, DESTINATARIO_PROPIO_POR_DEFECTO, DestinoRuc, FormularioGuia, formularioVacio(), ItemFormulario, MAXIMO_DIAS_INICIO_TRASLADO (+14 more)

### Community 50 - "EtiquetasProductoComponent"
Cohesion: 0.10
Nodes (15): COPIAS_MAXIMAS, COPIAS_MINIMAS, EtiquetasProductoComponent, ProductoEtiqueta, AnfitrionComponent, codificarEan13(), esEan13Valido(), OpcionesSvgEan13 (+7 more)

### Community 51 - "ReportesComponent"
Cohesion: 0.06
Nodes (4): RangoYmd, DatosPrevio, mesesParaSire(), ReportesComponent

### Community 54 - "EnviosSunatComponent"
Cohesion: 0.15
Nodes (3): EnvioSunat, EnviosSunatComponent, partesNombre()

### Community 55 - "package.json"
Cohesion: 0.07
Nodes (27): lru-cache, name, overrides, jsdom, packageManager, private, version, @angular/build (+19 more)

### Community 56 - "RolesComponent"
Cohesion: 0.12
Nodes (3): RolesComponent, RolAdmin, RolesAdminCrudService

### Community 57 - "CheckoutComponent"
Cohesion: 0.04
Nodes (22): ConfiguracionPasarela, CrearPedidoPayload, CuponValidado, DireccionEnvio, DireccionPayload, MetodoEnvio, MetodoPago, PagarPedidoPayload (+14 more)

### Community 59 - "Componentes Creados"
Cohesion: 0.08
Nodes (24): 1️⃣ AlertService (Notificaciones Globales), 2️⃣ HeroBannerComponent, 3️⃣ CategoriasGridComponent, 4️⃣ ProductoCardComponent, 5️⃣ FiltrosComponent, 6️⃣ CarritoModalComponent, 7️⃣ CartService, 8️⃣ HeaderComponent (Actualizado) (+16 more)

### Community 60 - "productos.component.ts"
Cohesion: 0.06
Nodes (26): ESQUEMA_URL, ModoPanel, MOTIVOS, COLUMNAS_ORDEN, ESQUEMA_URL, FiltroEstado, FORMULARIO_VACIO, FotoPendiente (+18 more)

### Community 61 - "roles.constants.ts"
Cohesion: 0.11
Nodes (16): ALIAS_ROL, esRolCliente(), esRolConsulta(), esRolStaff(), normalizarRol(), puedeEditarCatalogo(), ROL_IDS, rolCanonicoPorId() (+8 more)

### Community 62 - "guias-remision.component.spec.ts"
Cohesion: 0.15
Nodes (7): ESPERAS_CONSULTA_MS, abrirDetalle(), ACCIONES, crear(), FormularioFalso, SIN_ACCIONES, TEXTO

### Community 63 - "app.config.ts"
Cohesion: 0.16
Nodes (13): crear(), alCrearTransicion(), alFallarNavegacion(), omitirTransicion(), rutaSinConsulta(), routes, authInterceptor(), leerToken() (+5 more)

### Community 64 - "dependencies"
Cohesion: 0.08
Nodes (24): dependencies, @angular/cdk, @angular/common, @angular/compiler, @angular/core, @angular/forms, @angular/platform-browser, @angular/platform-server (+16 more)

### Community 67 - "LotesSunatComponent"
Cohesion: 0.14
Nodes (3): fechaYmdCorta(), LoteSunat, LotesSunatComponent

### Community 68 - ".confirm"
Cohesion: 0.14
Nodes (6): copiarNodosSeguros(), esAccionDestructiva(), sanearHtml(), textoBoton(), decodificarEntidadesHtml(), htmlATextoPlano()

### Community 69 - "catalogo.component.ts"
Cohesion: 0.05
Nodes (7): ChipFiltro, FiltrosActivosComponent, FiltrosComponent, ConsultaCatalogo, FiltrosDisponibles, Pagina, CatalogoComponent

### Community 70 - "CartService"
Cohesion: 0.13
Nodes (6): Carrito, carrito(), montar(), CARRITO_VACIO, CartService, Identidad

### Community 71 - "avisos-panel.service.ts"
Cohesion: 0.06
Nodes (26): cacheCorto(), CLAVE_AVISOS_VISTOS, FuenteRemota, ORDEN_TONO, Resultados, ROLES_CAJA, ROLES_CXC, ROLES_DOCUMENTOS (+18 more)

### Community 72 - "MarcasComponent"
Cohesion: 0.07
Nodes (3): CategoriasComponent, MarcasComponent, trasDescartar()

### Community 74 - "AlertService"
Cohesion: 0.04
Nodes (44): sweetalert2, abrirFicha(), pedido(), ResultadoRecifrado, ProductoSinCodigoSunat, ResultadoAsignacionCodigoSunat, URL_ALERTAS, URL_RECIFRAR (+36 more)

### Community 75 - "ficha.directive.ts"
Cohesion: 0.09
Nodes (17): OpcionesEnvio, FichaPieComponent, ErrorConCampo, hayCambios(), instantanea(), normalizar(), TEXTOS_DESCARTE, ControlGuardado (+9 more)

### Community 77 - "fiscal-estado.service.ts"
Cohesion: 0.09
Nodes (10): EstadoFiscalApi, FiscalEstadoService, numero(), resumirEstadoFiscal(), configConCertificadoBeta(), configuracionPrueba(), paginaVacia, responderBeta() (+2 more)

### Community 78 - "ReporteProductosComponent"
Cohesion: 0.11
Nodes (3): ProductoCotizadoReporte, ProductoVendidoReporte, ReporteProductosComponent

### Community 80 - "UbigeoBuscadorComponent"
Cohesion: 0.09
Nodes (8): EstadoBusqueda, LURIN, UbigeoBuscadorComponent, UbigeoElegido, claveBusqueda(), MINIMO_CARACTERES_UBIGEO, Ubigeo, UbigeoService

### Community 81 - "ventas.component.spec.ts"
Cohesion: 0.08
Nodes (14): crearPreview(), crearPreviewConRecargo(), prepararCobro(), producto(), CATALOGO_RESPALDO, CatalogoUnidades, claveUnidad(), CODIGOS_UNIDAD_OCULTOS (+6 more)

### Community 82 - "campo-errores.util.ts"
Cohesion: 0.12
Nodes (24): FichaAvisosComponent, aError(), correo(), cuando(), ErrorCampo, ESTADO_CAMPO_INICIAL, EstadoCampo, esVacio() (+16 more)

### Community 83 - "schematics"
Cohesion: 0.12
Nodes (17): schematics, type, type, typeSeparator, typeSeparator, typeSeparator, typeSeparator, typeSeparator (+9 more)

### Community 84 - "dashboard.component.ts"
Cohesion: 0.08
Nodes (45): ComprobanteFila, textoEstadoSunat(), tonoEstadoSunat(), ResumenPedidosWeb, PeriodoReporte, RangoReporte, ReporteVentasResumen, ResultadoPeriodo (+37 more)

### Community 85 - "filtros-url.ts"
Cohesion: 0.20
Nodes (10): aParametros(), DefinicionFiltro, escribirFiltros(), EscritorFiltrosUrl, EsquemaFiltros, leerDesdeParametros(), leerFiltros(), ESQUEMA (+2 more)

### Community 86 - "ProductosSinCodigoComponent"
Cohesion: 0.10
Nodes (8): buscarClases(), CatalogoSunat25, ClaseCatalogo25, leerCatalogo25(), normalizarBusqueda(), raiz(), CLASES, ProductosSinCodigoComponent

### Community 88 - "importe-en-letras.util.ts"
Cohesion: 0.21
Nodes (12): apocopar(), CENTENAS, centenasALetras(), DECENAS, decenasALetras(), enteroALetras(), grupoALetras(), hastaMillonALetras() (+4 more)

### Community 89 - "AvisosPanelService"
Cohesion: 0.19
Nodes (5): AvisosPanelService, guardarVistos(), horaEnLima(), numero(), plural()

### Community 92 - "HeaderComponent"
Cohesion: 0.10
Nodes (4): HeaderComponent, paginaDe(), Densidad, ModoTema

### Community 93 - "@angular/router"
Cohesion: 0.04
Nodes (37): @angular/forms, @angular/router, lottie-web, COLUMNAS_EMPRESAS, COLUMNAS_PERSONAS, Pestania, FiltroEstado, MantenimientoModule (+29 more)

### Community 94 - "options"
Cohesion: 0.13
Nodes (15): options, allowedCommonJsDependencies, assets, browser, inlineStyleLanguage, outputMode, polyfills, scripts (+7 more)

### Community 95 - "app.config.server.ts"
Cohesion: 0.19
Nodes (8): @angular/platform-browser, @angular/ssr, zone.js, App, appConfig, config, serverConfig, serverRoutes

### Community 96 - "errorOperativo"
Cohesion: 0.27
Nodes (5): nombreDescarga(), FormatoPdfComprobante, descargarArchivo(), errorOperativo(), normalizarErrorBlob()

### Community 99 - "VisorImagenComponent"
Cohesion: 0.06
Nodes (19): FOTOS, VisorImagenComponent, Direccion, direccionDeslizamiento(), distancia(), ESCALA_DOBLE_TOQUE, ESCALA_MAXIMA, ESCALA_MINIMA (+11 more)

### Community 100 - "ResumenSucursalesCaja"
Cohesion: 0.22
Nodes (4): ResumenSucursalesCaja, SesionCaja, ResumenVencidas, ResultadoBase

### Community 101 - "ResumenDiarioConfigComponent"
Cohesion: 0.12
Nodes (4): ResumenDiarioService, diaLegible(), ResumenDiarioConfigComponent, separarCorreos()

### Community 102 - "Pedido"
Cohesion: 0.17
Nodes (3): Pedido, PedidoEstado, PedidoService

### Community 103 - "reportes.component.ts"
Cohesion: 0.14
Nodes (26): armar(), aYmd(), diasEnRango(), etiquetaRango(), fechaCortaYmd(), hoyEnLima(), msDe(), partes() (+18 more)

### Community 104 - "ReporteTiposComponent"
Cohesion: 0.15
Nodes (3): ICONOS, PorTipoReporte, ReporteTiposComponent

### Community 106 - "servir.mjs"
Cohesion: 0.13
Nodes (14): AMBITOS, bloqueDesde(), dentro(), envolverEnAmbito(), PAQUETES_FUENTES, PERMITIDAS, PUERTO, RAIZ (+6 more)

### Community 107 - "admin/template/header/header.component.ts"
Cohesion: 0.14
Nodes (6): ChipFiscal, PaginaPanel, PAGINAS, ROLES_ESTADO_FISCAL, BotonTemaComponent, DensidadService

### Community 108 - "devDependencies"
Cohesion: 0.18
Nodes (11): devDependencies, @angular/build, @angular/cli, @angular/compiler-cli, jsdom, prettier, tailwindcss, @types/express (+3 more)

### Community 109 - "contraste-tokens.mjs"
Cohesion: 0.13
Nodes (29): analizarColor(), AQUI, cierreDeBloque(), componer(), construirContexto(), declaraciones(), evaluar(), fmt() (+21 more)

### Community 110 - "DashboardComponent"
Cohesion: 0.06
Nodes (5): ayerDe(), DashboardComponent, guardar(), IdTarjeta, PeriodoInicio

### Community 112 - "numero.util.ts"
Cohesion: 0.13
Nodes (28): buscarSeparadorDecimal(), CANTIDAD_MAXIMA, decimalesValidos(), DESCUENTO_MAXIMO, EJEMPLOS, formatearNumero(), LecturaNumero, leerNumero() (+20 more)

### Community 113 - "🎨 GUÍA VISUAL DEL STORE PREMIUM"
Cohesion: 0.18
Nodes (10): 🎭 ANIMACIONES, 🛒 CARRITO MODAL (Deslizable desde derecha), 💻 DESKTOP (1200px+), Estructura Visual, 🔍 FILTROS SIDEBAR, 🎨 GUÍA VISUAL DEL STORE PREMIUM, 📱 MOBILE (375px), 🎨 PALETA DE COLORES (+2 more)

### Community 115 - "template.component.ts"
Cohesion: 0.07
Nodes (16): Atajo, AyudaAtajosComponent, GrupoAtajos, AyudaAtajosService, esCampoDeEscritura(), Comando, ComandoVisible, GrupoVisible (+8 more)

### Community 116 - "Receptor"
Cohesion: 0.11
Nodes (3): VentaEnEspera, Receptor, SugerenciaReceptor

### Community 117 - "ActualizacionAppService"
Cohesion: 0.17
Nodes (5): @angular/service-worker, ActualizacionAppService, EventoInstalacion, REVISION_VERSION_MS, crear()

### Community 118 - "development"
Cohesion: 0.22
Nodes (9): serve, development, buildTarget, extractLicenses, optimization, sourceMap, builder, configurations (+1 more)

### Community 119 - "catalogo.js"
Cohesion: 0.19
Nodes (23): analizarColor(), arrancar(), cargarEquivalencias(), celdaPar(), colorDe(), componer(), construirPaletaPropuesta(), fijarEstados() (+15 more)

### Community 122 - "ConectividadService"
Cohesion: 0.23
Nodes (6): fechaCorta(), FooterComponent, FECHA_VERSION, VERSION, Contexto, ConectividadService

### Community 123 - "proveedores.component.ts"
Cohesion: 0.10
Nodes (25): ALMACEN_VACIO, CATEGORIA_VACIA, MARCA_VACIA, COLUMNAS_ORDEN, PROVEEDOR_VACIO, BandaErrorComponent, despedirFila(), mostrarFila() (+17 more)

### Community 124 - "scripts"
Cohesion: 0.25
Nodes (8): scripts, build, ng, postbuild, serve:ssr:ferreteria, start, test, watch

### Community 125 - "Ferreteria"
Cohesion: 0.25
Nodes (7): Additional Resources, Building, Code scaffolding, Development server, Ferreteria, Running end-to-end tests, Running unit tests

### Community 126 - "caja-arqueo.component.ts"
Cohesion: 0.20
Nodes (10): arqueoGuardado, ArqueoEsperado, ArqueoResumen, FiltroTurnosCaja, ListadoTurnosCaja, MetodoEsperado, MontoPorMetodo, MovimientoCaja (+2 more)

### Community 130 - "caja-sesion.component.ts"
Cohesion: 0.20
Nodes (13): ROLES_ADMINISTRADOR, cantidadEfectiva(), cantidadValida(), DENOMINACIONES_SOL, DenominacionSol, hayConteo(), LineaConteo, lineasConteoVacias() (+5 more)

### Community 132 - "sidebar.component.ts"
Cohesion: 0.23
Nodes (6): BarraInferiorComponent, ENTRADAS, ItemMenu, ROLES_PEDIDOS_MENU, SECCIONES_MENU, SeccionMenu

### Community 133 - "angular.json"
Cohesion: 0.29
Nodes (6): cli, packageManager, newProjectRoot, projects, $schema, version

### Community 134 - "build"
Cohesion: 0.29
Nodes (7): build, test, builder, configurations, defaultConfiguration, architect, builder

### Community 136 - "recientes.util.ts"
Cohesion: 0.15
Nodes (10): RecientesService, agregarReciente(), AlmacenTexto, ClaveReciente, crearRecientes(), esRecordable(), MAX_RECIENTES, PREFIJO_RECIENTES (+2 more)

### Community 137 - "normalizarCodigo"
Cohesion: 0.41
Nodes (4): extraerMultiplicador(), LARGO_MAXIMO_CODIGO, normalizarCodigo(), pareceCodigoExacto()

### Community 138 - "arqueo-caja-pagina.component.ts"
Cohesion: 0.11
Nodes (13): aMilisegundos(), FiltrosArqueo, hoyEnLima(), nombrePdfResumen(), normalizarTotales(), SignoDiferencia, montar(), RESUMEN (+5 more)

### Community 139 - "LoginComponent"
Cohesion: 0.12
Nodes (3): LoginComponent, coincidenPasswords(), RegisterComponent

### Community 140 - "reveal.directive.ts"
Cohesion: 0.05
Nodes (29): CountUpDirective, AnfitrionCuenta, MagneticDirective, acotar(), alEntrarEnPantalla(), crearObservador(), dejarDeObservar(), easeOutExpo() (+21 more)

### Community 141 - "production"
Cohesion: 0.33
Nodes (6): production, budgets, buildTarget, optimization, outputHashing, serviceWorker

### Community 142 - "ferreteria"
Cohesion: 0.40
Nodes (5): prefix, projectType, root, sourceRoot, ferreteria

### Community 143 - "orden-lista.ts"
Cohesion: 0.15
Nodes (12): ariaSort(), collator, compararValores(), DireccionOrden, esVacio(), Extractor, iconoOrden(), leerOrdenGuardado() (+4 more)

### Community 144 - "cuentas-por-cobrar.component.ts"
Cohesion: 0.09
Nodes (24): claveDeudor(), DatosRecordatorio, DefinicionTramo, diasParaVencer(), fechaCorta(), hoyLima(), primerTelefonoValido(), soles() (+16 more)

### Community 149 - "vercel.json"
Cohesion: 0.50
Nodes (3): headers, rewrites, $schema

### Community 151 - "documentos.models.ts"
Cohesion: 0.10
Nodes (16): AccionDocumento, AccionSunat, CatalogoMotivosNota, ComprobanteDeVenta, CorreoHistorial, EfectoNotaCredito, EnvioComprobante, EstadoAnulacion (+8 more)

### Community 155 - "EstadoOrden"
Cohesion: 0.16
Nodes (3): alternarOrden(), EstadoOrden, guardarOrden()

### Community 157 - "ProductoVenta"
Cohesion: 0.17
Nodes (5): EscaneoPendiente, buscarDuplicadoExacto(), ResultadoAltaRapida, ProductoVenta, ResultadoCodigo

### Community 159 - "ToastsComponent"
Cohesion: 0.19
Nodes (4): rutaSinConsulta(), temaDeUrl(), ToastsComponent, Aviso

### Community 160 - "calcularDelta"
Cohesion: 0.48
Nodes (3): calcularDelta(), DeltaReporte, formatoPorcentaje()

### Community 161 - "CategoriaTienda"
Cohesion: 0.15
Nodes (5): CategoriasGridComponent, ICONOS, TONOS, CategoriaTienda, FooterComponent

### Community 164 - "filtrarInstantaneo"
Cohesion: 0.43
Nodes (3): aMinusculas(), BusquedaPendiente, filtrarInstantaneo()

### Community 166 - "aNumero"
Cohesion: 0.23
Nodes (7): aNumero(), avisoPrecioBajoCosto(), esEnteroPositivo(), formatearMoneda(), textoCantidades(), validarAltaRapida(), validarCantidades()

### Community 169 - "borrador-ticket.ts"
Cohesion: 0.37
Nodes (13): borrarBorrador(), claveAlmacenamiento(), cotizacionValida(), EDAD_MAXIMA_BORRADOR_MS, esNumero(), esObjeto(), guardarBorrador(), idAlmacenValido() (+5 more)

### Community 170 - "ngsw-config.json"
Cohesion: 0.40
Nodes (4): assetGroups, index, navigationUrls, $schema

### Community 174 - "urlMedia"
Cohesion: 0.26
Nodes (5): dominio, ANCHOS_IMAGEN, srcsetImagen(), urlImagenAncho(), urlMedia()

### Community 176 - "orden-movil.component.ts"
Cohesion: 0.17
Nodes (4): ColumnaOrdenable, OrdenMovilComponent, SENTIDOS, SIN_ORDEN

### Community 177 - "hoja-comprobante.component.ts"
Cohesion: 0.18
Nodes (6): HojaComprobanteComponent, LOGO_OFICIAL_SRC, AVISO_BETA_HOJA, COLUMNAS_TABLA, HojaComprobante, VistaHoja

### Community 181 - "seccion-ficha.component.ts"
Cohesion: 0.23
Nodes (7): SeccionFichaComponent, avanceFicha(), CampoDeSeccion, EstadoSeccion, ResumenSeccion, resumirSeccion(), c()

### Community 182 - "guia-formulario.component.spec.ts"
Cohesion: 0.20
Nodes (4): CATALOGOS, guiaGuardada(), operacion(), CatalogosGuia

### Community 183 - ".confirmarPeligro"
Cohesion: 0.27
Nodes (8): armarConfirmacionPeligro(), ArticuloObjeto, ConfirmacionPeligro, limpio(), mayuscula(), PeligroComun, PeligroConfig, TEXTO_CONSERVAR

### Community 184 - "numero.directive.ts"
Cohesion: 0.27
Nodes (7): aTipo(), ErrorValidacionNumero, VacioNumero, ErrorNumero, esTipoNumero(), resolverReglas(), TipoNumero

### Community 186 - "fichas-abiertas.service.ts"
Cohesion: 0.27
Nodes (3): FichaConCambios, FichasAbiertasService, fichaSinCambiosGuard()

### Community 187 - "escapeHtmlAlerta"
Cohesion: 0.29
Nodes (3): textoUnidades(), escapeHtml(), escapeHtmlAlerta()

### Community 188 - "admin-routing.module.ts"
Cohesion: 0.33
Nodes (3): AdminModule, AdminRoutingModule, routes

### Community 189 - "server.ts"
Cohesion: 0.33
Nodes (5): express, angularApp, app, browserDistFolder, reqHandler

## Knowledge Gaps
- **665 isolated node(s):** `$schema`, `version`, `packageManager`, `newProjectRoot`, `projectType` (+660 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1785 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **62 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@angular/core` connect `@angular/core` to `caja-sesion.component.ts`, `campo-documento.component.ts`, `sidebar.component.ts`, `TemaService`, `tienda.models.ts`, `aviso-login.util.ts`, `recientes.util.ts`, `hoja-comprobante.model.ts`, `arqueo-caja-pagina.component.ts`, `reveal.directive.ts`, `doc.component.ts`, `component/pedidos/pedidos.component.ts`, `guias-remision.component.ts`, `cuentas-por-cobrar.component.ts`, `activacion-produccion.component.ts`, `contacto.component.ts`, `comprobante-detalle.component.ts`, `facturacion-sunat.component.ts`, `rxjs`, `ReporteMercadoComponent`, `NotificacionesComponent`, `error.interceptor.ts`, `CategoriaTienda`, `producto-rapido.component.ts`, `guia-remision.service.ts`, `orden-movil.component.ts`, `hoja-comprobante.component.ts`, `guia-formulario.component.ts`, `EtiquetasProductoComponent`, `seccion-ficha.component.ts`, `guia-formulario.component.spec.ts`, `package.json`, `numero.directive.ts`, `numero.directive.spec.ts`, `fichas-abiertas.service.ts`, `CheckoutComponent`, `admin-routing.module.ts`, `productos.component.ts`, `guias-remision.component.spec.ts`, `app.config.ts`, `roles.constants.ts`, `store.module.ts`, `catalogo.component.ts`, `CartService`, `avisos-panel.service.ts`, `AlertService`, `ficha.directive.ts`, `fiscal-estado.service.ts`, `ReporteProductosComponent`, `UbigeoBuscadorComponent`, `ventas.component.spec.ts`, `campo-errores.util.ts`, `dashboard.component.ts`, `filtros-url.ts`, `@angular/router`, `app.config.server.ts`, `VisorImagenComponent`, `reportes.component.ts`, `ReporteTiposComponent`, `SonidoCajaService`, `admin/template/header/header.component.ts`, `template.component.ts`, `ActualizacionAppService`, `ConectividadService`, `proveedores.component.ts`, `caja-arqueo.component.ts`?**
  _High betweenness centrality (0.181) - this node is a cross-community bridge._
- **What connects `$schema`, `version`, `packageManager` to the rest of the system?**
  _665 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `VentasComponent` be split into smaller, more focused modules?**
  _Cohesion score 0.04341926729986431 - nodes in this community are weakly interconnected._
- **Why does `mensajeDeError()` connect `mensajeDeError` to `.refrescarVista`, `CotizacionesComponent`, `caja-sesion.component.ts`, `VentasComponent`, `@angular/core`, `campo-documento.component.ts`, `.toast`, `LlaveAlertasSunatComponent`, `VentasHistorialComponent`, `arqueo-caja-pagina.component.ts`, `GuiaFormularioComponent`, `NotaCreditoAsistenteComponent`, `doc.component.ts`, `component/pedidos/pedidos.component.ts`, `guias-remision.component.ts`, `CajaSesionComponent`, `cuentas-por-cobrar.component.ts`, `GuiasRemisionComponent`, `ProductosComponent`, `.ingresarStock`, `.ngOnInit`, `RecepcionComponent`, `comprobante-detalle.component.ts`, `activacion-produccion.component.ts`, `facturacion-sunat.component.ts`, `FacturacionSunatComponent`, `EstadoCuentaComponent`, `ProductoVenta`, `rxjs`, `ComprobanteDetalleComponent`, `ReporteMercadoComponent`, `CajaArqueoComponent`, `VentasSinComprobanteComponent`, `CuentasPorCobrarComponent`, `producto-rapido.component.ts`, `StockComponent`, `PedidoDetalleComponent`, `ClientesComponent`, `DocComponent`, `guia-formulario.component.ts`, `FilaInventario`, `UsuariosComponent`, `EnviosSunatComponent`, `RolesComponent`, `CheckoutComponent`, `productos.component.ts`, `LoginComponent`, `.ejecutar`, `InventarioComponent`, `reveal.directive.ts`, `LotesSunatComponent`, `CartService`, `MarcasComponent`, `PerfilComponent`, `AlertService`, `ficha.directive.ts`, `AlmacenComponent`, `fiscal-estado.service.ts`, `.cargarMetodosPago`, `UbigeoBuscadorComponent`, `ProductosSinCodigoComponent`, `ArqueoCajaPaginaComponent`, `PedidosComponent`, `@angular/router`, `errorOperativo`, `ProveedoresComponent`, `ResumenDiarioConfigComponent`, `ProductoAdminService`, `Receptor`, `.getSesion`, `proveedores.component.ts`, `caja-arqueo.component.ts`?**
  _High betweenness centrality (0.136) - this node is a cross-community bridge._
- **Should `CotizacionesComponent` be split into smaller, more focused modules?**
  _Cohesion score 0.03876773970231914 - nodes in this community are weakly interconnected._
- **Why does `@angular/common` connect `@angular/core` to `caja-sesion.component.ts`, `campo-documento.component.ts`, `sidebar.component.ts`, `tienda.models.ts`, `arqueo-caja-pagina.component.ts`, `reveal.directive.ts`, `doc.component.ts`, `component/pedidos/pedidos.component.ts`, `guias-remision.component.ts`, `cuentas-por-cobrar.component.ts`, `mensajeDeError`, `activacion-produccion.component.ts`, `contacto.component.ts`, `comprobante-detalle.component.ts`, `facturacion-sunat.component.ts`, `rxjs`, `ReporteMercadoComponent`, `error.interceptor.ts`, `CategoriaTienda`, `producto-rapido.component.ts`, `guia-remision.service.ts`, `guia-formulario.component.ts`, `EtiquetasProductoComponent`, `package.json`, `CheckoutComponent`, `productos.component.ts`, `admin-routing.module.ts`, `roles.constants.ts`, `app.config.ts`, `store.module.ts`, `catalogo.component.ts`, `CartService`, `avisos-panel.service.ts`, `AlertService`, `fiscal-estado.service.ts`, `ReporteProductosComponent`, `ventas.component.spec.ts`, `dashboard.component.ts`, `@angular/router`, `VisorImagenComponent`, `reportes.component.ts`, `ReporteTiposComponent`, `admin/template/header/header.component.ts`, `template.component.ts`, `ActualizacionAppService`, `ConectividadService`, `proveedores.component.ts`, `caja-arqueo.component.ts`?**
  _High betweenness centrality (0.077) - this node is a cross-community bridge._
- **Should `campo-documento.component.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08245981830887492 - nodes in this community are weakly interconnected._