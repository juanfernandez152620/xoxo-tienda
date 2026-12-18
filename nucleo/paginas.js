'use strict';
/* Páginas: la principal (Historia en /), la entrada que reparte a los visitantes entre los diseños (/anuncio/), los diseños y el panel.
   Las plantillas (plantillas/*.html) tienen marcas {{...}} que se completan con el contenido de la tienda. */

const fs = require('fs');
const path = require('path');
const { PUBLICO, PLANTILLAS, BASE_URL } = require('./entorno');
const sitio = require('./sitio');
const pagos = require('./pagos');
const stock = require('./stock');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Datos dentro de un <script>: sin "<", ">" ni "&" que puedan cerrar la etiqueta
const js = v => JSON.stringify(v)
  .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
  .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

const plantillas = new Map();
function plantilla(nombre) {
  const file = path.join(PLANTILLAS, nombre);
  const mtime = fs.statSync(file).mtimeMs;
  const hit = plantillas.get(nombre);
  if (hit && hit.mtime === mtime) return hit.html;
  const html = fs.readFileSync(file, 'utf8');
  plantillas.set(nombre, { mtime, html });
  return html;
}

// Dirección de un archivo con su fecha: el navegador baja la versión nueva cuando cambia
function asset(p) {
  let v = '';
  try { v = `?v=${Math.floor(fs.statSync(path.join(PUBLICO, p)).mtimeMs)}`; } catch {}
  return esc(p + v);
}

// Logo arriba del título (se elige en /admin → Tienda y textos; vacío no muestra nada)
const heroLogo = site => (site.texts.heroLogo ? `<img class="cyber-logo" src="${esc(site.texts.heroLogo)}" alt="" width="150" height="121">` : '');

// Sucursales con su dirección y el link para llegar
// 27/11/2026: con la foto del local arriba (en el pie de Minimalista no se ve: lo esconde su CSS)
function sucursales(site) {
  return site.store.branches.map(b => {
    const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.address)}`;
    // "Dirección a confirmar" (sucursal de ejemplo) no lleva el link al mapa
    const real = b.address && !/a confirmar/i.test(b.address);
    const foto = (b.photos && b.photos[0]) || b.photo;
    return `<li class="suc">${foto ? `<img class="suc-foto" src="${esc(foto)}" alt="El local de ${esc(b.name)}" loading="lazy" decoding="async">` : ''}<b>Sucursal ${esc(b.name)}</b>${b.address
      ? `<span>${esc(b.address)}</span>${real ? `<a href="${esc(maps)}" target="_blank" rel="noopener">Cómo llegar</a>` : ''}`
      : `<span>${esc(site.store.city)}</span>`}</li>`;
  }).join('');
}

// Los datos de la tienda para las páginas. cat: la categoría de la página (/historia/audio/), o vacío en el inicio.
function datos(pago, cat, diseno) {
  const d = sitio.publico();
  // Qué medios de pago se ven (27/11/2026: Mercado Pago apagado hasta tener su webhook): sin Mercado Pago, las
  // páginas no muestran las cuotas con crédito ni lo nombran
  const medios = { mercadopago: pagos.estadoMedio('mercadopago').enabled, gocuotas: pagos.estadoMedio('gocuotas').enabled, compraMinima: pagos.COMPRA_MINIMA };
  // Cartel flotante de la promo (Black Week): solo en los diseños de la tienda, mientras esté vigente
  const promo = (sitio.VARIANTS.includes(diseno) || diseno === 'producto') && d.site.promo;
  return `<script>window.TB_BASE = "";
    window.TB_DISENO = ${js(diseno || '')};
    window.TB_PAGOS = ${js(medios)};
    window.STORE = ${js(d.store)};
    window.PRODUCTS = ${js(d.products)};
    window.EXTRAS = ${js(d.extras)};
    window.SITE = ${js(d.site)};
    window.STOCK = ${js(stock.publico(pagos.leerPedidos()))};
    window.CATEGORIA = ${js(cat || '')};${pago ? "\n    window.TB_MODE = 'pago';" : ''}</script>\n${promo ? `  <script src="${asset('/shared/promo.js')}" defer></script>\n` : ''}`;
}

// Título de la pestaña: en las páginas de categoría va la categoría adelante
function titulo(site, cat) {
  const c = cat && site.categories.find(x => x.id === cat);
  return c ? `${c.name} · ${site.store.name}` : site.texts.seoTitle;
}

// 10/12/2026: Píxel de Meta (el código que da Meta). Va en todas las páginas de la tienda (no en /admin ni
// /administracion) y cuenta cada visita (PageView). Los otros avisos los manda la tienda con window.TB_META:
// AddToCart (shared/carrito.js), InitiateCheckout y Purchase (shared/checkout.js; Purchase = tocó "Pagar con …" y el
// pedido se creó). 18/12/2026: el número del píxel se carga en /admin → Tienda y textos (vacío = sin píxel), y solo
// manda datos desde el dominio de la tienda (BASE_URL): en la vista previa local no carga nada de Meta y lo que se
// habría mandado queda en window.TB_PIXEL_PRUEBA.
const HOST_TIENDA = (() => {
  let h = '';
  try { h = new URL(BASE_URL).hostname.replace(/^www\./, ''); } catch {}
  return !h || h === 'localhost' || /\.(localhost|test)$/.test(h) || /^[\d.]+$/.test(h) || h.includes(':') ? '' : h;
})();
const HOST_RE = HOST_TIENDA ? `/(^|\\.)${HOST_TIENDA.replace(/\./g, '\\.')}$/` : '/^$/';
const pixel = () => {
  const id = sitio.cargar().store.metaPixel;
  return id ? pixelDe(id) : '';
};
const pixelDe = PIXEL_META => `<script>
  (function (w) {
    if (${HOST_RE}.test(location.hostname)) {
      !function(f,b,e,v,n,t,s)
      {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
      n.callMethod.apply(n,arguments):n.queue.push(arguments)};
      if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
      n.queue=[];t=b.createElement(e);t.async=!0;
      t.src=v;s=b.getElementsByTagName(e)[0];
      s.parentNode.insertBefore(t,s)}(window, document,'script',
      'https://connect.facebook.net/en_US/fbevents.js');
    } else {
      w.fbq = function () { (w.TB_PIXEL_PRUEBA = w.TB_PIXEL_PRUEBA || []).push([].slice.call(arguments)); };
    }
    w.fbq('init', '${PIXEL_META}');
    w.fbq('track', 'PageView');
    // Un aviso a Meta; con id (el del pedido), Meta no lo cuenta dos veces
    w.TB_META = function (evento, datos, id) {
      try { if (id) w.fbq('track', evento, datos || {}, { eventID: String(id) }); else w.fbq('track', evento, datos || {}); } catch (e) {}
    };
  })(window);
  </script>
  <noscript><img height="1" width="1" style="display:none" alt=""
  src="https://www.facebook.com/tr?id=${PIXEL_META}&amp;ev=PageView&amp;noscript=1"></noscript>`;

function render(nombre, cat = '') {
  const site = sitio.cargar();
  const pago = pagos.activo();
  const c = cat && site.categories.find(x => x.id === cat);
  return plantilla(nombre).replace(/\{\{(\w+)(?::([^}]+))?\}\}/g, (marca, clave, arg) => {
    switch (clave) {
      case 'texto': return esc(site.texts[arg] ?? '');
      case 'titulo': return esc(titulo(site, cat));
      case 'descripcion': return esc(c ? `${c.title}. ${site.texts.seoDescription}` : site.texts.seoDescription);
      case 'asset': return asset(arg);
      case 'og_image': return esc(sitio.ogImage());
      case 'hero_logo': return heroLogo(site);
      case 'sucursales': return sucursales(site);
      case 'datos': return datos(pago, cat, nombre.replace(/\.html$/, ''));
      case 'pago': return pago ? `<script src="${asset('/shared/checkout.js')}"></script>\n  <script src="${asset('/shared/carrito.js')}" defer></script>` : '';
      case 'cat': return esc(cat);
      case 'pixel': return pixel();
      default: return marca;
    }
  });
}

// Un diseño (y sus páginas de categoría): si en /admin se eligió mostrar solo otro, redirige
// (salvo para el admin o con ?ver)
function diseno(variant, url, esAdmin, cat = '') {
  const { mode } = sitio.cargar().ab;
  if (mode !== 'split' && mode !== variant && !url.searchParams.has('ver') && !esAdmin) {
    return { redirect: `/${mode}/${cat ? `${cat}/` : ''}` };
  }
  return { html: render(`${variant}.html`, cat) };
}

// La página principal: el diseño de sitio.PRINCIPAL (Historia) en / y en /<categoría>/, sin redirigir
const principal = (cat = '') => render(`${sitio.PRINCIPAL}.html`, cat);

// Entrada (/anuncio/ y /anuncio/<categoría>/): elige el diseño en el navegador, lo guarda en localStorage y
// redirige. El mismo visitante ve siempre el mismo diseño, salvo que en /admin se cambie la ronda o el modo.
// 04/12/2026: sin categoría, se sortea una de las que tienen productos; y la página baja sola a los productos
// (tb:ir-productos, lo lee shared/secciones.js), salvo que el link sea de un producto (#x=, #p=, #v=)
function entrada(url, origen, cat = '') {
  const site = sitio.cargar();
  const limpio = v => (typeof v === 'string' && /^[\w.-]{1,40}$/.test(v) ? v : '');
  const src = limpio(url.searchParams.get('src')) || limpio(url.searchParams.get('utm_source')) || origen;
  const cats = sitio.CATS.filter(id => site.extras.some(p => p.cat === id && !p.hidden));
  // ?probar=<diseño> (/admin → Anuncio → Probar): entra como alguien del anuncio, pero en ese diseño y sin
  // cambiar el que tiene guardado ese navegador
  const probar = url.searchParams.get('probar');
  const forzar = sitio.EN_PRUEBA.includes(probar) ? probar : '';
  // 10/12/2026: el fbclid que agrega Meta al link del anuncio pasa a la página del diseño: con él, el píxel sabe de
  // qué anuncio vino la compra
  const fb = url.searchParams.get('fbclid');
  const fbclid = typeof fb === 'string' && /^[\w.-]{1,500}$/.test(fb) ? fb : '';
  const cfg = { mode: site.ab.mode, weights: site.ab.weights, round: site.ab.round, src, base: '', cat, cats, forzar, fbclid };
  const t = site.texts;
  return `<!doctype html>
<html lang="es-AR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(t.seoTitle)}</title>
<meta name="description" content="${esc(t.seoDescription)}">
<meta property="og:title" content="${esc(t.seoTitle)}">
<meta property="og:description" content="${esc(t.seoDescription)}">
<meta property="og:image" content="${esc(sitio.ogImage())}">
<link rel="icon" href="/media/marca/xoxo-avatar.svg">
<style>html{background:#fff}</style>
<script>
(function (c) {
  var key = 'tb:variante', a = null;
  try { a = JSON.parse(localStorage.getItem(key)); } catch (e) {}
  var names = Object.keys(c.weights).filter(function (k) { return c.weights[k] > 0; });
  var allowed = c.mode === 'split' ? names : [c.mode];
  if (c.forzar) a = { v: c.forzar };
  else if (!a || allowed.indexOf(a.v) < 0 || a.r !== c.round) {
    var v = c.mode;
    if (c.mode === 'split') {
      // Sorteo según la parte de cada diseño
      var total = 0, i;
      for (i = 0; i < names.length; i++) total += c.weights[names[i]];
      var r = Math.random() * total;
      for (i = 0; i < names.length; i++) { v = names[i]; r -= c.weights[names[i]]; if (r < 0) break; }
    }
    a = { v: v, r: c.round, t: Date.now() };
    try { localStorage.setItem(key, JSON.stringify(a)); } catch (e) {}
  }
  try { sessionStorage.setItem('tb:entrada', JSON.stringify({ src: c.src, ref: document.referrer })); } catch (e) {}
  var cat = c.cat || (c.cats.length ? c.cats[Math.floor(Math.random() * c.cats.length)] : '');
  if (!/^#[pvx]=/.test(location.hash)) { try { sessionStorage.setItem('tb:ir-productos', '1'); } catch (e) {} }
  location.replace(c.base + '/' + a.v + '/' + (cat ? cat + '/' : '') + (c.fbclid ? '?fbclid=' + encodeURIComponent(c.fbclid) : '') + location.hash);
})(${js(cfg)});
</script>
</head>
<body><noscript><p><a href="/${cat ? `${esc(cat)}/` : ''}">Entrar a la tienda</a></p></noscript></body>
</html>
`;
}

// 07/12/2026: anuncio de un solo producto (/anuncio/producto/<id>/): todo sobre ese producto y 3 recomendados al
// final, sin menú ni otras categorías. Lo arma publico/producto/app.js con los datos de siempre (window.EXTRAS).
function productoAnuncio(id) {
  const site = sitio.cargar();
  const p = site.extras.find(x => x.id === id && !x.hidden);
  if (!p) return null;
  const pago = pagos.activo();
  const foto = (p.gallery && p.gallery[0]) || '';
  return plantilla('producto.html').replace(/\{\{(\w+)(?::([^}]+))?\}\}/g, (marca, clave, arg) => {
    switch (clave) {
      case 'titulo': return esc(`${p.name} · ${site.store.name}`);
      case 'descripcion': return esc(p.pitch || site.texts.seoDescription);
      case 'og_image': return esc(foto ? sitio.absoluta(foto) : sitio.ogImage());
      case 'asset': return asset(arg);
      case 'datos': return `${datos(pago, p.cat, 'producto')}  <script>window.PRODUCTO_ID = ${js(p.id)};</script>\n`;
      case 'ab': return js({ mode: site.ab.mode, weights: site.ab.weights, round: site.ab.round, disenos: ['historia', 'minimalista'] });
      case 'pago': return pago ? `<script src="${asset('/shared/checkout.js')}"></script>\n  <script src="${asset('/shared/carrito.js')}" defer></script>` : '';
      case 'pixel': return pixel();
      default: return marca;
    }
  });
}

const admin = () => render('admin.html');
const administracion = () => render('administracion.html');
// Seguí tu compra (/seguimiento): código + email → estado, entrega y comprobante
const seguimiento = () => render('seguimiento.html');
// La cuenta del cliente (/cuenta): ingresar o registrarse, Mis compras y Mis datos
const cuenta = () => render('cuenta.html');

module.exports = { diseno, entrada, principal, productoAnuncio, admin, administracion, seguimiento, cuenta, esc };
