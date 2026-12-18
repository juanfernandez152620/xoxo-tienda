'use strict';
/* Versiones de la tienda (18/12/2026)
 *
 * Cada cambio a los archivos de la tienda hecho desde el panel queda guardado como una versión: qué había antes y qué
 * quedó en cada archivo. Los cambios pueden venir del JSON de una IA, del editor de archivos o de una foto subida.
 * Con eso se puede volver a cualquier versión anterior, a la original, y otra vez a la nueva. Volver también es una
 * versión, así que se puede deshacer. Los cambios de contenido (productos, textos) van en la misma versión: los
 * aplica la tienda (nucleo/contenido-ia.js) y acá solo se anotan.
 *
 * Lo usa el arranque (servidor.js), que atiende /admin/versiones/ aunque la tienda esté rota. Por eso este archivo
 * solo usa lo que trae Node. No se puede cambiar desde el panel, igual que servidor.js y publico/versiones/: son lo
 * que permite volver atrás.
 *
 * En <datos>/versiones/:
 *   historial.json          la lista de versiones (y historial.anterior.json, la copia de antes del último cambio)
 *   archivos/<sha256>.gz    el contenido de cada archivo en cada versión, guardado una sola vez aunque se repita
 *                           (.bin para fotos y videos, sin comprimir)
 *   estado.json             un cambio del servidor que todavía se está probando
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { spawnSync } = require('child_process');

const APP = path.resolve(__dirname, '..');

/* ---------- Ajustes: los mismos que lee la tienda (variables del sistema o .env), sin depender de ella ---------- */
function envDeArchivo() {
  const out = {};
  try {
    for (const line of fs.readFileSync(path.join(APP, '.env'), 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m) out[m[1]] = /^".*"$/.test(m[2]) ? m[2].slice(1, -1).replace(/\\(["\\])/g, '$1') : m[2].replace(/^'(.*)'$/, '$1');
    }
  } catch {}
  return out;
}
const ENV_ARCHIVO = envDeArchivo();
const env = (key, fallback = '') => String(process.env[key] ?? ENV_ARCHIVO[key] ?? fallback).trim();

const DATOS = path.resolve(APP, env('DATOS', 'datos'));
const DIR = path.join(DATOS, 'versiones');
const BLOBS = path.join(DIR, 'archivos');
const TMP = path.join(DIR, 'tmp');
const HISTORIAL = path.join(DIR, 'historial.json');
const ESTADO = path.join(DIR, 'estado.json');
const MAX_ARCHIVO = 60 * 1048576;

/* ---------- Qué se puede tocar ---------- */
// Los datos (si están adentro de la carpeta del código), las dependencias, git y las claves no se ven ni se tocan
const DATOS_REL = (() => { const r = path.relative(APP, DATOS).split(path.sep).join('/'); return r && !r.startsWith('..') ? r : ''; })();
const OCULTOS = [/^node_modules(\/|$)/, /^\.git(\/|$)/, /^\.env($|\.(?!example$))/, /(^|\/)\.DS_Store$/, /\.tbnuevo$/];
const ocultoPorDatos = r => DATOS_REL && (r === DATOS_REL || r.startsWith(`${DATOS_REL}/`));
// Se ven, pero no se cambian desde el panel
const PROTEGIDOS = [
  [/^servidor\.js$/, 'es el arranque que vigila la tienda y permite volver atrás'],
  [/^nucleo\/versiones\.js$/, 'es el sistema de versiones'],
  [/^publico\/versiones(\/|$)/, 'es la página de versiones'],
  [/^package(-lock)?\.json$/, 'cambia las dependencias, que no se instalan desde el panel'],
  [/^deploy(\/|$)/, 'son los programas que se instalan a mano en el servidor'],
  [/^\.github(\/|$)/, 'es la publicación desde GitHub'],
];
const TEXTO = new Set(['.js', '.mjs', '.cjs', '.css', '.html', '.htm', '.json', '.md', '.txt', '.svg', '.webmanifest', '.xml', '.csv', '.sh', '.conf', '.service']);
const esTexto = r => TEXTO.has(path.extname(r).toLowerCase()) || /(^|\/)(VERSION|LICENSE|\.gitignore|\.env\.example)$/.test(r);
// Archivos que el servidor ya tiene cargados: si cambian, la tienda se reinicia (y se prueba que arranque)
const esDeServidor = r => /^(tienda\.js|nucleo\/.+\.js)$/.test(r);

function limpiarRuta(r) {
  return String(r ?? '').trim().replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/^\/+/, '').replace(/\/{2,}/g, '/');
}
function rutaValida(r) {
  // Cada parte: letras, números, _ . @ - (puede empezar con punto, como .gitignore, pero nunca ser . o ..)
  return r.length > 0 && r.length <= 200 && r.split('/').every(p => p !== '.' && p !== '..' && /^[A-Za-z0-9_.][A-Za-z0-9_.@-]*$/.test(p));
}
const oculto = r => OCULTOS.some(re => re.test(r)) || ocultoPorDatos(r);
// Por qué no se puede cambiar un archivo ('' = se puede)
function motivoNoEditable(r) {
  if (!rutaValida(r)) return 'la dirección del archivo no es válida (solo letras, números, guiones, puntos y /)';
  if (oculto(r)) return 'ese archivo no se puede tocar desde el panel';
  const p = PROTEGIDOS.find(([re]) => re.test(r));
  return p ? `no se puede cambiar desde el panel: ${p[1]}` : '';
}
const absoluta = r => path.join(APP, ...r.split('/'));

/* ---------- Archivos en disco ---------- */
const asegurar = dir => fs.mkdirSync(dir, { recursive: true });
const error = (msg, status = 400) => Object.assign(new Error(msg), { status });
function escribirAtomico(file, data) {
  asegurar(path.dirname(file));
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}
function leerActual(r) {
  try { return fs.readFileSync(absoluta(r)); } catch (err) { if (err.code === 'ENOENT' || err.code === 'EISDIR') return null; throw err; }
}
const sha = buf => crypto.createHash('sha256').update(buf).digest('hex');
const iguales = (a, b) => (!a && !b) || Boolean(a && b && a.equals(b));

function guardarBlob(buf, r) {
  const h = sha(buf);
  const texto = esTexto(r);
  const file = path.join(BLOBS, `${h}.${texto ? 'gz' : 'bin'}`);
  if (!fs.existsSync(file)) escribirAtomico(file, texto ? zlib.gzipSync(buf) : buf);
  return h;
}
function blob(h) {
  if (!/^[a-f0-9]{64}$/.test(String(h))) throw error('Versión dañada: falta un archivo guardado', 500);
  const gz = path.join(BLOBS, `${h}.gz`);
  if (fs.existsSync(gz)) return zlib.gunzipSync(fs.readFileSync(gz));
  const bin = path.join(BLOBS, `${h}.bin`);
  if (fs.existsSync(bin)) return fs.readFileSync(bin);
  throw error('Versión dañada: falta un archivo guardado', 500);
}

/* ---------- Historial ---------- */
function historial() {
  for (const file of [HISTORIAL, path.join(DIR, 'historial.anterior.json')]) {
    try {
      const h = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (h && Array.isArray(h.lista)) return h;
    } catch {}
  }
  return { formato: 1, creado: new Date().toISOString(), lista: [] };
}
function guardarHistorial(h) {
  if (fs.existsSync(HISTORIAL)) { try { fs.copyFileSync(HISTORIAL, path.join(DIR, 'historial.anterior.json')); } catch {} }
  escribirAtomico(HISTORIAL, JSON.stringify(h, null, 1));
}
function estado() {
  try { const e = JSON.parse(fs.readFileSync(ESTADO, 'utf8')); return e && typeof e === 'object' ? e : {}; } catch { return {}; }
}
const guardarEstado = e => escribirAtomico(ESTADO, JSON.stringify(e));
const pendiente = () => estado().pendiente || null;
const ultimaN = h => (h.lista.length ? h.lista[h.lista.length - 1].n : 0);

/* ---------- Revisar un cambio antes de aplicarlo ---------- */
function contarLineas(antes, despues) {
  const lineas = b => (b ? b.toString('utf8').split(/\r?\n/) : []);
  const a = lineas(antes);
  const d = lineas(despues);
  const cuenta = new Map();
  for (const l of a) cuenta.set(l, (cuenta.get(l) || 0) + 1);
  let mas = 0;
  for (const l of d) {
    const c = cuenta.get(l) || 0;
    if (c > 0) cuenta.set(l, c - 1); else mas++;
  }
  return { mas, menos: a.length - (d.length - mas) };
}

const recorte = (s, n = 90) => { const t = String(s).replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };
// Cambios de texto: cada "buscar" tiene que aparecer una sola vez en el archivo (como está ahora)
function editarTexto(texto, cambios) {
  if (!Array.isArray(cambios) || !cambios.length) return { error: 'falta "cambios" (una lista de { "buscar", "reemplazar" })' };
  const eol = texto.includes('\r\n') ? '\r\n' : '\n';
  const conEol = s => String(s).replace(/\r\n/g, '\n').replace(/\n/g, eol);
  for (const [i, c] of cambios.entries()) {
    if (!c || typeof c.buscar !== 'string' || typeof c.reemplazar !== 'string') return { error: `cambio ${i + 1}: tiene que traer "buscar" y "reemplazar" (textos)` };
    if (!c.buscar) return { error: `cambio ${i + 1}: "buscar" está vacío` };
    const buscar = conEol(c.buscar);
    const veces = texto.split(buscar).length - 1;
    if (veces === 0) return { error: `cambio ${i + 1}: no encontré este texto en el archivo: «${recorte(c.buscar)}». Pedile a la IA que copie el texto exacto del archivo como está ahora.` };
    if (veces > 1) return { error: `cambio ${i + 1}: el texto «${recorte(c.buscar)}» aparece ${veces} veces. Pedile a la IA que agregue más texto alrededor para que sea uno solo.` };
    const at = texto.indexOf(buscar);
    texto = texto.slice(0, at) + conEol(c.reemplazar) + texto.slice(at + buscar.length);
  }
  return { texto };
}

// Antes de escribir un .js o un .json se revisa que esté bien escrito
function revisarSintaxis(r, buf) {
  const ext = path.extname(r).toLowerCase();
  if (ext === '.json' || ext === '.webmanifest') {
    try { JSON.parse(buf.toString('utf8').replace(/^\uFEFF/, '')); return ''; } catch (err) { return `el JSON está mal escrito (${err.message})`; }
  }
  if (!['.js', '.mjs', '.cjs'].includes(ext)) return '';
  asegurar(TMP);
  const tmp = path.join(TMP, `revisar-${process.pid}-${Date.now()}${ext}`);
  fs.writeFileSync(tmp, buf);
  try {
    const out = spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8', timeout: 15000, env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } });
    if (out.status === 0) return '';
    const detalle = String(out.stderr || out.error || '').replace(/\x1B\[[0-9;]*m/g, '').split(/\r?\n/)
      .filter(l => l.trim() && !l.includes('Node.js v') && !/^\s*at /.test(l)).slice(0, 4).join(' ').split(tmp).join(r);
    return `el código tiene un error de escritura: ${recorte(detalle, 300) || 'no se pudo revisar'}`;
  } finally {
    try { fs.unlinkSync(tmp); } catch {}
  }
}

/* Revisa una lista de cambios de archivos (del JSON de una IA o del editor) y arma el plan, sin escribir nada:
   [{ ruta, accion: editar|crear|reemplazar|borrar, contenido | base64 | cambios: [{ buscar, reemplazar }] }] */
function preparar(lista) {
  const plan = [];
  const errores = [];
  const avisos = [];
  if (lista === undefined || lista === null) return { plan, errores, avisos, reinicio: false };
  if (!Array.isArray(lista)) return { plan, errores: ['"archivos" tiene que ser una lista'], avisos, reinicio: false };
  const vistos = new Set();
  lista.forEach((c, i) => {
    const r = limpiarRuta(c && c.ruta);
    const et = `Archivo ${i + 1}${r ? ` (${r})` : ''}`;
    if (!c || typeof c !== 'object') return errores.push(`${et}: formato inválido`);
    const motivo = motivoNoEditable(r);
    if (motivo) return errores.push(`${et}: ${motivo}`);
    if (vistos.has(r)) return errores.push(`${et}: aparece dos veces. Juntá todos sus cambios en uno.`);
    vistos.add(r);
    let antes;
    try { antes = leerActual(r); } catch { return errores.push(`${et}: no se pudo leer`); }
    const accion = String(c.accion || '').trim().toLowerCase();
    let despues = null;
    if (accion === 'borrar') {
      if (!antes) return avisos.push(`${et}: no existe, no hay nada que borrar`);
    } else if (accion === 'crear' || accion === 'reemplazar') {
      if (typeof c.base64 === 'string') despues = Buffer.from(c.base64.replace(/^data:[^,]*,/, ''), 'base64');
      else if (typeof c.contenido === 'string') despues = Buffer.from(c.contenido, 'utf8');
      else return errores.push(`${et}: falta "contenido"`);
      if (accion === 'crear' && antes) avisos.push(`${et}: ya existía; se reemplaza entero`);
    } else if (accion === 'editar') {
      if (!antes) return errores.push(`${et}: no existe. Para un archivo nuevo, la acción es "crear".`);
      if (!esTexto(r)) return errores.push(`${et}: no es de texto. Para cambiarlo, la acción es "reemplazar" con "base64".`);
      const out = editarTexto(antes.toString('utf8'), c.cambios);
      if (out.error) return errores.push(`${et}: ${out.error}`);
      despues = Buffer.from(out.texto, 'utf8');
    } else {
      return errores.push(`${et}: la acción tiene que ser "editar", "crear", "reemplazar" o "borrar"`);
    }
    if (despues && despues.length > MAX_ARCHIVO) return errores.push(`${et}: pesa más de ${MAX_ARCHIVO / 1048576} MB`);
    if (iguales(antes, despues)) return avisos.push(`${et}: queda igual, no cambia nada`);
    if (despues) {
      const err = revisarSintaxis(r, despues);
      if (err) return errores.push(`${et}: ${err}`);
    }
    plan.push({ ruta: r, accion: despues ? (antes ? (accion === 'editar' ? 'editar' : 'reemplazar') : 'crear') : 'borrar', antes, despues, ...contarLineas(esTexto(r) ? antes : null, esTexto(r) ? despues : null) });
  });
  return { plan, errores, avisos, reinicio: plan.some(p => esDeServidor(p.ruta)) };
}

// Resumen para mostrar (sin el contenido)
const resumenPlan = plan => plan.map(p => ({ ruta: p.ruta, accion: p.accion, mas: p.mas, menos: p.menos, texto: esTexto(p.ruta), servidor: esDeServidor(p.ruta), peso: p.despues ? p.despues.length : 0 }));

/* ---------- Aplicar ---------- */
// Primero escribe todo aparte; recién después reemplaza. Si algo falla, cada archivo vuelve a como estaba.
function escribirArchivos(plan) {
  const hechos = [];
  try {
    for (const p of plan) {
      if (!p.despues) continue;
      asegurar(path.dirname(absoluta(p.ruta)));
      fs.writeFileSync(`${absoluta(p.ruta)}.tbnuevo`, p.despues);
    }
    for (const p of plan) {
      if (p.despues) fs.renameSync(`${absoluta(p.ruta)}.tbnuevo`, absoluta(p.ruta));
      else fs.rmSync(absoluta(p.ruta), { force: true });
      hechos.push(p);
    }
  } catch (err) {
    for (const p of hechos.reverse()) {
      try { if (p.antes) fs.writeFileSync(absoluta(p.ruta), p.antes); else fs.rmSync(absoluta(p.ruta), { force: true }); } catch {}
    }
    for (const p of plan) { try { fs.rmSync(`${absoluta(p.ruta)}.tbnuevo`, { force: true }); } catch {} }
    throw error(`No se pudo escribir ${hechos.length < plan.length ? plan[hechos.length].ruta : 'un archivo'} (${err.code || err.message}). Todo quedó como estaba.`, 500);
  }
}

let ocupado = false;
const txt = (v, max) => String(v ?? '').trim().slice(0, max);

/* Aplica un plan de archivos y anota la versión. info: { titulo, descripcion, origen, por, contenido, vuelveA, sinPrueba }
   - contenido: los cambios de productos y textos que ya aplicó la tienda (para poder volverlos atrás)
   - sinPrueba: no deja el cambio "probando" aunque toque el servidor (lo usa la vuelta atrás automática) */
function aplicar(plan, info = {}) {
  if (ocupado) throw error('Hay otro cambio aplicándose. Probá de nuevo en un momento.', 409);
  const contenido = Array.isArray(info.contenido) ? info.contenido : [];
  if (!plan.length && !contenido.length) throw error('No hay nada para cambiar.');
  ocupado = true;
  try {
    asegurar(BLOBS);
    const archivos = plan.map(p => ({ ruta: p.ruta, antes: p.antes ? guardarBlob(p.antes, p.ruta) : null, despues: p.despues ? guardarBlob(p.despues, p.ruta) : null }));
    escribirArchivos(plan);
    const h = historial();
    const reinicio = plan.some(p => esDeServidor(p.ruta));
    const v = {
      n: ultimaN(h) + 1,
      fecha: new Date().toISOString(),
      titulo: txt(info.titulo, 140) || 'Cambio sin título',
      descripcion: txt(info.descripcion, 3000),
      origen: ['ia', 'editor', 'subida', 'volver', 'automatica'].includes(info.origen) ? info.origen : 'ia',
      por: txt(info.por, 60),
      archivos,
      contenido,
      reinicio,
      estado: reinicio && !info.sinPrueba ? 'probando' : 'ok',
      ...(Number.isInteger(info.vuelveA) ? { vuelveA: info.vuelveA } : {}),
    };
    h.lista.push(v);
    guardarHistorial(h);
    if (v.estado === 'probando') guardarEstado({ pendiente: { n: v.n, desde: v.fecha } });
    return v;
  } finally {
    ocupado = false;
  }
}

/* ---------- Volver ---------- */
// Cómo tienen que quedar los archivos para estar como en la versión n (0 = la original, antes del primer cambio):
// cada archivo que cambió después de n vuelve a lo que tenía antes de su primer cambio posterior a n
function planVolver(n) {
  const h = historial();
  if (!Number.isInteger(n) || n < 0 || n > ultimaN(h)) throw error('Esa versión no existe.', 404);
  const posteriores = h.lista.filter(v => v.n > n);
  const objetivo = new Map();
  const ultimo = new Map();
  for (const v of posteriores) {
    for (const a of v.archivos || []) {
      if (!objetivo.has(a.ruta)) objetivo.set(a.ruta, a.antes);
      ultimo.set(a.ruta, a.despues);
    }
  }
  const plan = [];
  const avisos = [];
  for (const [r, h2] of objetivo) {
    if (motivoNoEditable(r)) continue;
    const antes = leerActual(r);
    const despues = h2 ? blob(h2) : null;
    // Si el archivo cambió por fuera del panel (por ejemplo, una publicación desde GitHub), se avisa
    if ((antes ? sha(antes) : null) !== ultimo.get(r)) avisos.push(`${r} cambió por fuera del panel desde el último cambio. Igual se va a reemplazar.`);
    if (iguales(antes, despues)) continue;
    plan.push({ ruta: r, accion: despues ? (antes ? 'reemplazar' : 'crear') : 'borrar', antes, despues, ...contarLineas(esTexto(r) ? antes : null, esTexto(r) ? despues : null) });
  }
  // Los cambios de contenido a deshacer, del más nuevo al más viejo
  const contenido = posteriores.slice().reverse().flatMap(v => (v.contenido || []).slice().reverse());
  return { plan, avisos, contenido, reinicio: plan.some(p => esDeServidor(p.ruta)) };
}

// El cambio que se estaba probando no arrancó: sus archivos vuelven a como estaban (el contenido queda)
function revertirPendiente(motivo) {
  const p = pendiente();
  if (!p) return null;
  const h = historial();
  const v = h.lista.find(x => x.n === p.n);
  guardarEstado({});
  if (!v) return null;
  const plan = [];
  for (const a of v.archivos || []) {
    const antes = leerActual(a.ruta);
    const despues = a.antes ? blob(a.antes) : null;
    if (!iguales(antes, despues)) plan.push({ ruta: a.ruta, accion: despues ? 'reemplazar' : 'borrar', antes, despues });
  }
  let nueva = null;
  if (plan.length) {
    nueva = aplicar(plan, {
      titulo: `Se volvió sola: la versión ${v.n} no dejaba arrancar la tienda`,
      descripcion: `Motivo: ${txt(motivo, 500)}. Los archivos de la versión ${v.n} volvieron a como estaban. Los cambios de productos y textos de esa versión quedaron.`,
      origen: 'automatica',
      vuelveA: v.n - 1,
      sinPrueba: true,
    });
  }
  const h2 = historial();
  const v2 = h2.lista.find(x => x.n === p.n);
  if (v2) { v2.estado = 'revertida'; v2.motivo = txt(motivo, 500); guardarHistorial(h2); }
  return nueva;
}

function confirmar() {
  const p = pendiente();
  guardarEstado({});
  if (!p) return;
  const h = historial();
  const v = h.lista.find(x => x.n === p.n);
  if (v && v.estado === 'probando') { v.estado = 'ok'; guardarHistorial(h); }
}

/* ---------- Para mostrar ---------- */
function lista() {
  const h = historial();
  return h.lista.slice().reverse().map(v => ({
    n: v.n, fecha: v.fecha, titulo: v.titulo, descripcion: v.descripcion, origen: v.origen, por: v.por, estado: v.estado,
    reinicio: v.reinicio, vuelveA: v.vuelveA, motivo: v.motivo,
    archivos: (v.archivos || []).map(a => ({ ruta: a.ruta, accion: a.despues ? (a.antes ? 'cambia' : 'nuevo') : 'borrado' })),
    contenido: (v.contenido || []).map(c => ({ tipo: c.tipo, id: c.id, ruta: c.ruta, accion: c.despues === null || c.despues === undefined ? 'borrado' : c.antes === null || c.antes === undefined ? 'nuevo' : 'cambia', nombre: (c.despues && c.despues.name) || (c.antes && c.antes.name) || '' })),
  }));
}

// Detalle de una versión: el texto de antes y de después de cada archivo (para ver las diferencias)
function detalle(n) {
  const v = historial().lista.find(x => x.n === n);
  if (!v) throw error('Esa versión no existe.', 404);
  const MAX = 400 * 1024;
  const leer = h => { if (!h) return null; const b = blob(h); return b.length > MAX ? undefined : b.toString('utf8'); };
  return {
    ...v,
    archivos: (v.archivos || []).map(a => {
      if (!esTexto(a.ruta)) return { ruta: a.ruta, texto: false, antes: Boolean(a.antes), despues: Boolean(a.despues) };
      const antes = leer(a.antes);
      const despues = leer(a.despues);
      return { ruta: a.ruta, texto: true, antes, despues, grande: antes === undefined || despues === undefined };
    }),
  };
}

// Una versión como JSON de cambios, para guardarla o volver a aplicarla (por ejemplo, después de una publicación desde GitHub)
function exportar(n) {
  const v = historial().lista.find(x => x.n === n);
  if (!v) throw error('Esa versión no existe.', 404);
  const archivos = (v.archivos || []).map(a => {
    if (!a.despues) return { ruta: a.ruta, accion: 'borrar' };
    const b = blob(a.despues);
    return esTexto(a.ruta) ? { ruta: a.ruta, accion: a.antes ? 'reemplazar' : 'crear', contenido: b.toString('utf8') } : { ruta: a.ruta, accion: a.antes ? 'reemplazar' : 'crear', base64: b.toString('base64') };
  });
  const productos = [];
  const ajustes = [];
  for (const c of v.contenido || []) {
    if (c.tipo === 'producto') {
      if (c.despues === null || c.despues === undefined) productos.push({ accion: 'borrar', id: c.id });
      else if (c.antes === null || c.antes === undefined) productos.push({ accion: 'crear', producto: c.despues });
      else productos.push({ accion: 'editar', id: c.id, campos: c.despues });
    } else if (c.tipo === 'ajuste') ajustes.push({ ruta: c.ruta, valor: c.despues === undefined ? null : c.despues });
  }
  return { formato: 'tienda-cambios/1', titulo: v.titulo, descripcion: v.descripcion, archivos, productos, ajustes };
}

// Todos los archivos de la tienda que se ven en el panel
function listar() {
  const out = [];
  const recorrer = (dir, rel) => {
    let entradas;
    try { entradas = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entradas) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (oculto(r)) continue;
      if (e.isDirectory()) recorrer(path.join(dir, e.name), r);
      else if (e.isFile()) {
        let st;
        try { st = fs.statSync(path.join(dir, e.name)); } catch { continue; }
        const p = PROTEGIDOS.find(([re]) => re.test(r));
        out.push({ ruta: r, peso: st.size, texto: esTexto(r), protegido: p ? p[1] : '', servidor: esDeServidor(r), fecha: st.mtime.toISOString() });
      }
    }
  };
  recorrer(APP, '');
  return out.sort((a, b) => a.ruta.localeCompare(b.ruta));
}

function leer(r) {
  r = limpiarRuta(r);
  if (!rutaValida(r) || oculto(r)) throw error('Ese archivo no se puede ver desde el panel.', 403);
  const b = leerActual(r);
  if (!b) throw error('Ese archivo no existe.', 404);
  return b;
}

function espacio() {
  let total = 0;
  try { for (const f of fs.readdirSync(BLOBS)) { try { total += fs.statSync(path.join(BLOBS, f)).size; } catch {} } } catch {}
  return total;
}

/* ---------- Sesión del panel (la misma cookie que /admin, revisada sin depender de la tienda) ----------
   Copia de lo que hace nucleo/sesion.js, para poder entrar a /admin/versiones/ aunque la tienda no arranque. */
const CONFIG = path.join(DATOS, 'config.json');
const HORAS = 12;
function configAdmin() {
  try {
    const c = JSON.parse(fs.readFileSync(CONFIG, 'utf8'));
    if (!c || typeof c.secreto !== 'string' || c.secreto.length < 32) return null;
    return { usuario: String(c.usuario || 'admin'), clave: String(c.clave || ''), claveCifrada: String(c.claveCifrada || ''), secreto: c.secreto };
  } catch { return null; }
}
const igualesTexto = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(String(a)).digest(), crypto.createHash('sha256').update(String(b)).digest());
const firmar = (c, exp) => crypto.createHmac('sha256', `${c.secreto}|${c.usuario}|${c.claveCifrada}`).update(`tb_admin|${exp}`).digest('hex');
function cookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) { try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch {} }
  }
  return out;
}
function esAdmin(req) {
  const c = configAdmin();
  const m = /^(\d{10})\.([a-f0-9]{64})$/.exec(cookies(req).tb_admin || '');
  if (!c || !m) return false;
  const exp = Number(m[1]);
  return exp > Date.now() / 1000 && igualesTexto(firmar(c, exp), m[2]);
}
function verificarClave(clave, guardada) {
  const [tipo, sal, hash] = String(guardada).split('$');
  if (tipo !== 'scrypt' || !sal || !hash) return false;
  return igualesTexto(crypto.scryptSync(String(clave), sal, 64).toString('hex'), hash);
}
// Devuelve la cookie de sesión si el usuario y la contraseña están bien; '' si no
function ingresar(usuario, clave) {
  const c = configAdmin();
  if (!c || (!c.clave && !c.claveCifrada)) return '';
  const okUsuario = igualesTexto(String(usuario || '').trim(), c.usuario);
  const okClave = c.clave ? igualesTexto(String(clave || ''), c.clave) : verificarClave(String(clave || ''), c.claveCifrada);
  if (!okUsuario || !okClave) return '';
  const exp = Math.floor(Date.now() / 1000) + HORAS * 3600;
  return `tb_admin=${exp}.${firmar(c, exp)}; Path=/; Max-Age=${HORAS * 3600}; HttpOnly; SameSite=Strict${env('BASE_URL').startsWith('https://') ? '; Secure' : ''}`;
}

/* ---------- ZIP (sin dependencias) ---------- */
const TABLA_CRC = (() => { const t = new Int32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c; } return t; })();
const crc32 = buf => {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buf) >>> 0;
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = TABLA_CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};
function horaDos(d) {
  return { hora: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2), dia: ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}
/* Escribe un ZIP en un stream (la respuesta), archivo por archivo, sin tenerlo entero en memoria.
   entradas: [{ nombre, datos: Buffer } | { nombre, archivo: ruta en disco }] */
async function zip(salida, entradas) {
  const escribir = buf => new Promise((ok, mal) => {
    if (salida.destroyed) return mal(new Error('Se cortó la descarga'));
    if (salida.write(buf)) ok(); else salida.once('drain', ok);
  });
  let offset = 0;
  const central = [];
  for (const e of entradas) {
    let datos;
    let fecha = new Date();
    try {
      datos = e.datos || fs.readFileSync(e.archivo);
      if (e.archivo) fecha = fs.statSync(e.archivo).mtime;
    } catch { continue; }
    const comprimir = datos.length > 200 && !/\.(png|jpe?g|webp|gif|mp4|webm|woff2?|zip|gz|pdf|ogg|m4a)$/i.test(e.nombre);
    const cuerpo = comprimir ? zlib.deflateRawSync(datos) : datos;
    const nombre = Buffer.from(e.nombre, 'utf8');
    const { hora, dia } = horaDos(fecha);
    const crc = crc32(datos);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(comprimir ? 8 : 0, 8);
    local.writeUInt16LE(hora, 10); local.writeUInt16LE(dia, 12); local.writeUInt32LE(crc, 14); local.writeUInt32LE(cuerpo.length, 18);
    local.writeUInt32LE(datos.length, 22); local.writeUInt16LE(nombre.length, 26); local.writeUInt16LE(0, 28);
    await escribir(local); await escribir(nombre); await escribir(cuerpo);
    central.push({ nombre, crc, comprimido: cuerpo.length, tam: datos.length, metodo: comprimir ? 8 : 0, hora, dia, offset });
    offset += 30 + nombre.length + cuerpo.length;
  }
  const inicio = offset;
  let tamCentral = 0;
  for (const c of central) {
    const h = Buffer.alloc(46);
    h.writeUInt32LE(0x02014b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(20, 6); h.writeUInt16LE(0x0800, 8); h.writeUInt16LE(c.metodo, 10);
    h.writeUInt16LE(c.hora, 12); h.writeUInt16LE(c.dia, 14); h.writeUInt32LE(c.crc, 16); h.writeUInt32LE(c.comprimido, 20); h.writeUInt32LE(c.tam, 24);
    h.writeUInt16LE(c.nombre.length, 28); h.writeUInt32LE(c.offset, 42);
    await escribir(h); await escribir(c.nombre);
    tamCentral += 46 + c.nombre.length;
  }
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(central.length, 8); fin.writeUInt16LE(central.length, 10);
  fin.writeUInt32LE(tamCentral, 12); fin.writeUInt32LE(inicio, 16);
  await escribir(fin);
  salida.end();
}

module.exports = {
  APP, DATOS, env, MAX_ARCHIVO, limpiarRuta, motivoNoEditable, esTexto, esDeServidor, preparar, resumenPlan, aplicar, planVolver,
  pendiente, confirmar, revertirPendiente, lista, detalle, exportar, listar, leer, espacio, historial, esAdmin, ingresar, cookies, zip,
};
