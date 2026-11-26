// Servidor estático mínimo del catálogo visual (Node puro, sin dependencias).
//
//   node catalogo-visual/servir.mjs [puerto=4310]
//
// - Solo escucha en 127.0.0.1.
// - Sirve la carpeta `ferreteria/` (la carpeta padre de este archivo), pero únicamente lo que el catálogo
//   necesita: catalogo-visual/, src/ (las hojas reales del panel), public/ y los paquetes de node_modules
//   que usa styles.css / angular.json.
// - `/fonts/<archivo>` se resuelve desde node_modules/@fontsource-variable/*/files, igual que el bloque
//   `assets` de angular.json (así fuentes.css funciona sin cambios).
// - No toca la red ni ninguna API: solo lee archivos.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUERTO = Number(process.argv[2] ?? process.env.CATALOGO_PUERTO ?? 4310);
const HOST = '127.0.0.1';

/** Carpetas servibles (relativas a ferreteria/). Todo lo demás da 404. */
const PERMITIDAS = [
  'catalogo-visual',
  'src',
  'public',
  'node_modules/bootstrap-icons',
  'node_modules/bootstrap/dist',
  'node_modules/tailwindcss',
  'node_modules/@angular/cdk',
  'node_modules/sweetalert2/dist',
  'node_modules/@fontsource-variable',
];

/** Familias de fuentes que angular.json copia a /fonts. */
const PAQUETES_FUENTES = ['inter', 'plus-jakarta-sans', 'jetbrains-mono'];

/**
 * CSS de componentes que la app encapsula (Angular emulado): sus reglas solo valen dentro de ese componente.
 * Aquí se sirven envueltas en `@scope (.ambito-<nombre>)`, así valen solo dentro del marco de la réplica y no
 * se filtran a las demás pantallas (p. ej. las reglas compactas de la ficha de Productos no deben tocar la de
 * Proveedores). `:host` pasa a `:scope` y `::ng-deep` desaparece. @keyframes y @font-face quedan fuera del @scope.
 */
const AMBITOS = {
  proveedores: 'src/app/admin/mantenimiento/component/proveedores/proveedores.component.css',
  productos: 'src/app/admin/mantenimiento/component/productos/productos.component.css',
};

function bloqueDesde(css, inicio) {
  // Devuelve el índice posterior a la llave que cierra el bloque cuya llave de apertura está en `inicio`.
  let nivel = 0;
  for (let i = inicio; i < css.length; i++) {
    if (css[i] === '{') nivel++;
    else if (css[i] === '}' && --nivel === 0) return i + 1;
  }
  return css.length;
}

function envolverEnAmbito(css, nombre) {
  const limpio = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const fuera = [];
  let dentro = '';
  let pos = 0;
  const re = /@(keyframes|-webkit-keyframes|font-face|property)\b[^{]*\{/g;
  let m;
  while ((m = re.exec(limpio))) {
    const fin = bloqueDesde(limpio, m.index + m[0].length - 1);
    dentro += limpio.slice(pos, m.index);
    fuera.push(limpio.slice(m.index, fin));
    pos = fin;
    re.lastIndex = fin;
  }
  dentro += limpio.slice(pos);
  dentro = dentro.replace(/:host\s+::ng-deep\s+/g, ':scope ').replace(/::ng-deep\s*/g, '').replace(/:host\b/g, ':scope');
  return fuera.join('\n') + '\n@scope (.ambito-' + nombre + ') {\n' + dentro + '\n}\n';
}

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

function dentro(base, destino) {
  const rel = path.relative(base, destino);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function resolverRuta(urlPath) {
  let ruta;
  try {
    ruta = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (ruta.includes('\0')) return null;
  if (ruta === '/') ruta = '/catalogo-visual/index.html';

  // /fonts/<archivo> → node_modules/@fontsource-variable/<paquete>/files/<archivo>
  if (ruta.startsWith('/fonts/')) {
    const archivo = path.basename(ruta);
    for (const paquete of PAQUETES_FUENTES) {
      const candidato = path.join(RAIZ, 'node_modules/@fontsource-variable', paquete, 'files', archivo);
      if (fs.existsSync(candidato)) return candidato;
    }
    return null;
  }

  const destino = path.resolve(RAIZ, '.' + ruta);
  if (!dentro(RAIZ, destino)) return null;
  const rel = path.relative(RAIZ, destino).split(path.sep).join('/');
  if (!PERMITIDAS.some((p) => rel === p || rel.startsWith(p + '/'))) return null;
  return destino;
}

const servidor = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405).end();
    return;
  }
  const { pathname } = new URL(req.url ?? '/', 'http://127.0.0.1');
  const ambito = pathname.match(/^\/ambito\/([a-z-]+)\.css$/);
  if (ambito && AMBITOS[ambito[1]]) {
    const css = envolverEnAmbito(fs.readFileSync(path.join(RAIZ, AMBITOS[ambito[1]]), 'utf8'), ambito[1]);
    res.writeHead(200, { 'Content-Type': TIPOS['.css'], 'Cache-Control': 'no-store' }).end(css);
    return;
  }
  let archivo = resolverRuta(pathname);
  if (archivo && fs.existsSync(archivo) && fs.statSync(archivo).isDirectory()) archivo = path.join(archivo, 'index.html');
  if (!archivo || !fs.existsSync(archivo) || !fs.statSync(archivo).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('No encontrado: ' + pathname);
    return;
  }
  const tipo = TIPOS[path.extname(archivo).toLowerCase()] ?? 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': tipo, 'Cache-Control': 'no-store' });
  if (req.method === 'HEAD') res.end();
  else fs.createReadStream(archivo).pipe(res);
});

servidor.on('error', (e) => {
  console.error('No se pudo abrir el puerto ' + PUERTO + ': ' + e.message);
  process.exit(1);
});

servidor.listen(PUERTO, HOST, () => {
  console.log('Catálogo visual en http://' + HOST + ':' + PUERTO + '/  (Ctrl+C para cerrar)');
});

for (const senal of ['SIGINT', 'SIGTERM']) process.on(senal, () => servidor.close(() => process.exit(0)));
