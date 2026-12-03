'use strict';
/* Usuarios de /administracion (03/12/2026): el panel para los vendedores de la tienda.
 *
 * Hay dos tipos:
 *   - "admin": el administrador de los vendedores. Además de vender, ve los usuarios con sus contraseñas
 *     y crea, edita o borra vendedores.
 *   - "vendedor": Inicio, Pedidos, Productos, Stock, Clientes y su Cuenta.
 * La primera vez se crea el usuario "admin" con una contraseña inicial; al entrar por primera vez tiene que
 * elegir su propio usuario y contraseña (la inicial deja de servir).
 *
 * Las contraseñas se pueden ver desde /admin → Cuenta y desde Usuarios (el administrador), porque se las
 * olvidan: por eso se guardan cifradas con la clave secreta del servidor (AES-GCM) y no con un hash.
 * La sesión es una cookie firmada que dura 12 horas y solo vale en /administracion. Cambiar el usuario o la
 * contraseña cierra las sesiones abiertas de esa persona. */

const fs = require('fs');
const crypto = require('crypto');
const { HTTPS } = require('./entorno');
const { ruta, Problema, escribir, leerJson, aJson, ahoraIso } = require('./archivos');
const sesion = require('./sesion');

const ARCHIVO = ruta('vendedores.json');
const RUTA = '/administracion';
const COOKIE = 'tb_vend';
const HORAS = 12;
const MIN_CLAVE = 8;
const INICIAL = { usuario: 'admin', clave: '123456' };
const ROLES = { admin: 'Administrador', vendedor: 'Vendedor' };

/* ---------- Contraseñas: cifradas, para poder mostrarlas ---------- */
const llave = () => crypto.createHash('sha256').update(`${sesion.config().secreto}|vendedores`).digest();
function cifrar(clave) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', llave(), iv);
  const data = Buffer.concat([c.update(String(clave), 'utf8'), c.final()]);
  return ['gcm', iv, c.getAuthTag(), data].map(x => (typeof x === 'string' ? x : x.toString('base64url'))).join('$');
}
function descifrar(guardada) {
  try {
    const [tipo, iv, tag, data] = String(guardada || '').split('$');
    if (tipo !== 'gcm') return null;
    const d = crypto.createDecipheriv('aes-256-gcm', llave(), Buffer.from(iv, 'base64url'));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}

/* ---------- Archivo ---------- */
let cache = null;
let cacheMtime = 0;
const mtime = () => { try { return fs.statSync(ARCHIVO).mtimeMs; } catch { return 0; } };
const nuevoId = () => crypto.randomBytes(6).toString('hex');

function leer() {
  if (cache && mtime() === cacheMtime) return cache;
  let d = leerJson(ARCHIVO);
  if (!d) {
    if (fs.existsSync(ARCHIVO)) {
      // Dañado: no se vuelve a la contraseña inicial (cualquiera podría entrar); se arreglan desde /admin → Cuenta
      console.error(`[administracion] ${ARCHIVO} está dañado: creá los usuarios de nuevo desde /admin → Cuenta`);
      d = { usuarios: [] };
    } else {
      d = { usuarios: [{ id: nuevoId(), usuario: INICIAL.usuario, nombre: 'Administrador', rol: 'admin', clave: cifrar(INICIAL.clave), cambiar: true, creado: ahoraIso() }] };
      guardarTodo(d);
      console.log(`  Administración: usuario "${INICIAL.usuario}" con la contraseña inicial (se cambia al entrar por primera vez)`);
    }
  }
  if (!Array.isArray(d.usuarios)) d.usuarios = [];
  cache = d;
  cacheMtime = mtime();
  return d;
}
function guardarTodo(d) {
  escribir(ARCHIVO, `${aJson({ usuarios: d.usuarios }, true)}\n`);
  cache = null;
}

// Lo que ve el propio usuario (sin la contraseña)
const yo = u => ({ id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, cambiar: Boolean(u.cambiar) });
// Para Usuarios y /admin → Cuenta: con la contraseña a la vista
function lista() {
  return leer().usuarios.map(u => ({ ...yo(u), clave: descifrar(u.clave) || '', creado: u.creado || '', ultimo: u.ultimo || '' }));
}

/* ---------- Validaciones ---------- */
const limpiarUsuario = u => String(u ?? '').trim().toLowerCase();
function validarUsuario(usuario, d, propio) {
  if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) throw new Problema('El usuario tiene que tener de 3 a 30 letras o números, sin espacios ni acentos (también se puede usar . - _).');
  if (d.usuarios.some(x => x.usuario === usuario && x !== propio)) throw new Problema('Ya hay otra persona con ese usuario. Elegí otro.');
}
function validarClave(clave, usuario) {
  clave = String(clave ?? '');
  if (clave.length < MIN_CLAVE) throw new Problema(`La contraseña tiene que tener al menos ${MIN_CLAVE} caracteres.`);
  if (clave.length > 100) throw new Problema('La contraseña es demasiado larga.');
  if (clave === INICIAL.clave) throw new Problema('Elegí una contraseña distinta de la inicial.');
  if (clave.toLowerCase() === usuario) throw new Problema('La contraseña no puede ser igual al usuario.');
  return clave;
}
const limpiarNombre = (n, usuario) => String(n ?? '').trim().replace(/\s+/g, ' ').slice(0, 60) || usuario;

/* ---------- Crear, editar y borrar ---------- */
// quien: 'dueno' desde /admin, o el usuario de /administracion que lo hace (tiene que ser "admin")
function guardarUsuario(body = {}, quien) {
  const d = leer();
  const id = String(body.id || '');
  const u = id ? d.usuarios.find(x => x.id === id) : null;
  if (id && !u) throw new Problema('No encontré ese usuario. Recargá la página.', 404);
  const dueno = quien === 'dueno';
  if (!dueno) {
    if (!quien || quien.rol !== 'admin') throw new Problema('Solo el administrador puede manejar los usuarios.', 403);
    if (u && u.id !== quien.id && u.rol !== 'vendedor') throw new Problema('A otro administrador lo cambia el dueño desde el panel completo.', 403);
  }
  const usuario = limpiarUsuario(body.usuario ?? (u && u.usuario));
  validarUsuario(usuario, d, u);
  const clave = String(body.clave ?? '');
  if (!u || clave) validarClave(clave, usuario);
  // El tipo lo elige el dueño; el administrador crea vendedores y no se cambia el suyo
  const rol = dueno && ROLES[body.rol] ? body.rol : u ? u.rol : 'vendedor';
  const datos = { usuario, nombre: limpiarNombre(body.nombre ?? (u && u.nombre), usuario), rol };
  if (clave) Object.assign(datos, { clave: cifrar(clave), cambiar: false });
  let guardado;
  if (u) {
    Object.assign(u, datos);
    guardado = u;
  } else {
    guardado = { id: nuevoId(), ...datos, creado: ahoraIso() };
    d.usuarios.push(guardado);
  }
  guardarTodo(d);
  console.log(`[administracion] ${u ? 'Editado' : 'Nuevo'} usuario "${usuario}" (${rol}) por ${dueno ? 'el dueño' : quien.usuario}`);
  return guardado;
}

function borrar(id, quien) {
  const d = leer();
  const u = d.usuarios.find(x => x.id === String(id || ''));
  if (!u) throw new Problema('No encontré ese usuario. Recargá la página.', 404);
  if (quien !== 'dueno') {
    if (!quien || quien.rol !== 'admin') throw new Problema('Solo el administrador puede manejar los usuarios.', 403);
    if (u.id === quien.id) throw new Problema('No te podés borrar a vos mismo.');
    if (u.rol !== 'vendedor') throw new Problema('A otro administrador lo borra el dueño desde el panel completo.', 403);
  }
  d.usuarios = d.usuarios.filter(x => x !== u);
  guardarTodo(d);
  console.log(`[administracion] Borrado el usuario "${u.usuario}" por ${quien === 'dueno' ? 'el dueño' : quien.usuario}`);
}

// Primer ingreso con la contraseña inicial: elige su usuario, su nombre y su contraseña
function primeraVez(id, body = {}) {
  const d = leer();
  const u = d.usuarios.find(x => x.id === id);
  if (!u || !u.cambiar) throw new Problema('Ya elegiste tu usuario y contraseña.', 400);
  const usuario = limpiarUsuario(body.usuario);
  validarUsuario(usuario, d, u);
  const clave = validarClave(body.clave, usuario);
  Object.assign(u, { usuario, nombre: limpiarNombre(body.nombre ?? u.nombre, usuario), clave: cifrar(clave), cambiar: false });
  guardarTodo(d);
  console.log(`[administracion] Primer ingreso: "${usuario}" eligió su usuario y contraseña`);
  return u;
}

// Desde Cuenta: su propia contraseña, sabiendo la actual
function cambiarClave(id, actual, nueva) {
  const d = leer();
  const u = d.usuarios.find(x => x.id === id);
  if (!u) throw new Problema('No encontré tu usuario.', 404);
  const guardada = descifrar(u.clave);
  if (guardada === null || !sesion.iguales(String(actual ?? ''), guardada)) throw new Problema('La contraseña actual no es correcta.', 400);
  u.clave = cifrar(validarClave(nueva, u.usuario));
  guardarTodo(d);
  return u;
}

/* ---------- Ingreso y sesión ---------- */
function ingresar(usuario, clave) {
  const d = leer();
  const u = d.usuarios.find(x => x.usuario === limpiarUsuario(usuario));
  // Se compara siempre (aunque el usuario no exista), para no dar pistas de cuál estaba mal
  const guardada = u ? descifrar(u.clave) : null;
  const ok = sesion.iguales(String(clave ?? ''), guardada ?? crypto.randomBytes(16).toString('hex'));
  if (!u || guardada === null || !ok) return null;
  u.ultimo = ahoraIso();
  guardarTodo(d);
  return u;
}

const firma = (u, exp) => crypto.createHmac('sha256', sesion.config().secreto)
  .update(`tb_vend|${u.id}|${u.usuario}|${u.rol}|${u.clave}|${exp}`).digest('hex');
const cookie = (valor, segundos) => `${COOKIE}=${valor}; Path=${RUTA}; Max-Age=${segundos}; HttpOnly; SameSite=Strict${HTTPS ? '; Secure' : ''}`;
function abrir(res, u) {
  const exp = Math.floor(Date.now() / 1000) + HORAS * 3600;
  res.setHeader('Set-Cookie', cookie(`${u.id}.${exp}.${firma(u, exp)}`, HORAS * 3600));
}
const cerrar = res => res.setHeader('Set-Cookie', cookie('', 0));

// { u, exp } si hay una sesión válida; null si no (o si a esa persona la borraron o le cambiaron la contraseña)
function actual(req) {
  const m = /^([a-f0-9]{12})\.(\d{10})\.([a-f0-9]{64})$/.exec(sesion.cookies(req)[COOKIE] || '');
  if (!m) return null;
  const exp = Number(m[2]);
  if (exp < Date.now() / 1000) return null;
  const u = leer().usuarios.find(x => x.id === m[1]);
  if (!u || !sesion.iguales(firma(u, exp), m[3])) return null;
  return { u, exp };
}
// Mientras se usa el panel, la sesión se estira
function estirar(res, s) {
  if (s.exp - Date.now() / 1000 < (HORAS - 1) * 3600) abrir(res, s.u);
}

module.exports = {
  ARCHIVO, ROLES, MIN_CLAVE, yo, lista, guardarUsuario, borrar, primeraVez, cambiarClave, ingresar, abrir, cerrar, actual, estirar,
};
