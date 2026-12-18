/* Arranque de la tienda (18/12/2026)
 *
 *   node servidor.js
 *
 * Arranca la tienda (tienda.js) como un proceso aparte y le pasa todas las visitas. Además:
 *  - Atiende /admin/versiones/: cambiar la tienda con el JSON de una IA, ver y editar sus archivos, volver a cualquier
 *    versión anterior y descargar el código. Funciona aunque un cambio haya roto la tienda o el panel.
 *  - Si un cambio toca el servidor, reinicia la tienda y revisa que vuelva a andar. Si en 30 segundos no responde,
 *    vuelve solo a la versión anterior (nucleo/versiones.js).
 *  - Si la tienda se cae, la vuelve a arrancar.
 *
 * Este archivo, nucleo/versiones.js y publico/versiones/ no se pueden cambiar desde el panel: son lo que permite volver
 * atrás. Solo usan lo que trae Node.
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { fork } = require('child_process');
const versiones = require('./nucleo/versiones');

const { env, APP, DATOS } = versiones;
const PORT = Number(env('PORT', '3000'));
const HOST = env('HOST', '127.0.0.1');
const BASE_URL = env('BASE_URL', `http://localhost:${PORT}`).replace(/\/+$/, '');
const PAGINA = path.join(APP, 'publico', 'versiones');
const SUBIDAS = path.join(DATOS, 'subidas');
const TOKEN = crypto.randomBytes(24).toString('hex');
const log = (...a) => console.log('[arranque]', ...a);

/* ---------- La tienda, como proceso aparte ---------- */
let hijo = null;
let puertoHijo = 0;
let lista = false;
let reiniciando = false;
let saliendo = false;
let caidas = [];
let ultimoResultado = null; // { n, ok, motivo, fecha } del último cambio probado

function arrancarTienda() {
  const prueba = versiones.pendiente();
  lista = false;
  hijo = fork(path.join(APP, 'tienda.js'), [], {
    cwd: APP,
    stdio: 'inherit',
    env: { ...process.env, TB_ARRANQUE: '1', TB_INTERNO: TOKEN, PORT: String(PORT), BASE_URL },
  });
  const este = hijo;
  let timer = null;
  let terminado = false;
  const fallo = motivo => {
    if (terminado) return;
    terminado = true;
    clearTimeout(timer);
    log(`El cambio ${prueba.n} no deja arrancar la tienda (${motivo}). Vuelvo a la versión anterior.`);
    try { versiones.revertirPendiente(motivo); } catch (err) { log('No se pudo volver atrás:', err.message); }
    ultimoResultado = { n: prueba.n, ok: false, motivo, fecha: new Date().toISOString() };
    if (este.exitCode === null && este.signalCode === null) { reiniciando = true; este.kill('SIGKILL'); } else arrancarTienda();
  };
  if (prueba) {
    log(`Probando el cambio ${prueba.n}…`);
    timer = setTimeout(() => fallo('no respondió en 30 segundos'), 30000);
  }
  este.on('message', m => {
    if (!m || !m.listo) return;
    puertoHijo = m.puerto;
    lista = true;
    if (!prueba) return;
    // Se pide la página principal: si responde sin error, el cambio queda
    const req = http.get({ host: '127.0.0.1', port: puertoHijo, path: '/', timeout: 15000, headers: { 'user-agent': 'arranque (prueba)' } }, r => {
      r.resume();
      if (r.statusCode >= 500) return fallo(`la página principal dio error ${r.statusCode}`);
      if (terminado) return;
      terminado = true;
      clearTimeout(timer);
      versiones.confirmar();
      ultimoResultado = { n: prueba.n, ok: true, fecha: new Date().toISOString() };
      log(`El cambio ${prueba.n} anda: queda.`);
    });
    req.on('timeout', () => req.destroy(new Error('tiempo agotado')));
    req.on('error', err => fallo(`la página principal no respondió (${err.message})`));
  });
  este.on('exit', (code, signal) => {
    clearTimeout(timer);
    if (hijo === este) { hijo = null; lista = false; }
    if (saliendo) return process.exit(0);
    if (reiniciando) { reiniciando = false; return arrancarTienda(); }
    if (prueba && !terminado) return fallo(`se cerró al arrancar (${signal || `código ${code}`})`);
    // Se cayó: vuelve a arrancar. Si se cae muchas veces seguidas, espera un poco más (la página de versiones sigue andando)
    const ahora = Date.now();
    caidas = caidas.filter(t => ahora - t < 60000).concat(ahora);
    const espera = caidas.length > 5 ? 30000 : 1500;
    log(`La tienda se cerró (${signal || `código ${code}`}). Vuelve a arrancar en ${espera / 1000} s.`);
    setTimeout(() => { if (!hijo && !saliendo) arrancarTienda(); }, espera);
  });
}

function reiniciarTienda() {
  if (!hijo) return arrancarTienda();
  reiniciando = true;
  lista = false;
  const este = hijo;
  este.kill('SIGTERM');
  setTimeout(() => { if (este.exitCode === null && este.signalCode === null) este.kill('SIGKILL'); }, 8000).unref();
}

// Pedido a la tienda (productos y textos de una versión)
function interno(metodo, ruta, cuerpo) {
  return new Promise((ok, mal) => {
    if (!lista) return mal(Object.assign(new Error('La tienda se está reiniciando. Probá de nuevo en unos segundos.'), { status: 503 }));
    const data = cuerpo === undefined ? null : Buffer.from(JSON.stringify(cuerpo));
    const req = http.request({
      host: '127.0.0.1', port: puertoHijo, path: ruta, method: metodo, timeout: 60000,
      headers: { 'x-tb-interno': TOKEN, ...(data ? { 'content-type': 'application/json', 'content-length': data.length } : {}) },
    }, res => {
      const partes = [];
      res.on('data', c => partes.push(c));
      res.on('end', () => {
        let out = {};
        try { out = JSON.parse(Buffer.concat(partes).toString('utf8')); } catch {}
        if (res.statusCode >= 400) return mal(Object.assign(new Error(out.error || `La tienda respondió con error ${res.statusCode}`), { status: res.statusCode }));
        ok(out);
      });
    });
    req.on('timeout', () => req.destroy(new Error('La tienda no respondió a tiempo')));
    req.on('error', mal);
    if (data) req.write(data);
    req.end();
  });
}

/* ---------- Respuestas ---------- */
const BASE_HEADERS = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY' };
function enviar(res, status, body, type, extra = {}) {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...BASE_HEADERS, ...extra });
  res.end(body);
}
const json = (res, status, data) => enviar(res, status, JSON.stringify(data), 'application/json; charset=utf-8');
const descarga = (res, nombre, body, type) => enviar(res, 200, body, type, { 'Content-Disposition': `attachment; filename="${nombre}"` });

function leerCuerpo(req, limite) {
  return new Promise((ok, mal) => {
    let tam = 0;
    const partes = [];
    req.on('data', c => {
      tam += c.length;
      if (tam > limite) { mal(Object.assign(new Error(`Es demasiado grande (máximo ${Math.round(limite / 1048576)} MB).`), { status: 413 })); req.destroy(); return; }
      partes.push(c);
    });
    req.on('end', () => ok(Buffer.concat(partes)));
    req.on('error', mal);
  });
}
async function leerJson(req, limite = 2e6) {
  const raw = (await leerCuerpo(req, limite)).toString('utf8');
  try { return raw ? JSON.parse(raw) : {}; } catch { throw Object.assign(new Error('Pedido mal armado'), { status: 400 }); }
}

const esperando = `<!doctype html><html lang="es-AR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="4"><title>Un momento…</title>
<style>body{font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#f5f5f7;color:#222;text-align:center}main{max-width:420px;padding:24px}h1{font-size:22px}p{color:#555}</style>
</head><body><main><h1>Estamos actualizando la tienda</h1><p>Vuelve en unos segundos. Esta página se recarga sola.</p></main></body></html>`;

/* ---------- Visitas: todo va a la tienda ---------- */
const agente = new http.Agent({ keepAlive: true, maxSockets: 256 });
function pasar(req, res) {
  if (!lista) {
    if (req.url.startsWith('/api/')) return json(res, 503, { error: 'La tienda se está reiniciando. Probá de nuevo en unos segundos.' });
    return enviar(res, 503, esperando, 'text/html; charset=utf-8', { 'Retry-After': '5' });
  }
  const { connection, 'keep-alive': _ka, ...headers } = req.headers;
  const p = http.request({ host: '127.0.0.1', port: puertoHijo, method: req.method, path: req.url, headers, agent: agente }, r => {
    res.writeHead(r.statusCode, r.statusMessage, r.rawHeaders);
    r.pipe(res);
  });
  p.on('error', () => {
    if (!res.headersSent) enviar(res, 503, esperando, 'text/html; charset=utf-8', { 'Retry-After': '5' });
    else res.destroy();
  });
  req.pipe(p);
}

/* ---------- /admin/versiones/ ---------- */
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
function pagina(res, nombre) {
  const file = path.join(PAGINA, nombre);
  if (!file.startsWith(PAGINA + path.sep) || !fs.existsSync(file)) return enviar(res, 404, 'No encontrado', 'text/plain; charset=utf-8');
  enviar(res, 200, fs.readFileSync(file), TIPOS[path.extname(file)] || 'application/octet-stream', { 'Cache-Control': 'no-cache' });
}

// Lo mismo que pide el panel: el pedido sale de esta misma página
function mismoOrigen(req) {
  const origin = req.headers.origin || '';
  let host = req.headers.host || '';
  if (origin) { try { host = new URL(origin).host; } catch { host = ''; } }
  return host.toLowerCase() === String(req.headers.host || '').toLowerCase() && req.headers['x-tb'] === '1';
}
function ipDe(req) {
  let ip = req.socket.remoteAddress || '';
  if (env('DETRAS_DE_PROXY') === 'true') {
    const real = req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0];
    if (real && real.trim()) ip = real.trim();
  }
  return ip.replace(/^::ffff:/, '').slice(0, 64);
}
const intentos = new Map();
function limite(clave, max, segundos) {
  const ahora = Date.now();
  const lista2 = (intentos.get(clave) || []).filter(t => ahora - t < segundos * 1000);
  if (lista2.length >= max) return false;
  intentos.set(clave, lista2.concat(ahora));
  return true;
}

// Lo que pega una IA alrededor del JSON: bloque de código, texto antes y después, comas de más
function leerJsonDeIa(texto) {
  let t = String(texto || '').replace(/^\uFEFF/, '').trim();
  const bloque = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (bloque && bloque[1].includes('{')) t = bloque[1];
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a < 0 || b < a) throw Object.assign(new Error('No encontré un JSON en lo que pegaste. Tiene que empezar con { y terminar con }.'), { status: 400 });
  t = t.slice(a, b + 1);
  try { return JSON.parse(t); } catch {}
  try { return JSON.parse(t.replace(/,\s*([}\]])/g, '$1')); } catch (err) {
    throw Object.assign(new Error(`El JSON está cortado o mal escrito (${err.message}). Pedile a la IA que lo mande de nuevo, completo.`), { status: 400 });
  }
}
const CLAVES_CONTENIDO = ['productos', 'ajustes', 'stock'];
const contenidoDe = d => Object.fromEntries(CLAVES_CONTENIDO.filter(k => d[k] !== undefined).map(k => [k, d[k]]));
const hayContenido = d => CLAVES_CONTENIDO.some(k => Array.isArray(d[k]) && d[k].length);

// Revisa un cambio (archivos y contenido) sin aplicar nada
async function revisar(datos) {
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) throw Object.assign(new Error('El JSON tiene que ser un objeto { … }.'), { status: 400 });
  const archivos = versiones.preparar(datos.archivos);
  let contenido = { errores: [], avisos: [], resumen: [] };
  if (hayContenido(datos)) contenido = await interno('POST', '/api/interno/contenido/revisar', contenidoDe(datos));
  const errores = [...archivos.errores, ...contenido.errores];
  if (!errores.length && !archivos.plan.length && !contenido.resumen.length) errores.push('Este JSON no cambia nada: no trae archivos, productos, ajustes ni stock (o queda todo igual).');
  return {
    titulo: String(datos.titulo || '').slice(0, 140), descripcion: String(datos.descripcion || '').slice(0, 3000),
    archivos: versiones.resumenPlan(archivos.plan), contenido: contenido.resumen, errores, avisos: [...archivos.avisos, ...contenido.avisos],
    reinicio: archivos.reinicio, plan: archivos.plan,
  };
}

// Mientras se prueba un cambio del servidor no se aplica otro: si el primero falla, se tiene que poder deshacer solo
function libre() {
  if (versiones.pendiente()) throw Object.assign(new Error('Se está probando el último cambio (la tienda se reinicia). Esperá unos segundos y probá de nuevo.'), { status: 409 });
}

async function aplicarCambio(datos, info) {
  libre();
  const r = await revisar(datos);
  if (r.errores.length) return { revision: sinPlan(r) };
  let registros = [];
  if (hayContenido(datos)) registros = (await interno('POST', '/api/interno/contenido/aplicar', contenidoDe(datos))).registros || [];
  let v;
  try {
    v = versiones.aplicar(r.plan, { titulo: info.titulo || r.titulo, descripcion: info.descripcion ?? r.descripcion, origen: info.origen, por: info.por, contenido: registros });
  } catch (err) {
    const deshacer = registros.filter(x => x.tipo !== 'stock').reverse();
    if (deshacer.length) await interno('POST', '/api/interno/contenido/volver', { registros: deshacer }).catch(() => {});
    throw err;
  }
  if (v.estado === 'probando') setTimeout(reiniciarTienda, 300);
  return { version: { n: v.n, titulo: v.titulo, estado: v.estado, reinicio: v.reinicio }, revision: sinPlan(r) };
}
const sinPlan = r => { const { plan, ...resto } = r; return resto; };

async function revisarVolver(n) {
  const pv = versiones.planVolver(n);
  let contenido = { resumen: [], avisos: [] };
  if (pv.contenido.length) contenido = await interno('POST', '/api/interno/contenido/volver', { registros: pv.contenido, probar: true });
  return { pv, archivos: versiones.resumenPlan(pv.plan), contenido: contenido.resumen || [], avisos: [...pv.avisos, ...(contenido.avisos || [])], reinicio: pv.reinicio };
}
async function volver(n, por) {
  libre();
  const r = await revisarVolver(n);
  if (!r.pv.plan.length && !r.contenido.length) throw Object.assign(new Error('La tienda ya está igual que en esa versión.'), { status: 400 });
  let registros = [];
  if (r.pv.contenido.length) registros = (await interno('POST', '/api/interno/contenido/volver', { registros: r.pv.contenido })).registros || [];
  let v;
  try {
    v = versiones.aplicar(r.pv.plan, { titulo: n === 0 ? 'Volver a la versión original' : `Volver a la versión ${n}`, origen: 'volver', vuelveA: n, por, contenido: registros });
  } catch (err) {
    if (registros.length) await interno('POST', '/api/interno/contenido/volver', { registros: registros.slice().reverse() }).catch(() => {});
    throw err;
  }
  if (v.estado === 'probando') setTimeout(reiniciarTienda, 300);
  return { version: { n: v.n, titulo: v.titulo, estado: v.estado, reinicio: v.reinicio } };
}

/* La guía para la IA: nucleo/guia-ia.md (se puede editar) con los datos de esta tienda. Si falta, una corta. */
const AREAS = [
  ['historia', 'Diseño Historia (el principal)', r => r.startsWith('publico/historia/') || r === 'plantillas/historia.html'],
  ['minimalista', 'Diseño Minimalista', r => r.startsWith('publico/minimalista/') || r === 'plantillas/minimalista.html'],
  ['producto', 'Página de un producto (anuncio)', r => r.startsWith('publico/producto/') || r === 'plantillas/producto.html'],
  ['red-social', 'Diseño Red social', r => r.startsWith('publico/red-social/') || r === 'plantillas/red-social.html'],
  ['profesional', 'Diseño Profesional', r => r.startsWith('publico/profesional/') || r === 'plantillas/profesional.html'],
  ['compartido', 'Partes de todos los diseños (carrito, pago, cuenta, etc.)', r => r.startsWith('publico/shared/') || ['plantillas/cuenta.html', 'plantillas/seguimiento.html'].includes(r)],
  ['panel', 'Panel /admin y /administracion', r => r.startsWith('publico/admin/') || ['plantillas/admin.html', 'plantillas/administracion.html', 'nucleo/admin.js', 'nucleo/administracion.js'].includes(r)],
  ['servidor', 'Servidor (pagos, pedidos, correos, estadísticas)', r => r === 'tienda.js' || (r.startsWith('nucleo/') && r.endsWith('.js'))],
  ['documentos', 'Documentos (manual, cambios, guía)', r => /\.md$/.test(r) && !r.startsWith('deploy/')],
];
function primeraLinea(r) {
  try {
    const head = fs.readFileSync(path.join(APP, r), 'utf8').slice(0, 600);
    const m = head.match(/\/\*+\s*([^\n]*?)\s*(?:\*\/|\n)/) || head.match(/<!--\s*([^\n]*?)\s*-->/) || head.match(/^\s*\/\/\s*(.+)/m) || head.match(/^#\s+(.+)/m);
    return m ? m[1].replace(/\{\{|\}\}/g, '').replace(/\s+/g, ' ').slice(0, 140) : '';
  } catch { return ''; }
}
function mapaDeArchivos() {
  const todos = versiones.listar();
  const texto = todos.filter(f => f.texto && !f.ruta.startsWith('publico/media/'));
  const lineas = texto.map(f => `- \`${f.ruta}\`${f.protegido ? ' (no se puede cambiar)' : ''}${primeraLinea(f.ruta) ? ` — ${primeraLinea(f.ruta)}` : ''}`);
  const media = todos.filter(f => f.ruta.startsWith('publico/media/')).length;
  return `${lineas.join('\n')}\n- \`publico/media/…\` — ${media} fotos, videos e íconos de la tienda (se reemplazan desde el panel, no con este JSON)`;
}
async function guia() {
  let ctx = null;
  try { ctx = await interno('GET', '/api/interno/contexto'); } catch {}
  let plantilla = '';
  try { plantilla = fs.readFileSync(path.join(APP, 'nucleo', 'guia-ia.md'), 'utf8'); } catch {}
  if (!plantilla.includes('{{formato}}')) plantilla = GUIA_CORTA;
  const productos = ctx ? ctx.productos.map(p => `| ${p.id} | ${p.nombre} | ${p.marca || ''} | ${p.categoria} | ${p.precio} | ${p.oculto ? 'sí' : 'no'} |`).join('\n') : '(la tienda se está reiniciando: pedí la guía de nuevo en un momento para ver los productos)';
  const datos = {
    tienda: ctx ? ctx.tienda : 'la tienda',
    fecha: new Date().toLocaleString('es-AR'),
    version: String(versiones.historial().lista.slice(-1)[0]?.n || 0),
    mapa: mapaDeArchivos(),
    productos: `| código (id) | nombre | marca | categoría | precio | oculto |\n|---|---|---|---|---|---|\n${productos}`,
    ejemplo_producto: ctx && ctx.ejemplo ? JSON.stringify(ctx.ejemplo, null, 2) : '{}',
    categorias: ctx ? ctx.categorias.map(c => `\`${c.id}\` (${c.nombre})`).join(', ') : 'ventilacion, contenido, audio',
    iconos: ctx ? ctx.iconos.map(i => `\`${i}\``).join(', ') : '',
    cuotas: ctx ? ctx.cuotasCredito.join(', ') : '1, 3, 6, 9, 12',
    formato: FORMATO_EJEMPLO,
  };
  return { texto: plantilla.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in datos ? datos[k] : m)), ctx };
}
const FORMATO_EJEMPLO = JSON.stringify({
  formato: 'tienda-cambios/1',
  titulo: 'Botón Comprar verde y dos ventiladores nuevos',
  descripcion: 'Qué cambia y por qué, en una o dos oraciones que entienda el dueño.',
  archivos: [
    { ruta: 'publico/historia/historia.css', accion: 'editar', cambios: [{ buscar: '.hv-buy { background: #111; }', reemplazar: '.hv-buy { background: #16a34a; }' }] },
    { ruta: 'publico/shared/aviso.js', accion: 'crear', contenido: '/* Aviso de envío gratis */\n…' },
    { ruta: 'publico/viejo.css', accion: 'borrar' },
  ],
  productos: [
    { accion: 'crear', producto: { name: 'Ventilador de pie 20"', brand: 'Kacemaster', group: 'Ventiladores de pie', cat: 'ventilacion', icon: 'ventilador-pie', price: 89999, listPrice: 112000, pitch: 'Una frase que lo venda', details: ['Dato 1', 'Dato 2'], gallery: ['adjunto:ventilador-20.jpg'] } },
    { accion: 'editar', id: 'ventilador-turbo-kacemaster-16', campos: { price: 62999 } },
    { accion: 'ocultar', id: 'codigo-de-otro-producto' },
  ],
  ajustes: [{ ruta: 'texts.seoTitle', valor: 'Nuevo título para Google' }],
  stock: [{ id: 'ventilador-turbo-kacemaster-16', cantidad: 12 }],
}, null, 2);
const GUIA_CORTA = `# Cómo cambiar {{tienda}} con un JSON

Respondé solo con un JSON con este formato (todas las listas son opcionales):

\`\`\`json
{{formato}}
\`\`\`

Archivos de la tienda:
{{mapa}}

Productos:
{{productos}}
`;

/* ---------- API de /admin/versiones/ ---------- */
const TIPOS_SUBIDA = [
  ['png', b => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47],
  ['jpg', b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['webp', b => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP'],
  ['gif', b => b.toString('latin1', 0, 4) === 'GIF8'],
  ['mp4', b => b.toString('latin1', 4, 8) === 'ftyp'],
];
const fechaArchivo = () => new Date().toISOString().slice(0, 10);

async function api(req, res, url) {
  const ruta = `${req.method} ${url.pathname.slice('/api/versiones'.length) || '/'}`;
  if (req.method === 'POST' && !mismoOrigen(req)) return json(res, 403, { error: 'Pedido rechazado' });
  const ip = ipDe(req);

  if (ruta === 'POST /login') {
    if (!limite(`login|${ip}`, 8, 900)) return json(res, 429, { error: 'Demasiados intentos. Esperá 15 minutos y probá de nuevo.' });
    const body = await leerJson(req, 5000);
    const cookie = versiones.ingresar(body.usuario, body.clave);
    if (!cookie) return json(res, 401, { error: 'Usuario o contraseña incorrectos.' });
    res.setHeader('Set-Cookie', cookie);
    return json(res, 200, { ok: true });
  }
  if (ruta === 'GET /sesion') return json(res, 200, { admin: versiones.esAdmin(req) });
  if (!versiones.esAdmin(req)) return json(res, 401, { error: 'Tu sesión venció. Volvé a ingresar.' });
  const por = 'panel';

  switch (ruta) {
    case 'GET /estado': {
      const ultima = versiones.lista()[0] || null;
      let codigo = '';
      try { codigo = fs.readFileSync(path.join(APP, 'VERSION'), 'utf8').trim().slice(0, 20); } catch {}
      return json(res, 200, { tienda: lista, pendiente: versiones.pendiente(), ultimoResultado, ultima, espacio: versiones.espacio(), node: process.version, codigo });
    }
    case 'GET /lista':
      return json(res, 200, { versiones: versiones.lista(), pendiente: versiones.pendiente(), espacio: versiones.espacio() });
    case 'GET /version':
      return json(res, 200, versiones.detalle(Number(url.searchParams.get('n'))));
    case 'GET /exportar': {
      const n = Number(url.searchParams.get('n'));
      return descarga(res, `cambio-${n}.json`, JSON.stringify(versiones.exportar(n), null, 2), 'application/json; charset=utf-8');
    }
    case 'POST /revisar': {
      const body = await leerJson(req, 40 * 1048576);
      return json(res, 200, sinPlan(await revisar(leerJsonDeIa(body.texto))));
    }
    case 'POST /aplicar': {
      const body = await leerJson(req, 40 * 1048576);
      const out = await aplicarCambio(leerJsonDeIa(body.texto), { origen: 'ia', por, titulo: String(body.titulo || '').trim() });
      return json(res, out.version ? 200 : 400, out.version ? out : { error: 'El cambio tiene errores: no se aplicó nada.', ...out });
    }
    case 'POST /volver-revisar': {
      const body = await leerJson(req, 1000);
      const r = await revisarVolver(Number(body.n));
      return json(res, 200, { archivos: r.archivos, contenido: r.contenido, avisos: r.avisos, reinicio: r.reinicio });
    }
    case 'POST /volver': {
      const body = await leerJson(req, 1000);
      return json(res, 200, await volver(Number(body.n), por));
    }
    case 'GET /archivos':
      return json(res, 200, { archivos: versiones.listar() });
    case 'GET /archivo': {
      const r = versiones.limpiarRuta(url.searchParams.get('ruta'));
      const b = versiones.leer(r);
      if (url.searchParams.get('descargar')) return descarga(res, path.basename(r), b, 'application/octet-stream');
      const texto = versiones.esTexto(r) && b.length <= 3 * 1048576;
      return json(res, 200, { ruta: r, peso: b.length, texto, contenido: texto ? b.toString('utf8') : null, protegido: versiones.motivoNoEditable(r) });
    }
    case 'POST /archivo': {
      const body = await leerJson(req, 8 * 1048576);
      const r = versiones.limpiarRuta(body.ruta);
      if (typeof body.contenido !== 'string') return json(res, 400, { error: 'Falta el contenido.' });
      const out = await aplicarCambio({ archivos: [{ ruta: r, accion: 'reemplazar', contenido: body.contenido }] }, { origen: 'editor', por, titulo: String(body.titulo || '').trim() || `Editado a mano: ${r}`, descripcion: '' });
      return json(res, out.version ? 200 : 400, out.version ? out : { error: out.revision.errores.join(' · ') });
    }
    case 'POST /archivo-borrar': {
      const body = await leerJson(req, 5000);
      const r = versiones.limpiarRuta(body.ruta);
      const out = await aplicarCambio({ archivos: [{ ruta: r, accion: 'borrar' }] }, { origen: 'editor', por, titulo: `Borrado: ${r}`, descripcion: '' });
      return json(res, out.version ? 200 : 400, out.version ? out : { error: out.revision.errores.join(' · ') });
    }
    case 'POST /subir': {
      // Reemplazar (o agregar) cualquier archivo subiéndolo: fotos, videos, íconos
      const r = versiones.limpiarRuta(url.searchParams.get('ruta'));
      const data = await leerCuerpo(req, versiones.MAX_ARCHIVO);
      if (!data.length) return json(res, 400, { error: 'El archivo está vacío.' });
      const out = await aplicarCambio({ archivos: [{ ruta: r, accion: 'reemplazar', base64: data.toString('base64') }] }, { origen: 'subida', por, titulo: `Subido: ${r}`, descripcion: '' });
      return json(res, out.version ? 200 : 400, out.version ? out : { error: out.revision.errores.join(' · ') });
    }
    case 'POST /adjunto': {
      // Fotos y videos que nombra el JSON ("adjunto:nombre.jpg"): quedan en las subidas, como las del panel
      const data = await leerCuerpo(req, 30 * 1048576);
      const tipo = TIPOS_SUBIDA.find(([, es]) => data.length > 12 && es(data));
      if (!tipo) return json(res, 400, { error: 'Solo fotos PNG, JPG, WEBP o GIF, o videos MP4.' });
      fs.mkdirSync(SUBIDAS, { recursive: true });
      const nombre = `${fechaArchivo()}-${crypto.randomBytes(5).toString('hex')}.${tipo[0]}`;
      fs.writeFileSync(path.join(SUBIDAS, nombre), data);
      return json(res, 200, { url: `/media/subidas/${nombre}` });
    }
    case 'GET /guia': {
      const g = await guia();
      if (url.searchParams.get('copiar')) return json(res, 200, { texto: g.texto });
      return descarga(res, `guia-ia-${fechaArchivo()}.md`, g.texto, 'text/markdown; charset=utf-8');
    }
    case 'GET /areas': {
      const todos = versiones.listar().filter(f => f.texto && !f.ruta.startsWith('publico/media/'));
      return json(res, 200, { areas: AREAS.map(([id, nombre, es]) => { const fs2 = todos.filter(f => es(f.ruta)); return { id, nombre, archivos: fs2.length, peso: fs2.reduce((s, f) => s + f.peso, 0) }; }) });
    }
    case 'GET /guia-completa': {
      const pedidas = String(url.searchParams.get('areas') || '').split(',').filter(Boolean);
      const elegidas = AREAS.filter(([id]) => pedidas.includes(id));
      const g = await guia();
      const archivos = {};
      for (const f of versiones.listar()) {
        if (!f.texto || f.ruta.startsWith('publico/media/') || !elegidas.some(([, , es]) => es(f.ruta))) continue;
        try { archivos[f.ruta] = fs.readFileSync(path.join(APP, f.ruta), 'utf8'); } catch {}
      }
      const out = {
        leeme_primero: 'Sos el programador de esta tienda online. Abajo, en "guia", están las reglas y el formato exacto de tu respuesta. En "archivos" está el código actual de las partes que te pasaron (si necesitás otro archivo, pedilo por su ruta). En "contenido_actual" están los productos, textos y ajustes de la tienda. Respondé SOLO con un JSON con el formato de la guía.',
        guia: g.texto,
        areas_incluidas: elegidas.map(([, nombre]) => nombre),
        archivos,
        contenido_actual: g.ctx ? g.ctx.sitio : null,
      };
      return descarga(res, `guia-ia-con-codigo-${fechaArchivo()}.json`, JSON.stringify(out, null, 1), 'application/json; charset=utf-8');
    }
    case 'GET /codigo.zip': {
      const conMedia = url.searchParams.get('media') === '1';
      const entradas = versiones.listar().filter(f => conMedia || !f.ruta.startsWith('publico/media/')).map(f => ({ nombre: `tienda/${f.ruta}`, archivo: path.join(APP, f.ruta) }));
      res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="tienda-codigo-${fechaArchivo()}${conMedia ? '-completo' : ''}.zip"`, 'Cache-Control': 'no-store', ...BASE_HEADERS });
      await versiones.zip(res, entradas).catch(() => res.destroy());
      return undefined;
    }
    default:
      return json(res, 404, { error: 'No encontrado' });
  }
}

/* ---------- Servidor ---------- */
const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch { return enviar(res, 400, 'Dirección inválida', 'text/plain; charset=utf-8'); }
  const p = url.pathname;
  try {
    if (p === '/admin/versiones') return enviar(res, 301, '', 'text/plain', { Location: `/admin/versiones/${url.search}` });
    if (p === '/admin/versiones/') return pagina(res, 'index.html');
    if (p.startsWith('/admin/versiones/')) return pagina(res, p.slice('/admin/versiones/'.length));
    if (p === '/api/versiones' || p.startsWith('/api/versiones/')) return await api(req, res, url);
    if (p.startsWith('/api/interno/')) return enviar(res, 404, 'No encontrado', 'text/plain; charset=utf-8');
    return pasar(req, res);
  } catch (err) {
    const status = err.status || 500;
    if (status >= 500) console.error('[arranque]', err);
    if (!res.headersSent) json(res, status, { error: err.status ? err.message : `No se pudo: ${err.message}` });
    else res.destroy();
  }
});
server.on('clientError', (err, socket) => { try { socket.end('HTTP/1.1 400 Bad Request\r\n\r\n'); } catch {} });

server.listen(PORT, HOST, () => {
  log(`Escuchando en ${HOST}:${PORT}. Versiones: ${BASE_URL}/admin/versiones/`);
  arrancarTienda();
});

for (const senal of ['SIGTERM', 'SIGINT']) {
  process.on(senal, () => {
    saliendo = true;
    server.close();
    if (hijo) hijo.kill('SIGTERM'); else process.exit(0);
    setTimeout(() => process.exit(0), 5000).unref();
  });
}
