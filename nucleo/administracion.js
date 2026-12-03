'use strict';
/* API de /administracion (03/12/2026): el panel de los vendedores. Las rutas van por ?r=, igual que /admin,
 * y usan las mismas funciones; pero solo deja Inicio, Pedidos, Productos, Stock, Clientes y Cuenta, y
 * Usuarios al administrador. Todo lo demás (textos, anuncio, estadísticas, copias, pagos…) es del dueño. */

const { Problema, limite, limpiarLimite } = require('./archivos');
const sitio = require('./sitio');
const pagos = require('./pagos');
const admin = require('./admin');
const vendedores = require('./vendedores');

// Las del panel completo que un vendedor usa tal cual
const COMPARTIDAS = new Set([
  'POST /subir', 'GET /stock', 'POST /stock', 'POST /stock/aviso', 'GET /clientes', 'POST /pedidos/seguir', 'POST /pedidos/nota',
]);
const sinPermiso = h => h.json(403, { error: 'Eso no se puede hacer desde Administración.' });

// h: { json, leerJson, leerCrudo, ip }
async function api(req, res, url, h) {
  const ruta = `${req.method} ${url.searchParams.get('r') || ''}`;
  res.setHeader('X-Robots-Tag', 'noindex');
  if (req.method !== 'GET' && !admin.mismoOrigen(req)) return h.json(403, { error: 'Origen no permitido' });

  if (ruta === 'POST /login') {
    if (!limite('login-administracion', h.ip, 8, 900)) throw new Problema('Demasiados intentos. Esperá 15 minutos y probá de nuevo.', 429);
    const body = await h.leerJson(2000);
    const u = vendedores.ingresar(body.user, body.password);
    if (!u) {
      console.error(`[administracion] Intento de ingreso fallido desde ${h.ip}`);
      throw new Problema('Usuario o contraseña incorrectos.', 401);
    }
    limpiarLimite('login-administracion', h.ip);
    vendedores.abrir(res, u);
    console.log(`[administracion] Entró "${u.usuario}"`);
    return h.json(200, { ok: true, yo: vendedores.yo(u) });
  }
  const s = vendedores.actual(req);
  if (ruta === 'GET /sesion') return s ? h.json(200, { ok: true, yo: vendedores.yo(s.u) }) : h.json(401, { error: 'Sin sesión' });
  if (!s) return h.json(401, { error: 'Tu sesión venció. Volvé a ingresar.' });
  const u = s.u;
  if (ruta === 'POST /logout') {
    vendedores.cerrar(res);
    return h.json(200, { ok: true });
  }

  // Primer ingreso con la contraseña inicial: antes de cualquier otra cosa, elegir usuario y contraseña propios
  if (u.cambiar) {
    if (ruta !== 'POST /primera') return h.json(403, { error: 'Primero elegí tu usuario y contraseña.', cambiar: true });
    const nuevo = vendedores.primeraVez(u.id, await h.leerJson(2000));
    vendedores.abrir(res, nuevo);
    return h.json(200, { ok: true, yo: vendedores.yo(nuevo) });
  }
  vendedores.estirar(res, s);

  if (COMPARTIDAS.has(ruta)) return admin.atender(ruta, req, res, url, { ...h, por: u.nombre || u.usuario });
  const esAdmin = u.rol === 'admin';

  switch (ruta) {
    case 'GET /sitio':
      return h.json(200, sitio.cargar());

    // Solo los productos (y cuál es el destacado): el resto del contenido queda como está
    case 'POST /sitio': {
      const body = await h.leerJson(2000000);
      const nuevo = body.site || {};
      if (!Array.isArray(nuevo.products) || !Array.isArray(nuevo.extras)) throw new Problema('Faltan los productos. Recargá la página y probá de nuevo.');
      const site = JSON.parse(JSON.stringify(sitio.cargar(true)));
      site.products = nuevo.products;
      site.extras = nuevo.extras;
      if (nuevo.store && typeof nuevo.store.featured === 'string') site.store.featured = nuevo.store.featured;
      const guardado = sitio.guardar(site, body.rev);
      console.log(`[administracion] "${u.usuario}" guardó los productos (rev ${guardado.rev})`);
      return h.json(200, guardado);
    }

    case 'GET /pedidos':
      return h.json(200, { pedidos: pagos.leerPedidos().slice().reverse(), config: pagos.configPublica() });

    // Lo poco que necesita la pantalla: el usuario y hasta cuánto se puede subir
    case 'GET /servidor':
      return h.json(200, { user: u.usuario, uploadLimit: admin.MAX_VIDEO });

    case 'POST /clave': {
      const body = await h.leerJson(2000);
      vendedores.abrir(res, vendedores.cambiarClave(u.id, body.actual, body.nueva));
      return h.json(200, { ok: true });
    }

    // Usuarios: solo el administrador (crea, edita y borra vendedores, y ve las contraseñas)
    case 'GET /usuarios':
      return esAdmin ? h.json(200, { usuarios: vendedores.lista() }) : sinPermiso(h);
    case 'POST /usuarios': {
      if (!esAdmin) return sinPermiso(h);
      const guardado = vendedores.guardarUsuario(await h.leerJson(2000), u);
      // Si se editó a sí mismo, su sesión sigue abierta con los datos nuevos
      if (guardado.id === u.id) vendedores.abrir(res, guardado);
      return h.json(200, { ok: true, usuarios: vendedores.lista(), yo: vendedores.yo(guardado.id === u.id ? guardado : u) });
    }
    case 'POST /usuarios/borrar':
      if (!esAdmin) return sinPermiso(h);
      vendedores.borrar((await h.leerJson(500)).id, u);
      return h.json(200, { ok: true, usuarios: vendedores.lista() });

    default:
      return sinPermiso(h);
  }
}

module.exports = { api };
