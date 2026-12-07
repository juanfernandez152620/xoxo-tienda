'use strict';
/* Carritos (01/12/2026): lo que cada visitante tiene en su carrito, para ver en /admin → Carritos los abandonados.
 *
 * La página manda el carrito cada vez que cambia (POST /api/carrito, con el id del navegador "vid" que ya usan las
 * estadísticas). Se guarda en datos/carritos.json con los precios de la tienda, nunca los del navegador.
 * Datos de la persona: solo si tiene la sesión iniciada (su cuenta) o si después empezó a pagar (el pedido, con lo
 * que escribió al pagar). No se guarda lo que escribe en el formulario si no lo manda.
 * Se guardan los de los últimos 30 días.
 */

const crypto = require('crypto');
const { ruta, escribir, leerJson, aJson } = require('./archivos');
const sitio = require('./sitio');

const CARRITOS = ruta('carritos.json');
const DIAS = 30;
// Sin cambios en este tiempo y sin pedido pagado: abandonado
const ABANDONADO_MIN = 60;

// 07/12/2026: hasta dónde llegó (lo manda la página): el carrito, el formulario de pago, completando sus datos o
// mandó el formulario. Se guarda el más avanzado de ese carrito.
const PASOS = ['carrito', 'formulario', 'datos', 'enviado'];
const leer = () => { const d = leerJson(CARRITOS); return d && typeof d === 'object' && !Array.isArray(d) ? d : {}; };
const guardar = d => escribir(CARRITOS, aJson(d));
const priceOf = p => p.price || (p.cuotas ? p.cuotas[12] * 12 : 0);

// Lo que manda la página: { vid, v, items: [{ id, n }] }. cliente: el de la sesión (o null).
function anotar(body = {}, cliente = null) {
  const vid = typeof body.vid === 'string' && /^[a-z0-9]{6,40}$/i.test(body.vid) ? body.vid : '';
  if (!vid) return false;
  const site = sitio.cargar();
  const catalogo = Object.fromEntries([...(site.store.phones ? site.products : []), ...site.extras].filter(p => !p.hidden).map(p => [p.id, p]));
  const items = (Array.isArray(body.items) ? body.items : []).slice(0, 20)
    .map(it => ({ id: String((it && it.id) || ''), n: Math.min(10, Math.max(1, Math.floor(Number(it && it.n) || 1))) }))
    .filter(it => catalogo[it.id]);
  const d = leer();
  const ahora = new Date().toISOString();
  const antes = d[vid] || null;
  // Un carrito vacío (lo vació o pagó) no borra lo último que tuvo: queda anotado cuándo se vació
  if (!items.length) {
    if (!antes) return true;
    antes.vacioEn = ahora;
  } else {
    const sigue = antes && !antes.vacioEn;
    const pasoAntes = sigue ? PASOS.indexOf(antes.paso) : -1;
    const pasoNuevo = PASOS.indexOf(body.paso);
    d[vid] = {
      vid,
      creado: sigue ? antes.creado : ahora,
      paso: PASOS[Math.max(0, pasoAntes, pasoNuevo)],
      actualizado: ahora,
      v: sitio.VARIANTS.includes(body.v) ? body.v : (antes && antes.v) || '',
      items: items.map(it => ({ ...it, name: catalogo[it.id].name, price: priceOf(catalogo[it.id]) })),
      total: items.reduce((s, it) => s + priceOf(catalogo[it.id]) * it.n, 0),
      ...(cliente ? { cliente: { id: cliente.id, nombre: cliente.nombre, email: cliente.email, telefono: cliente.telefono || '' } } : antes && antes.cliente ? { cliente: antes.cliente } : {}),
    };
  }
  // Los de hace más de 30 días se van
  const limite = Date.now() - DIAS * 864e5;
  for (const [k, c] of Object.entries(d)) if (Date.parse(c.actualizado) < limite) delete d[k];
  guardar(d);
  return true;
}

// Para el panel: cada carrito con su estado, cruzado con los pedidos (por el vid que manda el pago)
// estado: 'compro' (pedido pagado después de armar el carrito) · 'sin-pagar' (empezó a pagar y no terminó) ·
//         'abandonado' (más de una hora sin tocarlo) · 'activo'
function lista(pedidos = []) {
  const d = leer();
  const porVid = {};
  for (const o of pedidos) if (o.vid) (porVid[o.vid] = porVid[o.vid] || []).push(o);
  const ahora = Date.now();
  return Object.values(d).map(c => {
    const suyos = (porVid[c.vid] || []).filter(o => Date.parse(o.createdAt) >= Date.parse(c.creado) - 5 * 60e3)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const pagado = suyos.find(o => ['approved', 'review'].includes(o.status));
    const ultimo = suyos[0] || null;
    const estado = pagado ? 'compro' : ultimo ? 'sin-pagar' : ahora - Date.parse(c.actualizado) > ABANDONADO_MIN * 60e3 ? 'abandonado' : 'activo';
    const ped = pagado || ultimo;
    // Contacto: la cuenta, o lo que escribió al pagar
    const contacto = c.cliente ? { nombre: c.cliente.nombre, email: c.cliente.email, telefono: c.cliente.telefono, de: 'cuenta' }
      : ped ? { nombre: ped.buyer.name, email: ped.buyer.email, telefono: ped.buyer.phone, de: 'pago' } : null;
    return {
      id: crypto.createHash('sha256').update(c.vid).digest('hex').slice(0, 10),
      creado: c.creado, actualizado: c.actualizado, vacioEn: c.vacioEn || null, v: c.v, items: c.items, total: c.total, paso: c.paso || 'carrito',
      estado, contacto, pedido: ped ? { ref: ped.ref, status: ped.status, amount: ped.amount, method: ped.method } : null,
    };
  }).sort((a, b) => String(b.actualizado).localeCompare(String(a.actualizado)));
}

module.exports = { anotar, lista, ABANDONADO_MIN, PASOS };
