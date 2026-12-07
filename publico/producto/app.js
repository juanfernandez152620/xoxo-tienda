/* Anuncio de un solo producto (07/12/2026): xoxotecno.com.ar/anuncio/producto/<id>/
 *
 * Para la gente que llega desde un anuncio: un solo producto, sin menú ni otras categorías, y todo lo que da
 * confianza (los locales, la garantía, cómo se paga con débito). Arriba de todo, el video. Al final, 3 recomendados.
 * Usa lo mismo que los diseños: los datos de la página (window.EXTRAS, STORE, SITE), el precio en cuotas de
 * /admin → Anuncio (shared/vidriera.js), el carrito y el pago (shared/carrito.js y checkout.js) y la mascota.
 */
(() => {
  'use strict';

  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = new Intl.NumberFormat('es-AR');
  const money = n => '$' + fmt.format(Math.round(n));

  const { STORE, EXTRAS } = window;
  const SITE = window.SITE || {};
  const V = window.Vidriera;
  const FL = window.Flash && window.Flash.cfg && window.Flash.cfg.on && window.Flash.cfg.percent > 0 ? window.Flash : null;
  const p = EXTRAS.find(x => x.id === window.PRODUCTO_ID);
  if (!p || !V) return;

  const PAY = window.TB_MODE === 'pago';
  const MEDIOS = window.TB_PAGOS || {};
  const GO = MEDIOS.gocuotas !== false;
  const MP = Boolean(MEDIOS.mercadopago);
  const cu = V.cuotasDe(p);
  const N = cu.debito || Number(STORE.extras && STORE.extras.cuotas) || 6;
  const SIN = STORE.sinInteres ? ' sin interés' : '';
  const cuota = Math.ceil(p.price / N);
  const cat = (SITE.categories || []).find(c => c.id === p.cat) || null;
  const retiro = (STORE.branches || []).filter(b => b.retiro);
  const provRetiro = [...new Set(retiro.map(b => b.province).filter(Boolean))].join(' y ') || 'Tucumán';
  const garantia = (SITE.story && SITE.story.warrantyDays) || 0;
  const coordinar = SITE.shipping && SITE.shipping.modo === 'coordinar';
  const R = SITE.bienvenida || null;
  const regalo = R ? (R.tipo === 'porcentaje' ? `${R.valor}%` : money(R.valor)) : '';
  // La calle sin el código postal ("T4000 San Miguel de Tucumán" → "San Miguel de Tucumán")
  const calle = a => String(a || '').replace(/\b[A-Z]\d{4}[A-Z]{0,3}\s*/g, '');
  const mapa = a => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a)}`;

  const I = {
    pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
    store: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9l1.5-5h15L21 9M3 9h18v11H3zM9 20v-6h6v6"/></svg>',
    box: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7l-8 5-8-5M4 7h16v10H4z"/></svg>',
    shield: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/></svg>',
    truck: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>',
    lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
    mudo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4z"/><path d="M22 9l-6 6M16 9l6 6"/></svg>',
    sonido: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
    flecha: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
  };

  /* ---------- Precio: grande en cuotas o el total (/admin → Anuncio → Precios en cuotas) ---------- */
  function precioHTML() {
    const tachado = FL ? FL.tachado(p.price, 'pa-was') : '';
    if (V.enCuotas) {
      return `<div class="pa-precio">
        <p class="pa-grande"><b><span class="pa-cuenta" data-n="${cuota}" data-dinero>${money(cuota)}</span> x ${N}</b>${SIN ? '<span class="pa-chip">SIN INTERÉS</span>' : ''}</p>
        <p class="pa-chico">con tarjeta de débito, en GO cuotas · <b>${money(p.price)}</b> en 1 pago ${tachado}</p>
      </div>`;
    }
    return `<div class="pa-precio">
      <p class="pa-grande"><b><span class="pa-cuenta" data-n="${p.price}" data-dinero>${money(p.price)}</span></b>${tachado}</p>
      ${GO && cu.debito ? `<p class="pa-chico"><b>${money(cuota)} x ${N}</b>${SIN} con tarjeta de débito, en GO cuotas</p>` : ''}
      ${MP && cu.credito > 1 ? `<p class="pa-chico">o hasta ${cu.credito} cuotas con crédito en Mercado Pago</p>` : ''}
    </div>`;
  }

  // "Te lo podés sacar con tu tarjeta de débito", con los logos grandes de los dos medios
  function mediosHTML() {
    const logos = [
      GO && cu.debito ? '<img class="pa-go" src="/media/marcas/gocuotas-logo.svg" alt="GO cuotas" width="90" height="35">' : '',
      MP ? '<span class="pa-mp"><img src="/media/marcas/mercadopago-icono.svg" alt="" width="40" height="40">Mercado Pago</span>' : '',
    ].filter(Boolean);
    if (!logos.length) return '';
    return `<div class="pa-medios">
      <b>${GO && cu.debito ? 'Te lo podés sacar con tu tarjeta de débito' : 'Pagalo como quieras'}</b>
      <div class="pa-logos">${logos.join('')}</div>
    </div>`;
  }

  /* ---------- Arriba: el video primero, después las fotos ---------- */
  const fotos = (p.gallery || []).filter(Boolean);
  function mediaHTML() {
    const poster = fotos[0] || '';
    const principal = p.video
      ? `<video class="pa-video" src="${esc(p.video)}"${poster ? ` poster="${esc(poster)}"` : ''} autoplay muted loop playsinline preload="metadata"></video>
         <button class="pa-sonido" type="button" aria-pressed="false" aria-label="Activar el sonido del video">${I.mudo}</button>
         <span class="pa-tag-video"><i></i>VIDEO</span>`
      : `<img class="pa-foto" src="${esc(poster)}" alt="${esc(p.name)}">`;
    const miniaturas = [
      ...(p.video ? [`<button class="pa-mini on" type="button" data-video aria-label="Ver el video">${poster ? `<img src="${esc(poster)}" alt="">` : ''}<span>${I.sonido}</span></button>`] : []),
      ...fotos.slice(0, 5).map((f, i) => `<button class="pa-mini${!p.video && !i ? ' on' : ''}" type="button" data-foto="${esc(f)}" aria-label="Ver la foto ${i + 1}"><img src="${esc(f)}" alt=""></button>`),
    ];
    return `<div class="pa-media">${principal}${FL ? `<span class="pa-off">-${FL.cfg.percent}%</span>` : ''}</div>
      ${miniaturas.length > 1 ? `<div class="pa-minis">${miniaturas.join('')}</div>` : ''}`;
  }

  /* ---------- Confianza ---------- */
  function confianzaHTML() {
    const items = [
      retiro.length ? [I.store, `${retiro.length} locales en ${provRetiro}`, 'Vení a verlo antes de comprar.'] : null,
      retiro.length ? [I.box, 'Retiro gratis', `En cualquiera de los locales de ${provRetiro}.`] : null,
      garantia ? [I.shield, `${garantia} días de garantía`, 'En todos los productos.'] : null,
      [I.truck, 'Envíos a todo el país', coordinar ? 'Lo coordinamos después de la compra.' : 'Con Andreani o Correo Argentino.'],
    ].filter(Boolean);
    return `<section class="pa-confianza" aria-label="Por qué comprar en XOXO Tecno">
      ${items.map(([ico, t, x]) => `<div class="pa-card">${ico}<b>${esc(t)}</b><span>${esc(x)}</span></div>`).join('')}
    </section>`;
  }

  function regaloHTML() {
    if (!R || (window.TB_CLIENTE && !window.TB_CLIENTE.bienvenida)) return '';
    return `<section class="pa-regalo" id="regalo">
      <div><span class="pa-chip">PRIMERA COMPRA</span>
        <b>${esc(regalo)} DE REGALO</b>
        <span>Al pagar, creá tu cuenta en el mismo paso y te los descontamos en el momento.</span></div>
      <img src="/media/marca/mascota-regalo.webp" alt="" width="88" height="88">
    </section>`;
  }

  function porQueHTML() {
    const datos = (p.details || []).filter(Boolean);
    if (!p.pitch && !datos.length) return '';
    return `<section class="pa-sec">
      <h2>POR QUÉ ELEGIRLO</h2>
      ${p.pitch ? `<p class="pa-texto">${esc(p.pitch)}</p>` : ''}
      ${datos.length ? `<ul class="pa-datos">${datos.map(d => `<li><span>${I.check}</span>${esc(d)}</li>`).join('')}</ul>` : ''}
    </section>`;
  }

  function fotosHTML() {
    if (!fotos.length) return '';
    return `<section class="pa-sec"><h2>FOTOS</h2>
      <div class="pa-fotos">${fotos.slice(0, 6).map((f, i) => `<img src="${esc(f)}" alt="${esc(p.name)}, foto ${i + 1}" loading="lazy">`).join('')}</div>
    </section>`;
  }

  function pagoHTML() {
    const filas = [
      GO && cu.debito ? [`${money(cuota)} x ${N}`, SIN ? 'SIN INTERÉS' : '', 'Tarjeta de débito, en GO cuotas. La primera se paga hoy.'] : null,
      MP && cu.credito > 1 ? [`Hasta ${cu.credito} cuotas`, '', 'Tarjeta de crédito, en Mercado Pago.'] : null,
      MP ? [`${money(p.price)} en 1 pago`, '', 'Débito, dinero en cuenta o efectivo, en Mercado Pago.'] : null,
    ].filter(Boolean);
    if (!filas.length) return '';
    return `<section class="pa-sec"><h2>CÓMO LO PAGÁS</h2>
      ${filas.map(([t, chip, x]) => `<div class="pa-pago"><p><b>${esc(t)}</b>${chip ? `<span class="pa-chip">${chip}</span>` : ''}</p><span>${esc(x)}</span></div>`).join('')}
    </section>`;
  }

  function localesHTML() {
    if (!retiro.length) return '';
    const foto = (retiro.find(b => b.photo) || {}).photo;
    const conHorario = retiro.filter(b => b.hours);
    return `<section class="pa-sec"><h2>NUESTROS LOCALES</h2>
      ${foto ? `<img class="pa-local-foto" src="${esc(foto)}" alt="Uno de nuestros locales" loading="lazy">` : ''}
      <p class="pa-texto">Retirás tu compra sin cargo en cualquiera de ${retiro.length > 1 ? `los ${retiro.length}` : 'nuestros locales'}, o venís a verlo antes.</p>
      <ul class="pa-locales">${retiro.map(b => `<li>${I.pin}<span><b>${esc(b.name)}</b><small>${esc(calle(b.address))}</small></span>
        <a href="${esc(mapa(b.address))}" target="_blank" rel="noopener">Cómo llegar</a></li>`).join('')}</ul>
      ${conHorario.map(b => `<p class="pa-nota">${esc(b.name)}: ${esc(b.hours)}</p>`).join('')}
    </section>`;
  }

  // Las preguntas de la categoría del producto (/admin → Tienda y textos), las mismas que en los diseños
  function preguntasHTML() {
    const faq = (cat && cat.faq || []).map(s => { const [q, ...r] = String(s).split('|'); return { q: q.trim(), r: r.join('|').trim() }; }).filter(x => x.q && x.r);
    if (!faq.length) return '';
    return `<section class="pa-sec"><h2>PREGUNTAS FRECUENTES</h2>
      ${faq.slice(0, 5).map(x => `<details class="pa-faq"><summary>${esc(x.q)}</summary><p>${esc(x.r)}</p></details>`).join('')}
    </section>`;
  }

  // 3 recomendados: primero los de la misma categoría, después de las otras. Siguen en el anuncio (y su origen)
  function recomendadosHTML() {
    const otros = EXTRAS.filter(x => x.id !== p.id && x.price > 0 && !V.sinStock(x));
    const recs = [...otros.filter(x => x.cat === p.cat), ...otros.filter(x => x.cat !== p.cat)].slice(0, 3);
    if (!recs.length) return '';
    return `<section class="pa-recs"><h2>TAMBIÉN TE PUEDE INTERESAR</h2>
      ${recs.map(r => `<a class="pa-rec" href="/anuncio/producto/${esc(r.id)}/${esc(location.search)}">
        <img src="${esc((r.gallery || [])[0] || '')}" alt="" loading="lazy">
        <span><b>${esc(r.name)}</b><strong>${esc(V.precioCorto(r))}</strong>
          <small>${V.enCuotas ? `${money(r.price)} en 1 pago` : `${money(Math.ceil(r.price / N))} x ${N}${SIN} con débito`}</small></span>
        ${I.flecha}</a>`).join('')}
    </section>`;
  }

  /* ---------- Armado ---------- */
  const comprar = (texto, cls = '') => (PAY ? V.buyButton(p, texto) : V.waLink(p, 'Pedilo por WhatsApp', cls));
  function armar() {
    const kicker = [p.group, p.brand].filter(Boolean).join(' · ');
    $('#pa').innerHTML = `
      <section class="pa-top">
        <div class="pa-top-media">${mediaHTML()}</div>
        <div class="pa-top-info">
          ${retiro.length ? `<p class="pa-locales-chip">${I.pin}${retiro.length} locales en ${esc(provRetiro)}</p>` : ''}
          ${kicker ? `<p class="pa-kicker">${esc(kicker.toUpperCase())}</p>` : ''}
          <h1>${esc(p.name)}</h1>
          ${precioHTML()}
          ${mediosHTML()}
          ${V.stockNoteHTML ? V.stockNoteHTML(p) : ''}
          <div class="pa-cta" id="pa-cta">${comprar('Comprar')}
            ${PAY ? `<p class="pa-seguro">${I.lock}Pago seguro en ${[MP && 'Mercado Pago', GO && 'GO cuotas'].filter(Boolean).join(' o ')}</p>` : ''}</div>
        </div>
      </section>
      ${confianzaHTML()}
      ${regaloHTML()}
      ${porQueHTML()}
      ${fotosHTML()}
      ${pagoHTML()}
      ${localesHTML()}
      ${preguntasHTML()}
      ${recomendadosHTML()}`;
    const f = SITE.footer || {};
    $('#pa-pie').innerHTML = `
      <img src="/media/marca/xoxo-horizontal-azul.svg" alt="${esc(STORE.name)}" width="110" height="45">
      <b>TODO EN TECNOLOGÍA</b>
      ${retiro.length ? `<span>${retiro.length} locales en ${esc(provRetiro)}</span>` : ''}
      <nav><a href="/seguimiento">Seguí tu compra</a><a href="/cuenta">Mi cuenta</a><a href="/">Ver toda la tienda</a></nav>
      ${f.legal ? `<small>${esc(f.legal)}</small>` : ''}`;
    // Barra de abajo: aparece siempre que el botón de comprar de arriba no se ve (todavía o ya)
    document.body.insertAdjacentHTML('beforeend', `<div class="pa-bar hv-bar" hidden>
      <span><small>${esc(p.name)}</small><b>${esc(V.precioCorto(p))}</b></span>${comprar('Comprar')}</div>`);
  }

  function barra() {
    const bar = $('.pa-bar');
    const cta = $('#pa-cta');
    if (!bar || !cta || !('IntersectionObserver' in window)) return;
    new IntersectionObserver(([e]) => { bar.hidden = e.isIntersecting; }, { threshold: 0 }).observe(cta);
    // Mientras se ve el precio, el globito de la mascota no lo tapa (producto.css)
    const precio = $('.pa-precio');
    if (precio) new IntersectionObserver(([e]) => document.documentElement.classList.toggle('pa-precio-visible', e.isIntersecting), { threshold: 0 }).observe(precio);
  }

  function video() {
    const media = $('.pa-media');
    document.addEventListener('click', e => {
      const son = e.target.closest('.pa-sonido');
      if (son) {
        const v = $('.pa-video');
        if (!v) return;
        v.muted = !v.muted;
        if (!v.muted) { const r = v.play(); if (r && r.catch) r.catch(() => {}); }
        son.setAttribute('aria-pressed', String(!v.muted));
        son.setAttribute('aria-label', v.muted ? 'Activar el sonido del video' : 'Silenciar el video');
        son.innerHTML = v.muted ? I.mudo : I.sonido;
        return;
      }
      const mini = e.target.closest('.pa-mini');
      if (!mini || !media) return;
      $$('.pa-mini').forEach(b => b.classList.toggle('on', b === mini));
      const v = $('.pa-video');
      let img = $('.pa-foto', media);
      if (mini.hasAttribute('data-video')) {
        if (img && v) img.remove();
        if (v) { v.hidden = false; const r = v.play(); if (r && r.catch) r.catch(() => {}); }
        const s = $('.pa-sonido'); if (s) s.hidden = false;
        return;
      }
      if (v) { v.pause(); v.hidden = true; }
      const s = $('.pa-sonido'); if (s) s.hidden = true;
      if (!img) { img = document.createElement('img'); img.className = 'pa-foto'; img.alt = p.name; media.prepend(img); }
      img.src = mini.dataset.foto;
    });
  }

  /* ---------- Historia: la versión animada (07/12/2026) ----------
     El mismo contenido con el lenguaje de Historia (producto-historia.css): títulos grandes, una cinta que se mueve
     con lo que da confianza, números que cuentan solos, todo aparece al bajar y una barra de progreso arriba.
     El botón de comprar sigue siempre a mano: el de arriba o, cuando no se ve, la barra de abajo. */
  const HISTORIA = document.documentElement.dataset.diseno === 'historia';
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function contar(el) {
    const n = Number(el.dataset.n) || 0;
    const ver = x => (el.hasAttribute('data-dinero') ? money(x) : fmt.format(Math.round(x)));
    if (quieto || !n) { el.textContent = ver(n); return; }
    const t0 = performance.now();
    const paso = t => {
      const k = Math.min(1, (t - t0) / 1100);
      el.textContent = ver(n * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  }
  function historia() {
    if (!HISTORIA) return;
    const tarjeta = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/></svg>';
    const items = [
      retiro.length ? [I.store, `Retiro gratis en ${provRetiro}`] : null,
      garantia ? [I.shield, `${garantia} días de garantía`] : null,
      [I.truck, 'Envíos a todo el país'],
      GO && cu.debito ? [tarjeta, `${N} cuotas${SIN} con débito`] : null,
      MP ? [I.lock, 'Pago seguro con Mercado Pago'] : null,
    ].filter(Boolean);
    const fila = items.map(([i, t]) => `<span>${i}${esc(t)}</span>`).join('');
    const cuentas = [[retiro.length, `locales en ${provRetiro}`], [garantia, 'días de garantía'], [GO && cu.debito ? N : 0, `cuotas${SIN} con débito`]].filter(([n]) => n);
    $('.pa-top').insertAdjacentHTML('afterend', `
      <div class="pa-cinta" aria-hidden="true"><div class="pa-cinta-track">${fila}${fila}</div></div>
      ${cuentas.length ? `<section class="pa-cuentas" aria-label="XOXO Tecno en números">${cuentas.map(([n, t], i) => `
        <div data-reveal style="--i:${i}"><b class="pa-cuenta" data-n="${n}">${n}</b><span>${esc(t)}</span></div>`).join('')}</section>` : ''}`);
    // Número de capítulo arriba de cada título
    $$('.pa-sec > h2, .pa-recs > h2').forEach((h, i) => h.insertAdjacentHTML('beforebegin', `<p class="pa-num">${String(i + 1).padStart(2, '0')}</p>`));
    // Todo aparece al bajar, de a uno
    $$('.pa-sec > *, .pa-recs > *, .pa-regalo, .pa-datos li, .pa-fotos img').forEach(el => {
      el.setAttribute('data-reveal', '');
      el.style.setProperty('--i', [...el.parentNode.children].indexOf(el) % 6);
    });
    document.body.insertAdjacentHTML('afterbegin', '<div class="pa-progreso" aria-hidden="true"><span></span></div>');
    const prog = $('.pa-progreso span');
    let pend = false;
    const avanzar = () => {
      pend = false;
      const max = document.documentElement.scrollHeight - innerHeight;
      prog.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
    };
    addEventListener('scroll', () => { if (!pend) { pend = true; requestAnimationFrame(avanzar); } }, { passive: true });
    avanzar();
    const todos = $$('[data-reveal]');
    if (quieto || !('IntersectionObserver' in window)) { todos.forEach(el => el.classList.add('in')); $$('.pa-cuentas .pa-cuenta').forEach(contar); }
    else {
      const io = new IntersectionObserver(es => {
        for (const e of es) {
          if (!e.isIntersecting) continue;
          e.target.classList.add('in');
          const c = $('.pa-cuenta', e.target);
          if (c) contar(c);
          io.unobserve(e.target);
        }
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
      todos.forEach(el => io.observe(el));
    }
    // El precio de arriba cuenta solo al entrar
    const precio = $('.pa-precio .pa-cuenta');
    if (precio) setTimeout(() => contar(precio), 450);
  }

  armar();
  historia();
  barra();
  video();
  // Las barras de arriba: las cuotas con débito y, si está prendido, el descuento flash
  if (window.Flash) window.Flash.montar();
  if (window.TB_TRACK) window.TB_TRACK('vista', p.id);
  // El regalo depende de la cuenta (shared/carrito.js la carga un ratito después)
  setTimeout(() => {
    const r = $('#regalo');
    if (r && window.TB_CLIENTE && !window.TB_CLIENTE.bienvenida) r.remove();
  }, 2500);
})();
