'use strict';
/* Cambios de contenido que llegan en el JSON de una IA (18/12/2026): productos, textos y ajustes de la tienda, y stock.
 *
 * Los pide el arranque (servidor.js) por /api/interno/… cuando se aplica una versión o se vuelve atrás
 * (ver nucleo/versiones.js). Antes de guardar, todo pasa por la misma revisión que el panel (sitio.normalizar).
 * Cada cambio devuelve cómo estaba antes y cómo quedó, para poder deshacerlo. El stock no vuelve atrás: es lo que hay
 * en el depósito, y se corrige en /admin → Stock.
 *
 * Formato (lo explica la guía para la IA):
 *   productos: [{ accion: 'crear', producto: {…}, posicion?: 'primero' } | { accion: 'editar', id, campos: {…} }
 *               | { accion: 'ocultar' | 'mostrar' | 'borrar', id }]
 *   ajustes:   [{ ruta: 'texts.seoTitle', valor: '…' }]       (cualquier dato del contenido, salvo los productos)
 *   stock:     [{ id, cantidad }]                             (cantidad null = sin control de stock)
 */

const sitio = require('./sitio');
const stock = require('./stock');
const pagos = require('./pagos');
const { Problema } = require('./archivos');

const copia = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const PROHIBIDOS = /^(rev|updatedAt|extras|products)(\.|$)/;
const codigoDe = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');

function partes(ruta) {
  const r = String(ruta ?? '').trim();
  if (!/^[A-Za-z0-9_]+(\.[A-Za-z0-9_-]+)*$/.test(r)) throw new Problema(`"${r}": la ruta va con puntos, por ejemplo texts.seoTitle`, 400);
  if (PROHIBIDOS.test(r)) throw new Problema(`"${r}": eso no se cambia con "ajustes" (los productos van en "productos")`, 400);
  return r.split('.');
}
function leerRuta(o, ps) {
  for (const p of ps) { if (o === null || typeof o !== 'object') return undefined; o = o[p]; }
  return o;
}
function ponerRuta(o, ps, valor) {
  for (const [i, p] of ps.slice(0, -1).entries()) {
    if (o[p] === null || typeof o[p] !== 'object') o[p] = /^\d+$/.test(ps[i + 1]) ? [] : {};
    o = o[p];
  }
  const k = ps[ps.length - 1];
  if (valor === undefined) delete o[k]; else o[k] = valor;
}
const lista = (v, nombre) => {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new Problema(`"${nombre}" tiene que ser una lista`, 400);
  return v;
};

// Qué cambió entre el contenido de antes y el de después, en los productos y datos tocados
function registrar(antes, despues, ids, rutas) {
  const registros = [];
  for (const id of ids) {
    const pos = antes.extras.findIndex(x => x.id === id);
    const a = pos >= 0 ? antes.extras[pos] : null;
    const d = despues.extras.find(x => x.id === id) || null;
    if (!igual(a, d)) registros.push({ tipo: 'producto', id, antes: copia(a), despues: copia(d), pos: pos >= 0 ? pos : despues.extras.findIndex(x => x.id === id) });
  }
  for (const ruta of rutas) {
    const ps = ruta.split('.');
    const a = leerRuta(antes, ps);
    const d = leerRuta(despues, ps);
    if (!igual(a, d)) registros.push({ tipo: 'ajuste', ruta, antes: copia(a), despues: copia(d) });
  }
  return registros;
}

const resumirRegistro = r => (r.tipo === 'producto'
  ? { tipo: 'producto', id: r.id, nombre: (r.despues || r.antes || {}).name || r.id, accion: !r.despues ? 'borrado' : !r.antes ? 'nuevo' : r.antes.hidden !== r.despues.hidden && igual({ ...r.antes, hidden: 0 }, { ...r.despues, hidden: 0 }) ? (r.despues.hidden ? 'oculto' : 'visible') : 'cambia' }
  : r.tipo === 'ajuste' ? { tipo: 'ajuste', ruta: r.ruta, accion: r.antes === undefined ? 'nuevo' : 'cambia', valor: typeof r.despues === 'string' ? r.despues.slice(0, 120) : r.despues }
    : { tipo: 'stock', id: r.id, cantidad: r.despues });

/* Revisa los cambios sin guardar nada. Devuelve el contenido como quedaría, los registros y los errores. */
function preparar(body) {
  body = body && typeof body === 'object' ? body : {};
  const actual = sitio.cargar(true);
  const site = copia(actual);
  const errores = [];
  const avisos = [];
  const ids = new Set();
  const rutas = new Set();
  const stockOps = [];
  let productos = [];
  let ajustes = [];
  let cantidades = [];
  try { productos = lista(body.productos, 'productos'); ajustes = lista(body.ajustes, 'ajustes'); cantidades = lista(body.stock, 'stock'); } catch (err) { errores.push(err.message); }

  productos.forEach((op, i) => {
    const et = `Producto ${i + 1}`;
    try {
      if (!op || typeof op !== 'object') throw new Problema(`${et}: formato inválido`, 400);
      const accion = String(op.accion || '').trim().toLowerCase();
      if (accion === 'crear') {
        if (!op.producto || typeof op.producto !== 'object') throw new Problema(`${et}: falta "producto" con sus datos`, 400);
        const p = copia(op.producto);
        let id = codigoDe(p.id);
        if (id && site.extras.some(x => x.id === id)) throw new Problema(`${et}: ya hay un producto con el código "${id}". Para cambiarlo, la acción es "editar".`, 400);
        if (!id) {
          const base = codigoDe([p.brand, p.name].filter(Boolean).join(' ')) || 'producto';
          id = base;
          for (let k = 2; site.extras.some(x => x.id === id); k++) id = `${base}-${k}`;
        }
        p.id = id;
        site.extras.splice(op.posicion === 'primero' ? 0 : site.extras.length, 0, p);
        ids.add(id);
      } else if (['editar', 'ocultar', 'mostrar', 'borrar'].includes(accion)) {
        const id = String(op.id ?? '').trim();
        const k = site.extras.findIndex(x => x.id === id);
        if (k < 0) throw new Problema(`${et}: no hay ningún producto con el código "${id}"`, 400);
        if (accion === 'editar') {
          if (!op.campos || typeof op.campos !== 'object') throw new Problema(`${et}: falta "campos" con lo que cambia`, 400);
          const campos = copia(op.campos);
          if ('id' in campos && campos.id !== id) { avisos.push(`${et}: el código de un producto no se cambia (queda "${id}")`); delete campos.id; }
          Object.assign(site.extras[k], campos);
        } else if (accion === 'borrar') site.extras.splice(k, 1);
        else site.extras[k].hidden = accion === 'ocultar';
        ids.add(id);
      } else {
        throw new Problema(`${et}: la acción tiene que ser "crear", "editar", "ocultar", "mostrar" o "borrar"`, 400);
      }
    } catch (err) {
      if (!(err instanceof Problema)) throw err;
      errores.push(err.message);
    }
  });

  ajustes.forEach((op, i) => {
    try {
      if (!op || typeof op !== 'object' || !('valor' in op)) throw new Problema(`Ajuste ${i + 1}: tiene que traer "ruta" y "valor"`, 400);
      const ps = partes(op.ruta);
      ponerRuta(site, ps, op.valor === null ? null : copia(op.valor));
      rutas.add(ps.join('.'));
    } catch (err) {
      if (!(err instanceof Problema)) throw err;
      errores.push(err.message.startsWith('Ajuste') ? err.message : `Ajuste ${i + 1}: ${err.message}`);
    }
  });

  let normalizado = null;
  if (ids.size || rutas.size) {
    try { normalizado = sitio.normalizar(site); } catch (err) {
      if (!(err instanceof Problema)) throw err;
      errores.push(`El contenido no pasa la revisión: ${err.message}`);
    }
  }
  const final = normalizado || actual;
  for (const r of rutas) {
    if (leerRuta(final, r.split('.')) === undefined) avisos.push(`"${r}" no es un dato de la tienda: no se va a guardar`);
  }

  cantidades.forEach((op, i) => {
    const et = `Stock ${i + 1}`;
    if (!op || typeof op !== 'object') return errores.push(`${et}: formato inválido`);
    const id = String(op.id ?? '').trim();
    const p = final.extras.find(x => x.id === id);
    if (!p) return errores.push(`${et}: no hay ningún producto con el código "${id}"`);
    const sinControl = op.cantidad === null || op.cantidad === '';
    if (!sinControl && (!Number.isInteger(op.cantidad) || op.cantidad < 0 || op.cantidad > 100000)) return errores.push(`${et}: la cantidad va como un número entero, 0 o más (o null para no llevar control)`);
    stockOps.push({ id, cantidad: sinControl ? null : op.cantidad, nombre: p.name });
  });

  const registros = normalizado ? registrar(actual, normalizado, ids, rutas) : [];
  const resumen = [...registros.map(resumirRegistro), ...stockOps.map(s => ({ tipo: 'stock', id: s.id, nombre: s.nombre, cantidad: s.cantidad }))];
  return { normalizado, registros, stockOps, errores, avisos, resumen };
}

const publicoDe = r => ({ errores: r.errores, avisos: r.avisos, resumen: r.resumen });

function revisar(body) {
  return publicoDe(preparar(body));
}

function aplicar(body) {
  const r = preparar(body);
  if (r.errores.length) throw new Problema(r.errores.join(' · '), 400);
  if (r.registros.length) sitio.guardar(r.normalizado);
  const registros = [...r.registros];
  if (r.stockOps.length) {
    const pedidos = pagos.leerPedidos();
    for (const s of r.stockOps) {
      const antes = (stock.calcular(pedidos)[s.id] || {}).cantidad;
      stock.cargar({ id: s.id, cantidad: s.cantidad, nombre: s.nombre }, pedidos);
      registros.push({ tipo: 'stock', id: s.id, nombre: s.nombre, antes: antes === undefined ? null : antes, despues: s.cantidad });
    }
  }
  return { registros, resumen: r.resumen, avisos: r.avisos };
}

/* Deshace registros (del más nuevo al más viejo): cada producto o dato vuelve a como estaba antes.
   probar: true = solo revisa y cuenta qué cambiaría. */
function volver(registros, probar = false) {
  const actual = sitio.cargar(true);
  const site = copia(actual);
  const ids = new Set();
  const rutas = new Set();
  const avisos = [];
  for (const r of Array.isArray(registros) ? registros : []) {
    if (!r || typeof r !== 'object') continue;
    if (r.tipo === 'producto' && typeof r.id === 'string') {
      const k = site.extras.findIndex(x => x.id === r.id);
      if (r.antes) {
        if (k >= 0) site.extras[k] = copia(r.antes);
        else site.extras.splice(Math.max(0, Math.min(Number.isInteger(r.pos) ? r.pos : site.extras.length, site.extras.length)), 0, copia(r.antes));
      } else if (k >= 0) site.extras.splice(k, 1);
      ids.add(r.id);
    } else if (r.tipo === 'ajuste' && typeof r.ruta === 'string') {
      const ps = r.ruta.split('.');
      ponerRuta(site, ps, r.antes === undefined ? undefined : copia(r.antes));
      rutas.add(r.ruta);
    } else if (r.tipo === 'stock') {
      avisos.push(`El stock de "${r.nombre || r.id}" no vuelve atrás: revisalo en Stock.`);
    }
  }
  if (!ids.size && !rutas.size) return { registros: [], resumen: [], avisos };
  let normalizado;
  try { normalizado = sitio.normalizar(site); } catch (err) {
    if (!(err instanceof Problema)) throw err;
    throw new Problema(`No se pudo volver el contenido atrás: ${err.message}`, 400);
  }
  const nuevos = registrar(actual, normalizado, ids, rutas);
  if (!probar && nuevos.length) sitio.guardar(normalizado);
  return { registros: nuevos, resumen: nuevos.map(resumirRegistro), avisos };
}

// Lo que necesita la guía para la IA: los productos, un ejemplo, las categorías y el contenido entero
function contexto() {
  const site = sitio.cargar();
  return {
    tienda: site.store.name,
    productos: site.extras.map(p => ({ id: p.id, nombre: p.name, marca: p.brand, tipo: p.group, categoria: p.cat, precio: p.price, precioLista: p.listPrice, oculto: p.hidden, fotos: (p.gallery || []).length, video: Boolean(p.video) })),
    ejemplo: site.extras.find(p => !p.hidden && !p.example) || site.extras[0] || null,
    categorias: site.categories.map(c => ({ id: c.id, nombre: c.name })),
    iconos: sitio.EXTRA_ICONS,
    cuotasCredito: sitio.CUOTAS_CREDITO,
    sitio: site,
  };
}

module.exports = { revisar, aplicar, volver, contexto };
