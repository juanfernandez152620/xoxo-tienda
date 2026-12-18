'use strict';
/* Reportes para descargar en Excel (18/12/2026): ventas, productos, stock, clientes, carritos, cupones y visitas.
 *
 * Cada reporte es un CSV con separador ";" y BOM, que Excel abre bien en castellano. Las fechas van en hora de
 * Argentina. Con desde/hasta (2026-12-01) se filtra por día; sin fechas, va todo.
 * Lo pide /admin → Reportes (nucleo/admin.js). "Todos" junta todos en un ZIP (con nucleo/versiones.js → zip).
 */

const sitio = require('./sitio');
const stock = require('./stock');
const pagos = require('./pagos');

const HORA_AR = -3 * 3600000;
const diaDe = iso => { const t = Date.parse(iso); return Number.isFinite(t) ? new Date(t + HORA_AR).toISOString().slice(0, 10) : ''; };
const horaDe = iso => { const t = Date.parse(iso); return Number.isFinite(t) ? new Date(t + HORA_AR).toISOString().slice(0, 16).replace('T', ' ') : ''; };
const itemsDe = o => (Array.isArray(o.items) && o.items.length ? o.items : o.product ? [{ id: o.product.id, name: o.product.name, n: 1, price: o.productAmount }] : []);
const pagado = o => ['approved', 'review'].includes(o.status);
const cancelado = o => Boolean(o.seguimiento && o.seguimiento.estado === 'cancelado');
const vendido = o => pagado(o) && !cancelado(o);
const ESTADOS = { created: 'Iniciado', pending: 'Esperando el pago', approved: 'Pagado', rejected: 'Rechazado', review: 'Revisar en la financiera', error: 'Error al conectar' };
const MEDIOS = { gocuotas: 'GO cuotas', mercadopago: 'Mercado Pago' };
const CARRITO_PASOS = { carrito: 'Carrito', formulario: 'Abrió el formulario', datos: 'Completando sus datos', enviado: 'Mandó el formulario' };

function rango(desde, hasta) {
  const ok = s => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? String(s) : '');
  const d = ok(desde);
  const h = ok(hasta);
  return { desde: d, hasta: h, dentro: iso => { const dia = diaDe(iso); return Boolean(dia) && (!d || dia >= d) && (!h || dia <= h); } };
}

// Una tabla → CSV para Excel
const celda = v => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100).replace('.', ',');
  if (typeof v === 'boolean') return v ? 'Sí' : 'No';
  const s = String(v);
  return /[";\r\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"` : s;
};
const csv = filas => `\ufeff${filas.map(f => f.map(celda).join(';')).join('\r\n')}\r\n`;

/* ---------- Cada reporte: [encabezados, ...filas] ---------- */
function ventas(pedidos, r) {
  const filas = [['Código', 'Fecha', 'Estado del pago', 'Entrega', 'Productos', 'Unidades', 'Subtotal productos', 'Código de descuento', 'Descuento', 'Envío', 'Total', 'Medio', 'Cuotas', 'Cliente', 'Email', 'Teléfono', 'DNI', 'Dirección', 'Ciudad', 'Provincia', 'CP', 'Sucursal de retiro', 'Diseño', 'Empresa de envío', 'Seguimiento', 'Nota']];
  for (const o of pedidos) {
    if (!r.dentro(o.createdAt)) continue;
    const d = o.delivery || {};
    const seg = o.seguimiento || {};
    const b = o.buyer || {};
    const its = itemsDe(o);
    const subtotal = its.reduce((s, it) => s + (Number(it.price) || 0) * (Number(it.n) || 1), 0);
    filas.push([
      o.ref, horaDe(o.createdAt), ESTADOS[o.status] || o.status, pagos.PASOS[seg.estado] || (pagado(o) ? 'Por preparar' : ''),
      its.map(x => `${x.n || 1} x ${x.name}`).join(' + '), its.reduce((s, x) => s + (Number(x.n) || 1), 0), subtotal,
      o.discount ? o.discount.code : o.coupon || '', o.discount ? o.discount.amount : 0, o.envio ? o.envio.costo : 0, o.amount,
      MEDIOS[o.method] || o.method, o.plan, b.name, b.email, b.phone, b.dni || '',
      d.address || '', d.city || '', d.province || '', d.cp || '', d.branch || (o.envio && o.envio.sucursal) || '', o.version || '',
      pagos.EMPRESAS[seg.empresa] || seg.empresa || '', seg.numero || '', o.nota || '',
    ]);
  }
  return filas;
}

function porProducto(pedidos, r) {
  const site = sitio.cargar();
  const catalogo = new Map([...(site.store.phones ? site.products : []), ...site.extras].map(p => [p.id, p]));
  const m = new Map();
  for (const o of pedidos) {
    if (!vendido(o) || !r.dentro(o.paidAt || o.createdAt)) continue;
    for (const it of itemsDe(o)) {
      const k = it.id || it.name;
      const x = m.get(k) || { id: it.id, nombre: it.name, unidades: 0, pedidos: 0, ventas: 0 };
      x.unidades += Number(it.n) || 1;
      x.pedidos += 1;
      x.ventas += (Number(it.price) || 0) * (Number(it.n) || 1);
      m.set(k, x);
    }
  }
  const filas = [['Código', 'Producto', 'Marca', 'Categoría', 'Precio actual', 'Unidades vendidas', 'Pedidos', 'Vendido ($, sin envío ni descuentos)', 'Precio promedio', 'Oculto']];
  for (const x of [...m.values()].sort((a, b) => b.ventas - a.ventas)) {
    const p = catalogo.get(x.id) || {};
    filas.push([x.id, x.nombre, p.brand || '', p.cat || '', p.price ?? '', x.unidades, x.pedidos, x.ventas, x.unidades ? x.ventas / x.unidades : 0, p.id ? Boolean(p.hidden) : 'ya no está']);
  }
  return filas;
}

function porPeriodo(pedidos, r, largo) {
  const m = new Map();
  const de = k => { if (!m.has(k)) m.set(k, { iniciados: 0, pagados: 0, unidades: 0, ventas: 0, envios: 0, descuentos: 0 }); return m.get(k); };
  for (const o of pedidos) {
    if (r.dentro(o.createdAt)) de(diaDe(o.createdAt).slice(0, largo)).iniciados += 1;
    const cuando = o.paidAt || o.updatedAt || o.createdAt;
    if (!vendido(o) || !r.dentro(cuando)) continue;
    const x = de(diaDe(cuando).slice(0, largo));
    x.pagados += 1;
    x.unidades += itemsDe(o).reduce((s, it) => s + (Number(it.n) || 1), 0);
    x.ventas += Number(o.amount) || 0;
    x.envios += o.envio ? Number(o.envio.costo) || 0 : 0;
    x.descuentos += o.discount ? Number(o.discount.amount) || 0 : 0;
  }
  const filas = [[largo === 7 ? 'Mes' : 'Día', 'Pedidos iniciados', 'Pedidos pagados', 'Unidades', 'Total cobrado', 'De eso, envíos', 'Descuentos dados', 'Ticket promedio']];
  for (const [k, x] of [...m].sort((a, b) => a[0].localeCompare(b[0]))) filas.push([k, x.iniciados, x.pagados, x.unidades, x.ventas, x.envios, x.descuentos, x.pagados ? x.ventas / x.pagados : 0]);
  return filas;
}

function stockActual(pedidos) {
  const site = sitio.cargar();
  const st = stock.admin([...(site.store.phones ? site.products : []), ...site.extras], pedidos);
  const filas = [['Código', 'Producto', 'Oculto', 'Con control de stock', 'Cargado', 'Desde', 'Vendidas desde la carga', 'Reservadas (pagando ahora)', 'Quedan', 'Aviso de poco stock']];
  for (const p of st.productos) filas.push([p.id, p.nombre, p.oculto, p.control, p.control ? p.cantidad : '', p.control ? horaDe(p.desde) : '', p.control ? p.vendidas : '', p.control ? p.reservadas : '', p.control ? p.quedan : '', p.control && p.quedan <= st.aviso]);
  return filas;
}

function movimientosStock(pedidos, r) {
  const site = sitio.cargar();
  const st = stock.admin([...(site.store.phones ? site.products : []), ...site.extras], pedidos, { todos: true });
  const filas = [['Fecha', 'Tipo', 'Código', 'Producto', 'Unidades', 'Pedido', 'Pedido cancelado']];
  for (const m of st.movimientos) {
    if (!r.dentro(m.at)) continue;
    filas.push([horaDe(m.at), m.tipo === 'venta' ? 'Venta' : 'Carga', m.id, m.nombre, m.tipo === 'venta' ? -m.n : m.cantidad ?? 'sin control', m.ref || '', m.tipo === 'venta' ? Boolean(m.cancelado) : '']);
  }
  return filas;
}

function clientes(pedidos, r) {
  const compras = new Map();
  for (const o of pedidos) {
    if (!vendido(o)) continue;
    const k = String((o.buyer && o.buyer.email) || '').toLowerCase();
    if (!k) continue;
    const x = compras.get(k) || { n: 0, total: 0, ultima: '' };
    x.n += 1;
    x.total += Number(o.amount) || 0;
    if (o.createdAt > x.ultima) x.ultima = o.createdAt;
    compras.set(k, x);
  }
  const filas = [['Nombre', 'Email', 'Teléfono', 'Cuenta creada', 'Último ingreso', 'Email confirmado', 'Entra con Google', 'Compras pagadas', 'Total comprado', 'Última compra']];
  for (const c of require('./clientes').lista()) {
    if (!r.dentro(c.creado)) continue;
    const k = String(c.email || '').toLowerCase();
    const x = compras.get(k) || { n: 0, total: 0, ultima: '' };
    filas.push([c.nombre, c.email, c.telefono || '', horaDe(c.creado), horaDe(c.ultimo), c.confirmado, c.google, x.n, x.total, horaDe(x.ultima)]);
  }
  return filas;
}

// Quienes compraron (con o sin cuenta), uno por email
function compradores(pedidos, r) {
  const m = new Map();
  for (const o of pedidos) {
    if (!vendido(o) || !r.dentro(o.createdAt)) continue;
    const b = o.buyer || {};
    const k = String(b.email || '').toLowerCase();
    if (!k) continue;
    const d = o.delivery || {};
    const x = m.get(k) || { nombre: b.name, email: b.email, telefono: b.phone, dni: b.dni, provincia: d.province, ciudad: d.city, n: 0, total: 0, primera: o.createdAt, ultima: o.createdAt };
    x.n += 1;
    x.total += Number(o.amount) || 0;
    if (o.createdAt < x.primera) x.primera = o.createdAt;
    if (o.createdAt > x.ultima) { x.ultima = o.createdAt; x.nombre = b.name; x.telefono = b.phone; x.provincia = d.province; x.ciudad = d.city; }
    m.set(k, x);
  }
  const filas = [['Nombre', 'Email', 'Teléfono', 'DNI', 'Ciudad', 'Provincia', 'Compras', 'Total comprado', 'Primera compra', 'Última compra']];
  for (const x of [...m.values()].sort((a, b) => b.total - a.total)) filas.push([x.nombre, x.email, x.telefono || '', x.dni || '', x.ciudad || '', x.provincia || '', x.n, x.total, horaDe(x.primera), horaDe(x.ultima)]);
  return filas;
}

function carritos(pedidos, r) {
  const filas = [['Fecha', 'Última actividad', 'Estado', 'Hasta dónde llegó', 'Productos', 'Total', 'Nombre', 'Email', 'Teléfono', 'Pedido', 'Estado del pedido', 'Diseño']];
  for (const c of require('./carritos').lista(pedidos)) {
    if (!r.dentro(c.creado)) continue;
    const k = c.contacto || {};
    filas.push([horaDe(c.creado), horaDe(c.actualizado), c.estado, CARRITO_PASOS[c.paso] || c.paso, (c.items || []).map(x => `${x.n || 1} x ${x.name}`).join(' + '), c.total, k.nombre || '', k.email || '', k.telefono || '', c.pedido ? c.pedido.ref : '', c.pedido ? ESTADOS[c.pedido.status] || c.pedido.status : '', c.v || '']);
  }
  return filas;
}

function cupones(pedidos, r) {
  const site = sitio.cargar();
  const m = new Map();
  const de = (code, tipo) => { if (!m.has(code)) m.set(code, { tipo, usos: 0, pagados: 0, descuento: 0, ventas: 0 }); return m.get(code); };
  for (const c of site.codes || []) de(c.code, `Código propio (${c.percent}%)`);
  for (const o of pedidos) {
    if (!r.dentro(o.createdAt)) continue;
    const code = o.discount ? (o.discount.bienvenida ? 'regalo de bienvenida' : o.discount.code) : o.coupon || '';
    if (!code) continue;
    const x = de(code, o.discount && o.discount.bienvenida ? 'Regalo por crear la cuenta' : o.discount ? 'Código propio' : 'Descuento flash');
    x.usos += 1;
    if (!vendido(o)) continue;
    x.pagados += 1;
    x.descuento += o.discount ? Number(o.discount.amount) || 0 : 0;
    x.ventas += Number(o.amount) || 0;
  }
  const vigentes = new Map((site.codes || []).map(c => [c.code, c]));
  const filas = [['Código', 'Tipo', 'Vence', 'Pedidos que lo usaron', 'Pagados', 'Descuento dado', 'Total cobrado con el código']];
  for (const [code, x] of [...m].sort((a, b) => b[1].ventas - a[1].ventas)) filas.push([code, x.tipo, (vigentes.get(code) || {}).until || '', x.usos, x.pagados, x.descuento, x.ventas]);
  return filas;
}

function visitas(r) {
  const est = require('./estadisticas');
  const res = est.resumen(est.sincronizar(), pagos.leerPedidos());
  const NOMBRES = { historia: 'Historia', minimalista: 'Minimalista', 'red-social': 'Red social', profesional: 'Profesional', producto: 'Página de producto' };
  const filas = [['Día', 'Diseño', 'Visitantes', 'Visitas', 'Productos vistos', 'Abrieron un producto', 'Agregaron al carrito', 'Empezaron a pagar', 'Pedidos', 'Pagados', 'Clicks en WhatsApp']];
  for (const d of res.days || []) {
    if (r.desde && d.day < r.desde) continue;
    if (r.hasta && d.day > r.hasta) continue;
    for (const [v, x] of Object.entries(d)) {
      if (v === 'day' || !x || typeof x !== 'object') continue;
      if (!x.visits && !x.visitors && !x.orders) continue;
      filas.push([d.day, NOMBRES[v] || v, x.visitors || 0, x.visits || 0, x.views || 0, x.opens || 0, x.carts || 0, x.checkouts || 0, x.orders || 0, x.paid || 0, x.whatsapp || 0]);
    }
  }
  return filas;
}

/* ---------- Lista de reportes ---------- */
const REPORTES = [
  { id: 'ventas', nombre: 'Ventas: un renglón por pedido', archivo: 'ventas-por-pedido', fechas: true, hacer: (p, r) => ventas(p, r) },
  { id: 'productos', nombre: 'Ventas por producto', archivo: 'ventas-por-producto', fechas: true, hacer: (p, r) => porProducto(p, r) },
  { id: 'dias', nombre: 'Ventas por día', archivo: 'ventas-por-dia', fechas: true, hacer: (p, r) => porPeriodo(p, r, 10) },
  { id: 'meses', nombre: 'Ventas por mes', archivo: 'ventas-por-mes', fechas: true, hacer: (p, r) => porPeriodo(p, r, 7) },
  { id: 'stock', nombre: 'Stock actual', archivo: 'stock-actual', fechas: false, hacer: p => stockActual(p) },
  { id: 'movimientos', nombre: 'Movimientos de stock (cargas y ventas)', archivo: 'stock-movimientos', fechas: true, hacer: (p, r) => movimientosStock(p, r) },
  { id: 'compradores', nombre: 'Compradores (todos los que pagaron)', archivo: 'compradores', fechas: true, hacer: (p, r) => compradores(p, r) },
  { id: 'clientes', nombre: 'Clientes con cuenta', archivo: 'clientes-con-cuenta', fechas: true, hacer: (p, r) => clientes(p, r) },
  { id: 'carritos', nombre: 'Carritos (también los abandonados)', archivo: 'carritos', fechas: true, hacer: (p, r) => carritos(p, r) },
  { id: 'cupones', nombre: 'Códigos de descuento', archivo: 'codigos-de-descuento', fechas: true, hacer: (p, r) => cupones(p, r) },
  { id: 'visitas', nombre: 'Visitas y embudo por diseño, por día', archivo: 'visitas-por-dia', fechas: true, hacer: (p, r) => visitas(r) },
];

function sufijo(r) {
  return r.desde || r.hasta ? `-${r.desde || 'inicio'}-a-${r.hasta || 'hoy'}` : `-${diaDe(new Date().toISOString())}`;
}

// Un reporte: { nombre de archivo, CSV, renglones }
function generar(id, desde, hasta) {
  const rep = REPORTES.find(x => x.id === id);
  if (!rep) return null;
  const r = rango(desde, hasta);
  const filas = rep.hacer(pagos.leerPedidos(), r);
  return { archivo: `${rep.archivo}${rep.fechas ? sufijo(r) : `-${diaDe(new Date().toISOString())}`}.csv`, csv: csv(filas), renglones: filas.length - 1 };
}

// Todos juntos, para el ZIP
function todos(desde, hasta) {
  const r = rango(desde, hasta);
  const pedidos = pagos.leerPedidos();
  return {
    archivo: `reportes${sufijo(r)}.zip`,
    entradas: REPORTES.map(rep => ({ nombre: `${rep.archivo}.csv`, datos: Buffer.from(csv(rep.hacer(pedidos, r)), 'utf8') })),
  };
}

const lista = () => REPORTES.map(({ id, nombre, fechas }) => ({ id, nombre, fechas }));

module.exports = { lista, generar, todos, csv };
