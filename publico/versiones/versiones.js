/* Página de versiones (18/12/2026): cambiar la tienda con el JSON de una IA, ver y volver a versiones, editar archivos
   y bajar el código. Habla con /api/versiones/* del arranque (servidor.js). No se puede cambiar desde el panel. */
'use strict';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const peso = b => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : b >= 1024 ? `${Math.round(b / 1024)} KB` : `${b} B`);
const fecha = iso => new Date(iso).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const esperar = ms => new Promise(r => setTimeout(r, ms));

async function api(ruta, opciones = {}) {
  const { cuerpo, crudo, metodo } = opciones;
  const init = { method: metodo || (cuerpo !== undefined || crudo ? 'POST' : 'GET'), headers: { 'x-tb': '1' }, credentials: 'same-origin' };
  if (crudo) { init.body = crudo; init.headers['content-type'] = 'application/octet-stream'; }
  else if (cuerpo !== undefined) { init.body = JSON.stringify(cuerpo); init.headers['content-type'] = 'application/json'; }
  let r;
  try { r = await fetch(`/api/versiones${ruta}`, init); } catch { throw new Error('No hay conexión con la tienda. Probá de nuevo en unos segundos.'); }
  let d = {};
  try { d = await r.json(); } catch {}
  if (r.status === 401 && ruta !== '/login') { mostrarLogin(); throw new Error(d.error || 'Tu sesión venció.'); }
  if (!r.ok) throw Object.assign(new Error(d.error || `Error ${r.status}`), { datos: d, status: r.status });
  return d;
}

function mostrarError(el, err) {
  el.textContent = err ? (err.message || String(err)) : '';
  el.hidden = !err;
}

/* ---------- Ventana de confirmación ---------- */
function confirmar(titulo, html, si = 'Sí') {
  return new Promise(ok => {
    $('#modal-titulo').textContent = titulo;
    $('#modal-cuerpo').innerHTML = html;
    $('#modal-si').textContent = si;
    $('#modal').hidden = false;
    const cerrar = v => { $('#modal').hidden = true; $('#modal-si').onclick = null; $('#modal-no').onclick = null; ok(v); };
    $('#modal-si').onclick = () => cerrar(true);
    $('#modal-no').onclick = () => cerrar(false);
  });
}

/* ---------- Ingreso ---------- */
function mostrarLogin() {
  $('#app').hidden = true;
  $('#login').hidden = false;
}
$('#form-login').addEventListener('submit', async e => {
  e.preventDefault();
  const f = new FormData(e.target);
  try {
    await api('/login', { cuerpo: { usuario: f.get('usuario'), clave: f.get('clave') } });
    e.target.reset();
    mostrarError($('#login-error'), null);
    iniciar();
  } catch (err) { mostrarError($('#login-error'), err); }
});

/* ---------- Estado de la tienda (arriba) ---------- */
let estado = null;
async function actualizarEstado() {
  try {
    estado = await api('/estado');
    const chip = $('#estado-tienda');
    if (estado.pendiente) { chip.className = 'chip warn'; chip.textContent = 'Probando el último cambio…'; }
    else if (!estado.tienda) { chip.className = 'chip warn'; chip.textContent = 'La tienda se está reiniciando'; }
    else { chip.className = 'chip good'; chip.textContent = estado.ultima ? `Andando · versión ${estado.ultima.n}` : 'Andando · versión original'; }
    $('#espacio').textContent = `${estado.codigo ? `Código de la tienda: ${estado.codigo}. ` : ''}Las versiones guardadas ocupan ${peso(estado.espacio)}.`;
  } catch {}
}
setInterval(() => { if (!$('#app').hidden) actualizarEstado(); }, 15000);

/* ---------- Pestañas ---------- */
const CARGAR = { versiones: cargarVersiones, archivos: cargarArchivos };
document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => abrirPestana(b.dataset.tab)));
function abrirPestana(id) {
  document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === id)));
  document.querySelectorAll('.tab').forEach(t => { t.hidden = t.id !== `tab-${id}`; });
  if (CARGAR[id]) CARGAR[id]();
  history.replaceState(null, '', `#${id}`);
}

/* ---------- 1. La guía ---------- */
async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); return true; } catch {}
  const t = document.createElement('textarea');
  t.value = texto;
  document.body.append(t);
  t.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch {}
  t.remove();
  return ok;
}
async function copiarGuia(boton) {
  const antes = boton.textContent;
  boton.disabled = true;
  try {
    const { texto } = await api('/guia?copiar=1');
    boton.textContent = (await copiar(texto)) ? '¡Copiada! Pegala en la IA' : 'No se pudo copiar: usá Descargar';
  } catch (err) { boton.textContent = err.message; }
  setTimeout(() => { boton.textContent = antes; boton.disabled = false; }, 3500);
}
async function cargarAreas() {
  try {
    const { areas } = await api('/areas');
    $('#areas').innerHTML = areas.map(a => `<label><input type="checkbox" value="${esc(a.id)}"${['historia', 'compartido'].includes(a.id) ? ' checked' : ''}> <span>${esc(a.nombre)} <small class="soft">(${a.archivos} archivos, ${peso(a.peso)})</small></span></label>`).join('');
  } catch (err) { $('#areas').textContent = err.message; }
}
function guiaCompleta() {
  const areas = [...document.querySelectorAll('#areas input:checked')].map(i => i.value);
  if (!areas.length) return alert('Elegí al menos una parte de la tienda.');
  location.href = `/api/versiones/guia-completa?areas=${encodeURIComponent(areas.join(','))}`;
}

/* ---------- 2. Pegar la respuesta y los adjuntos ---------- */
const adjuntos = new Map(); // nombre → { url } o { error }
const nombresAdjuntos = texto => [...new Set([...String(texto).matchAll(/adjunto:([^"'\s,\]}]+)/g)].map(m => m[1]))];
function mostrarAdjuntos() {
  const nombres = nombresAdjuntos($('#texto-ia').value);
  $('#adjuntos').hidden = !nombres.length;
  $('#lista-adjuntos').innerHTML = nombres.map(n => {
    const a = adjuntos.get(n.toLowerCase());
    const est = !a ? '<span class="chip warn">falta</span>' : a.subiendo ? '<span class="chip">subiendo…</span>' : a.error ? `<span class="chip bad">${esc(a.error)}</span>` : '<span class="chip good">listo</span>';
    return `<li><code>${esc(n)}</code> ${est}</li>`;
  }).join('');
}
$('#texto-ia').addEventListener('input', () => { mostrarAdjuntos(); $('#revision').hidden = true; });
$('#archivo-ia').addEventListener('change', async e => {
  const f = e.target.files[0];
  if (!f) return;
  $('#texto-ia').value = await f.text();
  e.target.value = '';
  mostrarAdjuntos();
  $('#revision').hidden = true;
});
$('#archivos-adjuntos').addEventListener('change', async e => {
  const nombres = nombresAdjuntos($('#texto-ia').value).map(n => n.toLowerCase());
  const archivos = [...e.target.files];
  e.target.value = '';
  for (const f of archivos) {
    const clave = f.name.toLowerCase();
    if (!nombres.includes(clave)) { alert(`"${f.name}" no está nombrado en el cambio. Los nombres tienen que coincidir.`); continue; }
    adjuntos.set(clave, { subiendo: true });
    mostrarAdjuntos();
    try {
      const { url } = await api('/adjunto', { crudo: f });
      adjuntos.set(clave, { url });
    } catch (err) { adjuntos.set(clave, { error: err.message }); }
    mostrarAdjuntos();
  }
});
// El texto con los adjuntos ya subidos reemplazados por su dirección
function textoFinal() {
  let texto = $('#texto-ia').value;
  const faltan = [];
  for (const n of nombresAdjuntos(texto)) {
    const a = adjuntos.get(n.toLowerCase());
    if (!a || !a.url) { faltan.push(n); continue; }
    texto = texto.split(`adjunto:${n}`).join(a.url);
  }
  if (faltan.length) throw new Error(`Faltan adjuntar: ${faltan.join(', ')}. Elegilos con el botón "Elegir las fotos o videos".`);
  return texto;
}

/* ---------- 3. Revisar y aplicar ---------- */
const ACCIONES = { editar: 'cambia', reemplazar: 'se reemplaza', crear: 'nuevo', borrar: 'se borra', cambia: 'cambia', nuevo: 'nuevo', borrado: 'se borra' };
function htmlRevision(r) {
  const partes = [];
  if (r.titulo) partes.push(`<h3>${esc(r.titulo)}</h3>`);
  if (r.descripcion) partes.push(`<p class="soft">${esc(r.descripcion)}</p>`);
  if (r.errores && r.errores.length) partes.push(`<div class="error"><b>No se puede aplicar:</b><ul class="cosas">${r.errores.map(e => `<li>${esc(e)}</li>`).join('')}</ul>Pasale estos errores a la IA y pedile el JSON corregido.</div>`);
  if (r.archivos && r.archivos.length) {
    partes.push(`<p><b>Archivos (${r.archivos.length})</b></p><ul class="cosas">${r.archivos.map(a => `<li><code>${esc(a.ruta)}</code> — ${ACCIONES[a.accion] || a.accion}${a.texto && (a.mas || a.menos) ? ` <small class="soft">(+${a.mas} −${a.menos} renglones)</small>` : ''}${a.servidor ? ' <span class="chip warn">servidor</span>' : ''}</li>`).join('')}</ul>`);
  }
  if (r.contenido && r.contenido.length) partes.push(`<p><b>Productos y textos (${r.contenido.length})</b></p><ul class="cosas">${r.contenido.map(htmlContenido).join('')}</ul>`);
  if (r.avisos && r.avisos.length) partes.push(`<div class="aviso"><ul class="cosas">${r.avisos.map(a => `<li>${esc(a)}</li>`).join('')}</ul></div>`);
  if (r.reinicio) partes.push('<p class="tip">Este cambio toca el servidor: al aplicarlo, la tienda se reinicia (unos segundos). Si no arranca bien, vuelve sola a como estaba.</p>');
  return partes.join('');
}
function htmlContenido(c) {
  if (c.tipo === 'producto') {
    const que = { nuevo: 'producto nuevo', borrado: 'se borra', oculto: 'se oculta', visible: 'se muestra', cambia: 'cambia' }[c.accion] || c.accion;
    return `<li>Producto <b>${esc(c.nombre || c.id)}</b> — ${que}</li>`;
  }
  if (c.tipo === 'ajuste') return `<li>Dato <code>${esc(c.ruta)}</code> — ${c.accion === 'nuevo' ? 'nuevo' : 'cambia'}${typeof c.valor === 'string' ? `: «${esc(c.valor)}»` : ''}</li>`;
  return `<li>Stock de <b>${esc(c.nombre || c.id)}</b> — ${c.cantidad === null || c.cantidad === undefined ? 'sin control' : `${c.cantidad} unidades`}</li>`;
}
let revisado = '';
async function revisar() {
  mostrarError($('#error-ia'), null);
  $('#resultado').hidden = true;
  let texto;
  try { texto = textoFinal(); } catch (err) { return mostrarError($('#error-ia'), err); }
  if (!texto.trim()) return mostrarError($('#error-ia'), new Error('Pegá primero la respuesta de la IA.'));
  try {
    const r = await api('/revisar', { cuerpo: { texto } });
    revisado = texto;
    $('#revision-cuerpo').innerHTML = htmlRevision(r);
    $('[data-act="aplicar"]').hidden = r.errores.length > 0;
    $('#revision').hidden = false;
    $('#revision').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) { mostrarError($('#error-ia'), err); }
}
async function aplicar(boton) {
  boton.disabled = true;
  try {
    const r = await api('/aplicar', { cuerpo: { texto: revisado } });
    $('#revision').hidden = true;
    await mostrarResultado(r.version, $('#resultado'));
    $('#texto-ia').value = '';
    adjuntos.clear();
    mostrarAdjuntos();
  } catch (err) {
    if (err.datos && err.datos.revision) { $('#revision-cuerpo').innerHTML = htmlRevision(err.datos.revision); $('[data-act="aplicar"]').hidden = true; }
    else mostrarError($('#error-ia'), err);
  } finally { boton.disabled = false; }
}
// Si el cambio reinicia la tienda, espera a que se sepa si quedó o si volvió sola
async function mostrarResultado(v, el) {
  el.hidden = false;
  if (v.estado !== 'probando') {
    el.innerHTML = `<p class="ok">Listo: se aplicó y quedó guardado como la <b>versión ${v.n}</b>. Ya se ve en la tienda.</p><div class="row"><a class="btn" href="/" target="_blank" rel="noopener">Ver la tienda</a><button class="btn" type="button" data-tab-ir="versiones">Ver las versiones</button></div>`;
    actualizarEstado();
    return;
  }
  el.innerHTML = '<p class="progreso">Reiniciando la tienda y revisando que ande… (hasta 30 segundos)</p>';
  for (let i = 0; i < 40; i++) {
    await esperar(1500);
    let e;
    try { e = await api('/estado'); } catch { continue; }
    if (!e.pendiente && e.ultimoResultado && e.ultimoResultado.n === v.n) {
      el.innerHTML = e.ultimoResultado.ok
        ? `<p class="ok">Listo: la tienda arrancó bien con el cambio. Quedó como la <b>versión ${v.n}</b>.</p><div class="row"><a class="btn" href="/" target="_blank" rel="noopener">Ver la tienda</a></div>`
        : `<div class="error"><b>El cambio no dejaba arrancar la tienda, así que volvió sola a como estaba.</b><br>Motivo: ${esc(e.ultimoResultado.motivo)}<br>Pasale este error a la IA y pedile que lo corrija.</div>`;
      actualizarEstado();
      return;
    }
  }
  el.innerHTML = '<p class="aviso">La tienda está tardando en arrancar. Mirá en Versiones cómo quedó en un minuto.</p>';
}

/* ---------- Versiones ---------- */
const ORIGEN = { ia: 'Con IA', editor: 'Editado a mano', subida: 'Archivo subido', volver: 'Vuelta atrás', automatica: 'Automática' };
async function cargarVersiones() {
  const el = $('#lista-versiones');
  try {
    const { versiones } = await api('/lista');
    if (!versiones.length) { el.innerHTML = '<p class="soft">Todavía no hay cambios: la tienda está como la original.</p>'; return; }
    el.innerHTML = versiones.map((v, i) => {
      const chip = v.estado === 'probando' ? '<span class="chip warn">probando</span>' : v.estado === 'revertida' ? '<span class="chip bad">no arrancó: se deshizo sola</span>' : i === 0 ? '<span class="chip good">la actual</span>' : '';
      const cosas = [v.archivos.length ? `${v.archivos.length} archivo${v.archivos.length === 1 ? '' : 's'}` : '', v.contenido.length ? `${v.contenido.length} producto${v.contenido.length === 1 ? '' : 's'} o texto${v.contenido.length === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ');
      const botones = [`<button class="btn small" type="button" data-act="ver" data-n="${v.n}">Ver qué cambió</button>`];
      if (i > 0 && v.estado !== 'revertida') botones.push(`<button class="btn small" type="button" data-act="volver" data-n="${v.n}">Volver a esta versión</button>`);
      if (i === 0 && v.estado === 'ok' && v.origen !== 'automatica') botones.push(`<button class="btn small" type="button" data-act="volver" data-n="${v.n - 1}" data-deshacer="1">Deshacer este cambio</button>`);
      botones.push(`<a class="btn small" href="/api/versiones/exportar?n=${v.n}">Descargar (JSON)</a>`);
      return `<article class="version">
        <div class="version-cab"><b>${v.n}. ${esc(v.titulo)}</b> ${chip}</div>
        <div class="version-meta">${fecha(v.fecha)} · ${ORIGEN[v.origen] || v.origen}${cosas ? ` · ${cosas}` : ''}</div>
        ${v.descripcion ? `<p class="soft" style="margin:6px 0 0">${esc(v.descripcion)}</p>` : ''}
        <div class="version-acciones">${botones.join('')}</div>
        <div class="version-detalle" id="detalle-${v.n}" hidden></div>
      </article>`;
    }).join('');
  } catch (err) { el.innerHTML = `<p class="error">${esc(err.message)}</p>`; }
}
async function verVersion(n, boton) {
  const el = $(`#detalle-${n}`);
  if (!el.hidden) { el.hidden = true; boton.textContent = 'Ver qué cambió'; return; }
  el.hidden = false;
  el.innerHTML = '<p class="progreso">Cargando…</p>';
  boton.textContent = 'Ocultar';
  try {
    const v = await api(`/version?n=${n}`);
    const partes = [];
    for (const a of v.archivos) {
      let cuerpo;
      if (!a.texto) cuerpo = `<p class="soft">Archivo de imagen o video: ${a.antes ? (a.despues ? 'se reemplazó' : 'se borró') : 'es nuevo'}.</p>`;
      else if (a.grande) cuerpo = '<p class="soft">Es muy grande para mostrarlo acá.</p>';
      else cuerpo = htmlDiff(a.antes || '', a.despues || '');
      partes.push(`<details class="diff-arch"${v.archivos.length <= 3 ? ' open' : ''}><summary>${esc(a.ruta)}</summary>${cuerpo}</details>`);
    }
    for (const c of v.contenido || []) {
      if (c.tipo === 'producto') partes.push(`<details class="diff-arch"><summary>Producto: ${esc((c.despues || c.antes || {}).name || c.id)}</summary>${htmlDiff(c.antes ? JSON.stringify(c.antes, null, 2) : '', c.despues ? JSON.stringify(c.despues, null, 2) : '')}</details>`);
      else if (c.tipo === 'ajuste') partes.push(`<details class="diff-arch"><summary>Dato: ${esc(c.ruta)}</summary>${htmlDiff(c.antes === undefined ? '' : JSON.stringify(c.antes, null, 2), c.despues === undefined ? '' : JSON.stringify(c.despues, null, 2))}</details>`);
      else partes.push(`<p class="soft">Stock de ${esc(c.nombre || c.id)}: ${c.antes ?? 'sin control'} → ${c.despues ?? 'sin control'}</p>`);
    }
    if (v.motivo) partes.push(`<p class="error">Motivo: ${esc(v.motivo)}</p>`);
    el.innerHTML = partes.join('') || '<p class="soft">Sin detalle.</p>';
  } catch (err) { el.innerHTML = `<p class="error">${esc(err.message)}</p>`; }
}

// Diferencias renglón por renglón (lo que se agregó en verde, lo que se sacó en rojo, con 3 renglones alrededor)
function htmlDiff(a, b) {
  const A = a ? a.split(/\r?\n/) : [];
  const B = b ? b.split(/\r?\n/) : [];
  let ini = 0;
  while (ini < A.length && ini < B.length && A[ini] === B[ini]) ini++;
  let fa = A.length;
  let fb = B.length;
  while (fa > ini && fb > ini && A[fa - 1] === B[fb - 1]) { fa--; fb--; }
  const ops = [];
  for (let i = 0; i < ini; i++) ops.push([' ', A[i]]);
  const ma = A.slice(ini, fa);
  const mb = B.slice(ini, fb);
  if (ma.length * mb.length <= 4e6) {
    const n = ma.length;
    const m = mb.length;
    const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = ma[i] === mb[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && ma[i] === mb[j]) { ops.push([' ', ma[i]]); i++; j++; }
      else if (i < n && (j >= m || L[i + 1][j] >= L[i][j + 1])) { ops.push(['-', ma[i]]); i++; }
      else { ops.push(['+', mb[j]]); j++; }
    }
  } else {
    ma.forEach(l => ops.push(['-', l]));
    mb.forEach(l => ops.push(['+', l]));
  }
  for (let i = fa; i < A.length; i++) ops.push([' ', A[i]]);
  const mostrar = new Uint8Array(ops.length);
  ops.forEach(([t], k) => { if (t !== ' ') for (let d = Math.max(0, k - 3); d <= Math.min(ops.length - 1, k + 3); d++) mostrar[d] = 1; });
  const filas = [];
  let salto = false;
  let total = 0;
  ops.forEach(([t, l], k) => {
    if (!mostrar[k]) { salto = true; return; }
    if (total > 1500) return;
    if (salto && filas.length) filas.push('<div class="sep">…</div>');
    salto = false;
    total++;
    filas.push(`<div class="${t === '+' ? 'a' : t === '-' ? 'd' : ''}">${t === ' ' ? ' ' : t} ${esc(l)}</div>`);
  });
  if (total > 1500) filas.push('<div class="sep">(hay más cambios: descargá la versión para verlos todos)</div>');
  return filas.length ? `<div class="diff">${filas.join('')}</div>` : '<p class="soft">Sin diferencias de texto.</p>';
}

async function volverA(n, deshacer) {
  try {
    const r = await api('/volver-revisar', { cuerpo: { n } });
    if (!r.archivos.length && !r.contenido.length) return alert('La tienda ya está igual que en esa versión.');
    const titulo = deshacer ? '¿Deshacer el último cambio?' : n === 0 ? '¿Volver a la tienda original?' : `¿Volver a la versión ${n}?`;
    const html = `<p>${n === 0 ? 'La tienda va a quedar como antes del primer cambio.' : `La tienda va a quedar como estaba en la versión ${n}.`} Esto también queda guardado como una versión, así que después lo podés deshacer.</p>${htmlRevision({ archivos: r.archivos, contenido: r.contenido, avisos: r.avisos, reinicio: r.reinicio })}<p class="soft">Los pedidos, clientes, estadísticas y el stock no cambian.</p>`;
    if (!(await confirmar(titulo, html, deshacer ? 'Sí, deshacer' : 'Sí, volver'))) return;
    const out = await api('/volver', { cuerpo: { n } });
    abrirPestana('ia');
    await mostrarResultado(out.version, $('#resultado'));
  } catch (err) { alert(err.message); }
}

/* ---------- Archivos ---------- */
let archivos = [];
async function cargarArchivos() {
  try {
    archivos = (await api('/archivos')).archivos;
    pintarArchivos();
  } catch (err) { $('#lista-archivos').innerHTML = `<p class="error">${esc(err.message)}</p>`; }
}
function pintarArchivos() {
  const q = $('#buscar-archivo').value.trim().toLowerCase();
  const lista = q ? archivos.filter(f => f.ruta.toLowerCase().includes(q)) : archivos;
  const carpetas = new Map();
  for (const f of lista) {
    const k = f.ruta.includes('/') ? f.ruta.slice(0, f.ruta.lastIndexOf('/')) : '(carpeta principal)';
    if (!carpetas.has(k)) carpetas.set(k, []);
    carpetas.get(k).push(f);
  }
  if (!lista.length) { $('#lista-archivos').innerHTML = '<p class="soft">No hay archivos con ese nombre.</p>'; return; }
  $('#lista-archivos').innerHTML = [...carpetas].map(([k, fs]) => `<details class="carpeta"${q || carpetas.size === 1 ? ' open' : ''}><summary>${esc(k)} <small class="soft">(${fs.length})</small></summary><ul>${fs.map(f => `<li><button type="button" data-abrir="${esc(f.ruta)}"><span>${esc(f.ruta.split('/').pop())}${f.protegido ? ' 🔒' : ''}</span><small>${peso(f.peso)}</small></button></li>`).join('')}</ul></details>`).join('');
}
$('#buscar-archivo').addEventListener('input', pintarArchivos);
const urlPublica = r => (r.startsWith('publico/') ? `/${r.slice('publico/'.length)}` : '');

async function abrirArchivo(ruta, nuevo = false) {
  const el = $('#editor');
  el.hidden = false;
  el.innerHTML = '<p class="progreso">Abriendo…</p>';
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  try {
    const f = nuevo ? { ruta, texto: true, contenido: '', peso: 0, protegido: '' } : await api(`/archivo?ruta=${encodeURIComponent(ruta)}`);
    const pub = urlPublica(f.ruta);
    const ext = f.ruta.split('.').pop().toLowerCase();
    const partes = [`<div class="editor-cab"><code>${esc(f.ruta)}</code> <small class="soft">${nuevo ? 'archivo nuevo' : peso(f.peso)}</small>${f.protegido ? ' <span class="chip">solo para ver</span>' : ''}</div>`];
    if (f.protegido) partes.push(`<p class="aviso">No se puede cambiar desde el panel: ${esc(f.protegido)}.</p>`);
    if (f.texto) {
      partes.push(`<textarea class="editor-texto" id="editor-texto" spellcheck="false"${f.protegido ? ' readonly' : ''}>${esc(f.contenido)}</textarea>`);
      if (!f.protegido) partes.push('<label class="campo">Qué cambiaste (opcional, para la lista de versiones) <input id="editor-titulo" maxlength="140"></label>');
    } else if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'avif'].includes(ext) && pub) {
      partes.push(`<img class="vista-media" src="${esc(pub)}?ver=${Date.now()}" alt="">`);
    } else if (['mp4', 'webm'].includes(ext) && pub) {
      partes.push(`<video class="vista-media" src="${esc(pub)}?ver=${Date.now()}" controls muted playsinline></video>`);
    } else {
      partes.push('<p class="soft">Este archivo no es de texto: lo podés descargar o reemplazar.</p>');
    }
    const botones = [];
    if (f.texto && !f.protegido) botones.push(`<button class="btn primary" type="button" data-act="guardar-archivo" data-ruta="${esc(f.ruta)}">Guardar</button>`);
    if (!f.protegido) botones.push(`<label class="btn">${nuevo ? 'Subir el archivo' : 'Reemplazar subiendo otro'} <input type="file" data-subir="${esc(f.ruta)}" hidden></label>`);
    if (!nuevo) botones.push(`<a class="btn" href="/api/versiones/archivo?ruta=${encodeURIComponent(f.ruta)}&descargar=1">Descargar</a>`);
    if (pub && !nuevo && !f.ruta.endsWith('.js')) botones.push(`<a class="btn" href="${esc(pub)}" target="_blank" rel="noopener">Abrir</a>`);
    if (!f.protegido && !nuevo) botones.push(`<button class="btn danger" type="button" data-act="borrar-archivo" data-ruta="${esc(f.ruta)}">Borrar</button>`);
    botones.push('<button class="btn" type="button" data-act="cerrar-editor">Cerrar</button>');
    partes.push(`<div class="row">${botones.join('')}</div><p class="error" id="editor-error" hidden></p><div id="editor-resultado"></div>`);
    el.innerHTML = partes.join('');
  } catch (err) { el.innerHTML = `<p class="error">${esc(err.message)}</p>`; }
}
async function guardarArchivo(ruta, boton) {
  boton.disabled = true;
  mostrarError($('#editor-error'), null);
  try {
    const out = await api('/archivo', { cuerpo: { ruta, contenido: $('#editor-texto').value, titulo: $('#editor-titulo').value } });
    $('#editor-titulo').value = '';
    await mostrarResultado(out.version, $('#editor-resultado'));
    cargarArchivos();
  } catch (err) { mostrarError($('#editor-error'), err); }
  boton.disabled = false;
}
async function subirArchivo(ruta, archivo) {
  mostrarError($('#editor-error'), null);
  $('#editor-resultado').innerHTML = '<p class="progreso">Subiendo…</p>';
  try {
    const out = await api(`/subir?ruta=${encodeURIComponent(ruta)}`, { crudo: archivo });
    await mostrarResultado(out.version, $('#editor-resultado'));
    await cargarArchivos();
    abrirArchivo(ruta);
  } catch (err) { $('#editor-resultado').innerHTML = ''; mostrarError($('#editor-error'), err); }
}
async function borrarArchivo(ruta) {
  if (!(await confirmar('¿Borrar el archivo?', `<p><code>${esc(ruta)}</code> se va a borrar de la tienda. Queda guardado en las versiones, así que lo podés recuperar.</p>`, 'Sí, borrar'))) return;
  try {
    const out = await api('/archivo-borrar', { cuerpo: { ruta } });
    await mostrarResultado(out.version, $('#editor-resultado'));
    cargarArchivos();
  } catch (err) { mostrarError($('#editor-error'), err); }
}
async function nuevoArchivo() {
  const ok = await confirmar('Archivo nuevo', '<label class="campo">Dirección del archivo <input id="ruta-nueva" placeholder="publico/historia/nuevo.css"></label><p class="soft">Con la carpeta: por ejemplo <code>publico/shared/aviso.js</code> o <code>publico/media/fotos/banner.jpg</code>.</p>', 'Crear');
  if (!ok) return;
  const ruta = $('#ruta-nueva').value.trim().replace(/^\/+/, '');
  if (!ruta) return;
  if (archivos.some(f => f.ruta === ruta)) return abrirArchivo(ruta);
  abrirArchivo(ruta, true);
}

/* ---------- Botones ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act], [data-abrir], [data-tab-ir]');
  if (!b) return;
  if (b.dataset.abrir) return abrirArchivo(b.dataset.abrir);
  if (b.dataset.tabIr) return abrirPestana(b.dataset.tabIr);
  const acciones = {
    'copiar-guia': () => copiarGuia(b),
    'guia-completa': guiaCompleta,
    revisar,
    aplicar: () => aplicar(b),
    cancelar: () => { $('#revision').hidden = true; },
    ver: () => verVersion(Number(b.dataset.n), b),
    volver: () => volverA(Number(b.dataset.n), Boolean(b.dataset.deshacer)),
    'guardar-archivo': () => guardarArchivo(b.dataset.ruta, b),
    'borrar-archivo': () => borrarArchivo(b.dataset.ruta),
    'cerrar-editor': () => { $('#editor').hidden = true; },
    'nuevo-archivo': nuevoArchivo,
  };
  if (acciones[b.dataset.act]) acciones[b.dataset.act]();
});
document.addEventListener('change', e => {
  const input = e.target.closest('[data-subir]');
  if (input && input.files[0]) { subirArchivo(input.dataset.subir, input.files[0]); input.value = ''; }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').hidden) $('#modal-no').click(); });
window.addEventListener('hashchange', () => { const tab = location.hash.slice(1); if (!$('#app').hidden && document.getElementById(`tab-${tab}`)) abrirPestana(tab); });

/* ---------- Arranque ---------- */
async function iniciar() {
  let s;
  try { s = await api('/sesion'); } catch { s = { admin: false }; }
  if (!s.admin) return mostrarLogin();
  $('#login').hidden = true;
  $('#app').hidden = false;
  actualizarEstado();
  cargarAreas();
  const tab = location.hash.slice(1);
  abrirPestana(['ia', 'versiones', 'archivos', 'copia'].includes(tab) ? tab : 'ia');
}
iniciar();
