/* ===========================================================================
   Catálogo visual · comportamiento de la página (sin Angular ni dependencias)

   1. Tema claro/oscuro: <html data-tema="oscuro">, igual que la aplicación (index.html + TemaService).
      Admite ?tema=claro|oscuro y recuerda la elección en este navegador.
   2. Estados fijados: copia cada regla real con :hover, :focus, :focus-visible y :active a una clase de
      apoyo (.es-hover, .es-foco, .es-activo) para poder mostrar el estado sin tocar el ratón. Se hace con
      las reglas ya cargadas, así que sigue a las hojas reales sin copiar valores.
   3. Genera las rejillas repetitivas (botones, filas de tabla, iconos) y calcula las razones de contraste
      de la paleta con la misma fórmula WCAG que herramientas/contraste-tokens.mjs.
   =========================================================================== */
(() => {
  'use strict';

  /* ── Utilidades de color y contraste (WCAG 2.x) ─────────────────────────── */
  function analizarColor(texto) {
    const t = String(texto || '').trim().toLowerCase();
    let m = t.match(/^#([0-9a-f]{3,8})$/);
    if (m) {
      let h = m[1];
      if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
      const n = (i) => parseInt(h.slice(i, i + 2), 16);
      return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
    }
    m = t.match(/^rgba?\(([^)]+)\)$/);
    if (m) {
      const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
      return { r: p[0], g: p[1], b: p[2], a: p[3] === undefined ? 1 : p[3] > 1 ? p[3] / 100 : p[3] };
    }
    m = t.match(/^color\(srgb ([^)]+)\)$/);
    if (m) {
      const p = m[1].split(/[\s/]+/).filter(Boolean).map(parseFloat);
      return { r: p[0] * 255, g: p[1] * 255, b: p[2] * 255, a: p[3] === undefined ? 1 : p[3] };
    }
    return null;
  }
  function componer(c, fondo) {
    if (c.a >= 1) return c;
    return { r: c.r * c.a + fondo.r * (1 - c.a), g: c.g * c.a + fondo.g * (1 - c.a), b: c.b * c.a + fondo.b * (1 - c.a), a: 1 };
  }
  function luminancia({ r, g, b }) {
    const f = (v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }
  function razon(a, b) {
    const la = luminancia(a);
    const lb = luminancia(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }
  const fmt = (n) => n.toFixed(2).replace('.', ',');
  const clase = (r) => (r >= 4.5 ? 'si' : r >= 3 ? 'borde' : 'no');
  const hexDe = (c) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const BLANCO = { r: 255, g: 255, b: 255, a: 1 };

  const $ = (sel, raiz = document) => raiz.querySelector(sel);
  const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];

  /** Valor de un token (o color literal) tal como lo ve un elemento. */
  function colorDe(valor, contexto) {
    if (valor.startsWith('--')) {
      const v = getComputedStyle(contexto).getPropertyValue(valor).trim();
      return analizarColor(v);
    }
    return analizarColor(valor);
  }

  /* ── 1 · Tema ───────────────────────────────────────────────────────────── */
  const raiz = document.documentElement;
  function fijarTema(t) {
    raiz.setAttribute('data-tema', t);
    const caja = $('#cat-oscuro');
    if (caja) caja.checked = t === 'oscuro';
  }
  (function iniciarTema() {
    const url = new URLSearchParams(location.search).get('tema');
    let guardado = null;
    try { guardado = localStorage.getItem('cat.tema'); } catch { /* sin almacenamiento */ }
    fijarTema(url === 'oscuro' || url === 'claro' ? url : guardado === 'oscuro' ? 'oscuro' : 'claro');
    const caja = $('#cat-oscuro');
    if (caja) {
      caja.addEventListener('change', () => {
        const t = caja.checked ? 'oscuro' : 'claro';
        fijarTema(t);
        try { localStorage.setItem('cat.tema', t); } catch { /* sin almacenamiento */ }
        pintarContrastes();
      });
    }
  })();

  /* ── 2 · Estados fijados a partir de las reglas reales ──────────────────── */
  const REEMPLAZOS = [
    [/:hover(?![\w-])/g, '.es-hover'],
    [/:focus-visible(?![\w-])/g, '.es-foco'],
    [/:focus(?![\w-])/g, '.es-foco'],
    [/:active(?![\w-])/g, '.es-activo'],
  ];
  function selectorFijado(sel) {
    // Se enmascara lo que va entre paréntesis (:not(:hover), :is(…)) para tocar solo el selector exterior.
    const guardados = [];
    let t = sel;
    let previo;
    do {
      previo = t;
      t = t.replace(/\(([^()]*)\)/g, (_, dentro) => '\u0001' + (guardados.push(dentro) - 1) + '\u0002');
    } while (t !== previo);
    let cambio = false;
    for (const [re, por] of REEMPLAZOS) {
      const nuevo = t.replace(re, por);
      if (nuevo !== t) cambio = true;
      t = nuevo;
    }
    if (!cambio) return null;
    let resto;
    do {
      resto = t;
      t = t.replace(/\u0001(\d+)\u0002/g, (_, i) => '(' + guardados[Number(i)] + ')');
    } while (t !== resto);
    return t;
  }
  function recorrer(reglas, contenedor) {
    for (let i = reglas.length - 1; i >= 0; i--) {
      const r = reglas[i];
      if (r instanceof CSSStyleRule) {
        const nuevo = selectorFijado(r.selectorText);
        if (nuevo) {
          try { contenedor.insertRule(nuevo + '{' + r.style.cssText + '}', i + 1); } catch { /* regla no copiable */ }
        }
      } else if (r instanceof CSSImportRule) {
        if (r.styleSheet) recorrer(r.styleSheet.cssRules, r.styleSheet);
      } else if (r.cssRules && !(r instanceof CSSKeyframesRule)) {
        recorrer(r.cssRules, r);
      }
    }
  }
  function fijarEstados() {
    for (const hoja of document.styleSheets) {
      try { recorrer(hoja.cssRules, hoja); } catch { /* hoja de otro origen */ }
    }
  }

  /* ── 3a · Botones ───────────────────────────────────────────────────────── */
  const ESTADOS_BTN = [
    ['normal', ''], ['hover', 'es-hover'], ['foco', 'es-foco'], ['pulsado', 'es-activo'], ['apagado', 'apagado'], ['cargando', 'cargando'],
  ];
  const VARIANTES_BTN = [
    { nombre: 'Principal', clase: 'adm-btn--primario', icono: 'bi-check-lg', texto: 'Aceptar' },
    { nombre: 'Guardar', clase: 'adm-btn--primario adm-btn--guardar', icono: 'bi-check-lg', texto: 'Guardar', guardar: true },
    { nombre: 'Secundario', clase: 'adm-btn--suave', icono: 'bi-arrow-clockwise', texto: 'Actualizar' },
    { nombre: 'Editar', clase: 'adm-btn--suave adm-btn--editar', icono: 'bi-pencil', texto: 'Editar' },
    { nombre: 'Cancelar', clase: 'adm-btn--suave adm-btn--cancelar', icono: 'bi-x-lg', texto: 'Cancelar' },
    { nombre: 'Eliminar', clase: 'adm-btn--peligro', icono: 'bi-trash', texto: 'Eliminar' },
    { nombre: 'Fantasma', clase: 'adm-btn--fantasma', texto: 'Cerrar' },
    { nombre: 'Solo icono', icono_solo: true },
  ];
  function rejillaBotones(destino) {
    const prop = destino.dataset.modo === 'prop';
    const celdas = ['<span></span>'];
    for (const [nombre] of ESTADOS_BTN) celdas.push('<span class="cat-cab">' + nombre + '</span>');
    for (const v of VARIANTES_BTN) {
      celdas.push('<span class="cat-fila-nombre">' + v.nombre + '</span>');
      for (const [estado, extra] of ESTADOS_BTN) {
        if (v.icono_solo) {
          const dis = estado === 'apagado' ? ' disabled' : '';
          const x = extra && !['apagado', 'cargando'].includes(estado) ? ' ' + extra : '';
          celdas.push(estado === 'cargando'
            ? '<span class="cat-nunca">—</span>'
            : '<button type="button" class="adm-btn-icono adm-btn-icono--primario' + x + '"' + dis + ' aria-label="Editar"><i class="bi bi-pencil" aria-hidden="true"></i></button>');
          continue;
        }
        if (estado === 'cargando') {
          if (!v.guardar) { celdas.push('<span class="cat-nunca">—</span>'); continue; }
          celdas.push(prop
            ? '<button type="button" class="adm-btn ' + v.clase + ' adm-btn--cargando" aria-busy="true"><i class="bi bi-arrow-repeat adm-girando" aria-hidden="true"></i> Guardando…</button>'
            : '<button type="button" class="adm-btn ' + v.clase + '" disabled><i class="bi bi-arrow-repeat adm-girando" aria-hidden="true"></i> Guardando…</button>');
          continue;
        }
        if (estado === 'apagado') {
          if (prop && v.guardar) { celdas.push('<span class="cat-nunca">nunca se apaga</span>'); continue; }
          celdas.push('<button type="button" class="adm-btn ' + v.clase + '" disabled>' + (v.icono ? '<i class="bi ' + v.icono + '" aria-hidden="true"></i> ' : '') + v.texto + '</button>');
          continue;
        }
        celdas.push('<button type="button" class="adm-btn ' + v.clase + (extra ? ' ' + extra : '') + '">' + (v.icono ? '<i class="bi ' + v.icono + '" aria-hidden="true"></i> ' : '') + v.texto + '</button>');
      }
    }
    destino.innerHTML = celdas.join('');
  }

  /* ── 3b · Tabla de muestra ──────────────────────────────────────────────── */
  const FILAS = [
    { n: 'Cemento Sol tipo I 42,5 kg', sku: 'CEM-01', cat: 'Cemento y agregados', stock: 120, precio: '28.90', estado: 'normal', rotulo: 'normal' },
    { n: 'Tubo PVC desagüe 4 pulg × 3 m', sku: 'TUB-4X3', cat: 'Tuberías y conexiones', stock: 45, precio: '38.50', estado: 'seleccionada', rotulo: 'seleccionada' },
    { n: 'Martillo de uña 16 oz', sku: 'MAR-16', cat: 'Herramientas', stock: 18, precio: '32.00', estado: 'nueva', rotulo: 'recién creada' },
    { n: 'Alicate universal 8 pulg', sku: 'ALI-8', cat: 'Herramientas', stock: 17, precio: '27.50', estado: 'cambiada', rotulo: 'cambió sola' },
    { n: 'Cable THW 14 AWG × 100 m', sku: 'CAB-14', cat: 'Electricidad', stock: 6, precio: '189.00', estado: 'saliendo', rotulo: 'eliminándose' },
  ];
  function filasTabla(destino, prop) {
    destino.innerHTML = FILAS.map((f) => {
      let clasesFila = '';
      let clasesStock = '';
      let rotulo = f.rotulo;
      if (f.estado === 'seleccionada') clasesFila = 'adm-fila--seleccionada';
      if (f.estado === 'nueva') clasesFila = 'adm-recien-creado';
      if (f.estado === 'cambiada') {
        if (prop) { clasesFila = 'fx-fila--cambiada'; clasesStock = 'fx-celda-cambiada'; } else rotulo = 'cambió: igual';
      }
      if (f.estado === 'saliendo') {
        if (prop) clasesFila = 'fx-fila--saliendo'; else rotulo = 'se va de golpe';
      }
      return '<tr class="' + clasesFila + '" data-rotulo="' + rotulo + '">'
        + '<td><div class="adm-tabla__principal">' + f.n + '</div><div class="adm-tabla__secundario"><span class="adm-tabla__mono">' + f.sku + '</span></div></td>'
        + '<td>' + f.cat + '</td>'
        + '<td class="adm-num ' + clasesStock + '"><span class="adm-insignia adm-insignia--neutra">' + f.stock + '</span></td>'
        + '<td class="adm-num">S/ ' + f.precio + '</td>'
        + '<td class="adm-centro"><div class="adm-tabla__acciones" style="display:inline-flex;gap:2px">'
        + '<button type="button" class="adm-btn-icono" aria-label="Ver"><i class="bi bi-eye"></i></button>'
        + '<button type="button" class="adm-btn-icono adm-btn-icono--primario" aria-label="Editar"><i class="bi bi-pencil"></i></button>'
        + '<button type="button" class="adm-btn-icono adm-btn-icono--peligro" aria-label="Eliminar"><i class="bi bi-trash"></i></button>'
        + '</div></td></tr>';
    }).join('');
  }
  function rotularFilas() {
    $$('.cat-tabla-marco').forEach((marco) => {
      $$('.cat-rotulo-fila', marco).forEach((e) => e.remove());
      const caja = marco.getBoundingClientRect();
      $$('tbody tr[data-rotulo]', marco).forEach((tr) => {
        const r = tr.getBoundingClientRect();
        const etiqueta = document.createElement('span');
        etiqueta.className = 'cat-rotulo-fila';
        etiqueta.textContent = tr.dataset.rotulo;
        etiqueta.style.top = r.top - caja.top + r.height / 2 + 'px';
        marco.appendChild(etiqueta);
      });
    });
  }

  /* ── 3c · Iconos (los 40 más usados del panel, contados el 25/11 con grep en admin/ y shared/) ── */
  const ICONOS = [
    ['bi-arrow-repeat', 144], ['bi-arrow-clockwise', 72], ['bi-x-lg', 53], ['bi-exclamation-circle', 50], ['bi-exclamation-triangle', 42],
    ['bi-search', 39], ['bi-cloud-slash', 31], ['bi-info-circle', 30], ['bi-check2-circle', 28], ['bi-receipt', 26],
    ['bi-building', 24], ['bi-plus-lg', 22], ['bi-exclamation-octagon', 22], ['bi-check-lg', 20], ['bi-hourglass-split', 19],
    ['bi-x-circle', 18], ['bi-pencil', 16], ['bi-bag-check', 16], ['bi-arrow-right', 16], ['bi-truck', 15],
    ['bi-cash-coin', 15], ['bi-chevron-right', 14], ['bi-box-seam', 14], ['bi-trash', 13], ['bi-person', 13],
    ['bi-download', 13], ['bi-chevron-left', 13], ['bi-cash-stack', 13], ['bi-x-octagon', 12], ['bi-send', 12],
    ['bi-lock', 12], ['bi-file-earmark-text', 12], ['bi-file-earmark-pdf', 12], ['bi-eraser', 12], ['bi-clock-history', 12],
    ['bi-shop', 11], ['bi-upc-scan', 10], ['bi-calculator', 10], ['bi-people', 9], ['bi-funnel', 9],
  ];
  /** Equivalencias de iconos-equivalencias.json: { "bi-x": "ph-y" | null } */
  async function cargarEquivalencias() {
    try {
      const r = await fetch('/catalogo-visual/iconos-equivalencias.json', { cache: 'no-store' });
      return await r.json();
    } catch {
      return {};
    }
  }
  function rejillaIconos(destino, equivalencias) {
    const sinEquivalente = ICONOS.filter(([n]) => !equivalencias[n]).length;
    destino.innerHTML = ICONOS.map(([n, usos], i) => {
      const ph = equivalencias[n];
      return '<div class="cat-icono"><span class="cat-icono__bi"><i class="bi ' + n + '" aria-hidden="true"></i></span>'
        + '<span class="cat-icono__nombre">' + n + '<br><b>' + (ph || 'sin equivalente') + '</b><small>' + (i + 1) + '.º · ' + usos + ' usos</small></span>'
        + (ph
          ? '<span class="cat-icono__ph"><i class="ph ' + ph + '" aria-hidden="true"></i></span>'
          : '<span class="cat-icono__ph cat-icono__ph--nulo" title="Se conserva el de Bootstrap">se conserva</span>')
        + '</div>';
    }).join('');
    const resumen = $('#cat-iconos-resumen');
    if (resumen) resumen.textContent = 'Bootstrap Icons (hoy) · Phosphor regular (propuesta) · ' + (ICONOS.length - sinEquivalente) + ' de ' + ICONOS.length + ' con equivalente, ' + sinEquivalente + ' sin él';
  }
  const ACCIONES = [
    ['Guardar', 'bi-check-lg', 'ph-check'], ['Crear', 'bi-plus-lg', 'ph-plus'], ['Editar', 'bi-pencil', 'ph-pencil-simple'],
    ['Eliminar', 'bi-trash', 'ph-trash'], ['Cancelar', 'bi-x-lg', 'ph-x'], ['Recargar', 'bi-arrow-clockwise', 'ph-arrow-clockwise'],
    ['Buscar', 'bi-search', 'ph-magnifying-glass'], ['Cerrar', 'bi-x-lg', 'ph-x'], ['Cargando', 'bi-arrow-repeat', 'ph-circle-notch'],
  ];
  function rejillaAcciones(destino) {
    destino.innerHTML = ACCIONES.map(([nombre, bi, ph]) => {
      const giro = nombre === 'Cargando' ? ' cat-giro' : '';
      return '<div class="cat-accion"><span class="cat-accion__nombre">' + nombre + '</span>'
        + '<div class="cat-accion__pesos">'
        + '<span><i class="bi ' + bi + giro + '" aria-hidden="true"></i><small>Bootstrap</small></span>'
        + '<span><i class="ph ' + ph + giro + '" aria-hidden="true"></i><small>regular</small></span>'
        + '<span><i class="ph-fill ' + ph + giro + '" aria-hidden="true"></i><small>relleno</small></span>'
        + '<span><i class="ph-duotone ' + ph + giro + '" aria-hidden="true"></i><small>dos tonos</small></span>'
        + '</div></div>';
    }).join('');
  }

  /* ── 3d · Paleta ────────────────────────────────────────────────────────── */
  const PASOS = {
    oro: ['fondo tenue', 'relleno suave, chip', 'relleno de acción', 'texto y enlace', 'texto sobre 1–2'],
    platino: ['fondo tenue', 'cabecera, chip', 'separador', 'borde e icono', 'texto sobre 1–2'],
    grafito: ['papel', 'borde', 'tenue', 'texto suave', 'texto'],
  };
  function referencia(tipo, contexto) {
    if (tipo === 'claro') return { plano: analizarColor('#ffffff'), tinta: analizarColor('#1f201f') };
    if (tipo === 'oscuro') return { plano: analizarColor('#1f201f'), tinta: analizarColor('#eceae4') };
    return { plano: colorDe('--adm-superficie', contexto), tinta: colorDe('--adm-texto', contexto) };
  }
  function pintarMuestra(el, token, paso, usoPaso, ref) {
    el.style.background = 'var(' + token + ')';
    const color = componer(analizarColor(getComputedStyle(el).backgroundColor), BLANCO);
    const letra = razon(color, analizarColor('#ffffff')) >= razon(color, analizarColor('#1f201f')) ? '#ffffff' : '#1f201f';
    el.style.color = letra;
    const sobreFondo = razon(color, ref.plano);
    const conLetra = razon(color, ref.tinta);
    el.innerHTML = '<div><div class="cat-muestra__paso">' + paso + '</div><div class="cat-muestra__hex">' + hexDe(color) + '</div>'
      + '<div style="font-size:10.5px;opacity:.9">' + usoPaso + '</div></div>'
      + '<div class="cat-razon" style="--cat-plano:' + hexDe(ref.plano) + ';--cat-tinta:' + hexDe(ref.tinta) + '">'
      + '<span class="' + clase(sobreFondo) + '" title="Razón de contraste de este tono contra el fondo">fondo <b>' + fmt(sobreFondo) + '</b></span>'
      + '<span class="' + clase(conLetra) + '" title="Razón de contraste con la letra del panel encima">letra <b>' + fmt(conLetra) + '</b></span></div>';
  }
  function construirPaletaPropuesta() {
    const propuesta = $('.propuesta .cat-paleta');
    if (!propuesta) return;
    $$('.cat-metal[data-metal]', propuesta).forEach((bloque) => {
      const metal = bloque.dataset.metal;
      $$('.cat-escala', bloque).forEach((fila) => {
        const tema = fila.dataset.ref;
        fila.innerHTML = '';
        for (let paso = 1; paso <= 5; paso++) {
          const m = document.createElement('div');
          m.className = 'cat-muestra';
          fila.appendChild(m);
          pintarMuestra(m, '--' + metal + '-' + tema + '-' + paso, paso, PASOS[metal][paso - 1], referencia(tema, propuesta));
        }
      });
    });
  }
  function paletaHoy() {
    const lienzo = $('.cat-hoy .cat-paleta');
    if (!lienzo) return;
    const ref = referencia('activo', lienzo);
    $$('.cat-muestra', lienzo).forEach((m) => {
      pintarMuestra(m, m.dataset.token, m.dataset.paso, m.dataset.token.replace('--adm-', ''), ref);
    });
  }

  const PARES_HOY = [
    ['Texto suave sobre la superficie', '--adm-texto-suave', '--adm-superficie', 4.5],
    ['Texto tenue (ayudas, placeholders)', '--adm-texto-tenue', '--adm-superficie', 4.5],
    ['Oro de texto sobre la superficie', '--adm-marca-texto', '--adm-superficie', 4.5],
    ['Oro de marca como icono o filo', '--adm-marca', '--adm-superficie', 3],
    ['Borde de un campo (platino 4)', '--adm-borde-control', '--adm-superficie', 3],
    ['Letra grafito sobre botón de oro', '--adm-sobre-oro', '--adm-marca', 4.5],
    ['Cabecera de tabla: platino 5 sobre platino 2', '--adm-platino-5', '--adm-platino-2', 4.5],
    ['Anillo de foco (oro 5)', '--adm-foco', '--adm-superficie', 3],
    ['Insignia de oro: oro 5 sobre oro 1', '--adm-oro-5', '--adm-oro-1', 4.5],
    ['Interruptor apagado', '--adm-interruptor-off', '--adm-superficie', 3],
  ];
  // [nombre, fg(oro/platino…) por tema, bg por tema, mínimo]; «{t}» se reemplaza por claro u oscuro
  const PARES_PROP = [
    ['Oro 4 como texto sobre el fondo', '--oro-{t}-4', 'plano', 4.5],
    ['Oro 5 sobre oro 1 (texto de chip)', '--oro-{t}-5', '--oro-{t}-1', 4.5],
    ['Letra grafito sobre relleno de oro 3 (botón guardar)', '#1f201f', '--oro-{t}-3', 4.5],
    ['Platino 4 como borde de campo', '--platino-{t}-4', 'plano', 3],
    ['Platino 5 sobre platino 2 (cabecera de tabla)', '--platino-{t}-5', '--platino-{t}-2', 4.5],
    ['Platino 5 sobre platino 1 (ayudas y pie de ficha)', '--platino-{t}-5', '--platino-{t}-1', 4.5],
    ['Oro 3 como icono o filo sobre el fondo', '--oro-{t}-3', 'plano', 3],
    ['Anillo de foco (oro 5) sobre el fondo', '--oro-{t}-5', 'plano', 3],
    ['Texto tenue (placeholders) sobre superficie 2', 'tenue', 'superficie2', 4.5],
  ];
  function celdaPar(fg, bg) {
    return '<span class="cat-par-muestra" style="color:' + hexDe(fg) + ';background:' + hexDe(bg) + '">Aa 0</span>';
  }
  function pintarPares() {
    const hoy = $('#pares-hoy');
    const prop = $('#pares-prop');
    const ctxHoy = $('.cat-hoy .cat-paleta');
    const ctxProp = $('.propuesta .cat-paleta');
    if (hoy && ctxHoy) {
      hoy.innerHTML = PARES_HOY.map(([nombre, fgT, bgT, min]) => {
        const fg = componer(colorDe(fgT, ctxHoy), colorDe(bgT, ctxHoy));
        const bg = colorDe(bgT, ctxHoy);
        const r = razon(fg, bg);
        const ok = r >= min;
        return '<tr><td>' + nombre + '</td><td>' + celdaPar(fg, bg) + '</td><td><b>' + fmt(r) + '</b></td><td>' + fmt(min) + '</td><td class="cat-veredicto ' + (ok ? 'si' : 'no') + '">' + (ok ? 'pasa' : 'no pasa') + '</td></tr>';
      }).join('');
    }
    if (prop && ctxProp) {
      prop.innerHTML = PARES_PROP.map(([nombre, fgT, bgT, min]) => {
        let celdas = '';
        for (const t of ['claro', 'oscuro']) {
          const plano = analizarColor(t === 'claro' ? '#ffffff' : '#1f201f');
          const fgToken = fgT === 'tenue' ? '--texto-tenue-' + t : fgT.replace('{t}', t);
          const bgToken = bgT === 'plano' ? (t === 'claro' ? '#ffffff' : '#1f201f')
            : bgT === 'superficie2' ? (t === 'claro' ? '#faf9f6' : '#1a1b1a') : bgT.replace('{t}', t);
          const fg = colorDe(fgToken, ctxProp);
          const bg = colorDe(bgToken, ctxProp) || plano;
          const r = razon(fg, bg);
          celdas += '<td>' + celdaPar(fg, bg) + '</td><td><b class="cat-veredicto ' + (r >= min ? 'si' : 'no') + '">' + fmt(r) + '</b></td>';
        }
        return '<tr><td>' + nombre + '</td>' + celdas + '<td>' + fmt(min) + '</td></tr>';
      }).join('');
    }
  }
  function pintarContrastes() {
    // El valor de los tokens activos cambia con el tema: se recalcula lo que depende de él
    requestAnimationFrame(() => { paletaHoy(); pintarPares(); rotularFilas(); });
  }

  /* ── 3e · Sección «Letra»: la misma muestra en cada opción ─────────────── */
  function muestrasDeLetra() {
    const molde = $('#cat-muestra-letra');
    if (!molde) return;
    $$('[data-muestra]').forEach((destino) => {
      destino.innerHTML = '';
      destino.appendChild(molde.content.cloneNode(true));
    });
  }

  /* ── Arranque ───────────────────────────────────────────────────────────── */
  async function arrancar() {
    const equivalencias = await cargarEquivalencias();
    fijarEstados();
    muestrasDeLetra();
    $$('.cat-rejilla-btn').forEach(rejillaBotones);
    filasTabla($('#tabla-hoy'), false);
    filasTabla($('#tabla-prop'), true);
    rejillaIconos($('#cat-iconos'), equivalencias);
    rejillaAcciones($('#cat-acciones'));
    construirPaletaPropuesta();
    paletaHoy();
    pintarPares();
    const listo = () => {
      rotularFilas();
      raiz.dataset.listo = '1';
    };
    (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(() => requestAnimationFrame(listo));
  }
  window.addEventListener('resize', rotularFilas);
  if (document.readyState === 'complete') arrancar();
  else window.addEventListener('load', arrancar);
})();
