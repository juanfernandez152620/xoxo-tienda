/* Feed de videos + WhatsApp. Los datos vienen de data/sitio.json (se editan en /admin). Sin dependencias. */
(() => {
  'use strict';

  const { STORE, PRODUCTS, Vidriera } = window;
  const TEXT = (window.SITE && window.SITE.texts) || {};
  // Las 3 categorías (ventilación, contenido, audio) y la de esta página (/red-social/audio/)
  const CATS = (window.SITE && window.SITE.categories) || [];
  const CAT = CATS.find(c => c.id === window.CATEGORIA) || null;
  const CAT_ICON = { ventilacion: 'ventilador-pie', contenido: 'mic', audio: 'auricular' };
  // Descuento flash: precio de lista tachado arriba de cada cuota (shared/flash.js)
  const FL = window.Flash && window.Flash.cfg && window.Flash.cfg.on ? window.Flash : null;
  // Estadísticas para comparar los dos diseños (/shared/seguimiento.js)
  const stat = (type, id, data) => { if (window.TB_TRACK) window.TB_TRACK(type, id, data); };
  const byId = Object.fromEntries(PRODUCTS.map(p => [p.id, p]));
  const EXTRAS_KEY = 'contenido';  // filtro del feed que muestra la vidriera (productos que no son celulares)
  const PLANS = [12, 9];
  const CAPTION_MS = 2300;     // duración de cada frase en el video de muestra
  const END_WEIGHT = 1.7;      // la imagen final de financiación dura 1,7 veces más
  const STORY_MS = 4500;       // duración de cada paso de "Cómo comprar"
  const canHover = matchMedia('(hover: hover) and (pointer: fine)').matches;
  // Pago online: el botón principal abre el checkout (shared/checkout.js) en vez de WhatsApp
  const PAY = window.TB_MODE === 'pago' && Boolean(window.Checkout);
  const HOWTO = PAY && (STORE.howtoPay || []).length ? STORE.howtoPay : STORE.howto || [];
  const saveData = !!(navigator.connection && navigator.connection.saveData);
  const isWeb = /^https?:$/.test(location.protocol);

  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const fmt = new Intl.NumberFormat('es-AR');
  const money = n => '$' + fmt.format(n);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sinInteres = STORE.sinInteres ? ' sin interés' : '';
  const medio = n => STORE.plans[n];  // con qué se paga cada cantidad de cuotas
  const fullName = p => `${/^(moto|nubia)/i.test(p.name) ? '' : p.brand + ' '}${p.name} ${p.storage} GB`;
  const sameTotal = p => Math.abs(p.cuotas[9] * 9 - p.cuotas[12] * 12) / (p.cuotas[12] * 12) < 0.001;
  const baseUrl = () => location.href.split('#')[0];
  const productUrl = p => `${baseUrl()}#p=${p.id}`;
  const tint = (el, p) => { el.style.setProperty('--c1', p.color[0]); el.style.setProperty('--c2', p.color[1]); };

  const ICON = {
    wa: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5.5v13l11-6.5z"/></svg>',
    expand: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>',
    share: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 13v6a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-6M12 15V3M7 8l5-5 5 5"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    up: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
    grid: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/></svg>',
    cart: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4h2.2l2.3 11h10.3l2.1-8H6.3"/><circle cx="9.5" cy="19.5" r="1.5"/><circle cx="16.5" cy="19.5" r="1.5"/></svg>',
    heart: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 20.3s-7.6-4.7-9.4-9.4C1.3 7.6 3.5 4.2 7 4.2c2 0 3.7 1.1 5 2.9 1.3-1.8 3-2.9 5-2.9 3.5 0 5.7 3.4 4.4 6.7-1.8 4.7-9.4 9.4-9.4 9.4z"/></svg>',
  };

  // Íconos de la ficha técnica (mismo estilo de línea que los posts de la marca)
  const specIcon = d => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const SPEC_ICON = {
    pantalla: specIcon('<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M6 6h12M6 18h12"/>'),
    camara: specIcon('<path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z"/><circle cx="12" cy="13.5" r="3.5"/>'),
    bateria: specIcon('<rect x="2.5" y="7.5" width="17" height="9" rx="2"/><path d="M22 11v2M6 10.5v3M9.5 10.5v3M13 10.5v3"/>'),
    memoria: specIcon('<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2.5v3M15 2.5v3M9 18.5v3M15 18.5v3M2.5 9h3M2.5 15h3M18.5 9h3M18.5 15h3"/>'),
    ram: specIcon('<rect x="2.5" y="7" width="19" height="10" rx="1.5"/><path d="M6 10.5v3M10 10.5v3M14 10.5v3M18 10.5v3M6 17v2.5M18 17v2.5"/>'),
    parlante: specIcon('<path d="M4 9.5h4l5-4v13l-5-4H4z"/><path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11"/>'),
    update: specIcon('<path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v4.5h-4.5"/>'),
    carga: specIcon('<path d="M13 2.5 5 13.5h6l-1 8 8-11h-6z"/>'),
  };

  /* ---------- Memoria del visitante (qué miró), para recomendar ---------- */
  const mem = {
    get(key, fallback) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} },
  };
  const interest = mem.get('cc:interest', {});
  let saveT = 0;
  function bump(id, amount) {
    if (!byId[id] || !(amount > 0)) return;
    interest[id] = (interest[id] || 0) + amount;
    clearTimeout(saveT);
    saveT = setTimeout(() => mem.set('cc:interest', interest), 500);
  }

  /* ---------- Me gusta: se guardan en el teléfono del visitante (los comparte con el diseño Minimalista) ---------- */
  const likes = new Set(mem.get('cc:likes', []).filter(id => byId[id]));
  function toggleLike(id, on = !likes.has(id)) {
    if (on === likes.has(id)) return;
    if (on) likes.add(id); else likes.delete(id);
    mem.set('cc:likes', [...likes]);
    if (on) bump(id, 25);
    stat('like', id, { on });
    $$(`[data-id="${id}"] .js-like`).forEach(b => {
      b.setAttribute('aria-pressed', String(on));
      b.classList.remove('pop');
      void b.offsetWidth; // reinicia la animación
      b.classList.add('pop');
    });
    paintLikeCount();
  }
  function paintLikeCount() {
    $$('.js-like-count').forEach(el => { el.textContent = likes.size; el.hidden = !likes.size; });
  }

  // Doble toque en la foto = me gusta (como Instagram); un toque solo hace lo de siempre.
  let tapT = 0, tapEl = null;
  function tap(media, e, single) {
    clearTimeout(tapT);
    if (tapEl === media) {
      tapEl = null;
      toggleLike(media.closest('[data-id]').dataset.id, true);
      burst(media, e);
      return;
    }
    tapEl = media;
    tapT = setTimeout(() => { tapEl = null; single(); }, 260);
  }
  function burst(media, e) {
    const r = media.getBoundingClientRect();
    const el = document.createElement('span');
    el.className = 'burst';
    el.innerHTML = ICON.heart;
    el.style.left = `${(e.detail ? e.clientX : r.left + r.width / 2) - r.left}px`;
    el.style.top = `${(e.detail ? e.clientY : r.top + r.height / 2) - r.top}px`;
    media.append(el);
    setTimeout(() => el.remove(), 900);
  }

  // Gustos acumulados: marcas que más miró, cuota promedio de lo que miró y su favorito.
  function affinity() {
    const brand = {};
    let total = 0, price = 0, top = null;
    for (const p of PRODUCTS) {
      const s = interest[p.id] || 0;
      if (!s) continue;
      brand[p.brand] = (brand[p.brand] || 0) + s;
      total += s;
      price += s * p.cuotas[12];
      if (s >= 3 && (!top || s > interest[top.id])) top = p;
    }
    return { brand, total, price: total ? price / total : 0, top };
  }

  function rank(list, { exclude = [], jitter = 0 } = {}) {
    const a = affinity();
    return list
      .filter(p => !exclude.includes(p.id))
      .map(p => {
        let s = Math.random() * jitter;
        if (a.total) {
          s += 3 * (a.brand[p.brand] || 0) / a.total;
          s += 2 * Math.max(0, 1 - Math.abs(p.cuotas[12] - a.price) / a.price);
          s += Math.min(1.5, (interest[p.id] || 0) / 20);
        }
        return { p, s };
      })
      .sort((x, y) => y.s - x.s)
      .map(x => x.p);
  }

  /* ---------- WhatsApp ---------- */
  // Los botones de WhatsApp pasan por api/whatsapp.php, que reparte los mensajes entre las sucursales
  const waHref = text => window.TB_WA(text);
  // 27/11/2026: Mercado Pago apagado en /admin (lo dice el servidor): sin las cuotas con crédito
  const MP_ON = !(window.TB_PAGOS && window.TB_PAGOS.mercadopago === false);
  // Sin la calculadora (el envío se coordina por WhatsApp después de la compra)
  const SIN_CALC = Boolean(window.SITE && window.SITE.shipping && window.SITE.shipping.modo === 'coordinar');
  function buyMessage(p, n) {
    const lines = [
      '¡Hola! Vi este celular en la web y me interesa:',
      `📱 ${fullName(p)}`,
      `💳 ${n} cuotas${sinInteres} de ${money(p.cuotas[n])} con ${medio(n)}`,
      '¿Sigue disponible?',
    ];
    if (isWeb) lines.push(productUrl(p));
    return lines.join('\n');
  }

  /* ---------- Celular dibujado (se usa mientras no haya foto/video real) ---------- */
  let uid = 0;
  const lens = (x, y, r) =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="#0b0c0f" stroke="rgba(255,255,255,.35)" stroke-width="2"/>` +
    `<circle cx="${x}" cy="${y}" r="${r * .55}" fill="#1a2233"/>` +
    `<circle cx="${x - r * .3}" cy="${y - r * .3}" r="${r * .18}" fill="rgba(255,255,255,.75)"/>`;
  const flash = (x, y) => `<circle cx="${x}" cy="${y}" r="4.5" fill="#fff6d6" opacity=".9"/>`;
  const CAMERAS = {
    Motorola: () =>
      `<rect x="40" y="30" width="62" height="98" rx="22" fill="rgba(0,0,0,.22)" stroke="rgba(255,255,255,.25)" stroke-width="1.5"/>` +
      `${lens(71, 59, 18)}${lens(71, 102, 13)}${flash(93, 102)}` +
      `<circle cx="100" cy="236" r="15" fill="none" stroke="rgba(255,255,255,.3)" stroke-width="2"/>`,
    Samsung: () => `${lens(54, 48, 13)}${lens(54, 84, 13)}${lens(54, 120, 13)}${flash(80, 48)}`,
    Xiaomi: () =>
      `<rect x="36" y="28" width="96" height="96" rx="24" fill="rgba(0,0,0,.28)" stroke="rgba(255,255,255,.25)" stroke-width="1.5"/>` +
      `${lens(68, 60, 21)}${lens(108, 52, 10)}${lens(108, 86, 10)}${flash(68, 106)}`,
    // Nubia Music 2: dorso blanco, parlante naranja redondo y barras de ecualizador de colores
    Nubia: id => {
      const hues = ['#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#00c7be', '#32ade6', '#007aff', '#5856d6', '#af52de', '#ff2d55', '#ff9500'];
      const bars = hues.map((c, i) => {
        const h = 26 + Math.round(34 * Math.abs(Math.sin(i * 1.3 + .6)));
        return `<rect x="${44 + i * 10.6}" y="${352 - h}" width="6" height="${h}" rx="3" fill="${c}"/>`;
      }).join('');
      return `<defs><pattern id="${id}d" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="3.5" cy="3.5" r="1.5" fill="rgba(0,0,0,.35)"/></pattern></defs>` +
        `<rect x="36" y="28" width="44" height="92" rx="22" fill="#18181b"/>${lens(58, 52, 15)}${lens(58, 96, 15)}` +
        `<circle cx="130" cy="70" r="31" fill="#ff7a1a"/><circle cx="130" cy="70" r="25" fill="url(#${id}d)"/>${bars}`;
    },
  };

  function phoneSVG(p) {
    const id = 'ph' + (++uid);
    const [c1, c2] = p.color;
    const camera = (CAMERAS[p.brand] || CAMERAS.Motorola)(id);
    return `<svg viewBox="0 0 200 400" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="${id}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c2}"/><stop offset="1" stop-color="${c1}"/></linearGradient>
        <linearGradient id="${id}s" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".5"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
        <clipPath id="${id}c"><rect x="24" y="12" width="152" height="376" rx="30"/></clipPath>
      </defs>
      <rect x="175" y="104" width="4" height="46" rx="2" fill="${c1}"/>
      <rect x="175" y="160" width="4" height="26" rx="2" fill="${c1}"/>
      <rect x="24" y="12" width="152" height="376" rx="30" fill="url(#${id}b)"/>
      <g clip-path="url(#${id}c)">
        <ellipse cx="40" cy="40" rx="120" ry="160" fill="#fff" opacity=".07"/>
        <g transform="skewX(-14)"><rect class="shine" x="-90" y="0" width="70" height="400" fill="url(#${id}s)"/></g>
      </g>
      <rect x="24.75" y="12.75" width="150.5" height="374.5" rx="29.5" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1.5"/>
      ${camera}
    </svg>`;
  }

  const photoOf = p => (p.gallery && p.gallery[0]) || '';
  // Logo de la financiera (GO cuotas); si no hay logo, el nombre en texto.
  const finLogo = () => STORE.financingLogo && STORE.financingLogo.color
    ? `<img class="go-logo" src="${esc(STORE.financingLogo.color)}" alt="${esc(STORE.financing)}">`
    : esc(STORE.financing);
  const medioHTML = n => esc(medio(n)).replace(STORE.financing, finLogo());  // el medio de pago, con el logo de la financiera
  // Textos de /admin: {financiera}, {ciudad} y {tienda} se reemplazan solos. Lo que va entre *asteriscos* se resalta.
  const richText = s => esc(s).replace(/\{(financiera|ciudad|tienda)\}/g, (_, k) =>
    k === 'financiera' ? finLogo() : esc(k === 'ciudad' ? STORE.city : STORE.name));
  const boldText = s => richText(s).replace(/\*([^*]+)\*/g, '<strong>$1</strong>');
  // Cada palabra del título va en su propio span para animarlas de a una.
  const words = text => text.split(' ').map((w, i) => `<span class="w" style="--i:${i}"><span>${esc(w)}</span></span>`).join(' ');

  // bars: la barra de progreso de las frases (solo en el banner grande de portada)
  function mediaHTML(p, bars = false) {
    const closing = STORE.closing;
    const caps = p.highlights.map(h => `<span class="cap">${words(h)}</span>`).join('');
    // Última imagen: la promo de financiación, un poco más larga para que se llegue a leer.
    const endcard = closing ? `
      <div class="cap endcard" data-w="${END_WEIGHT}">
        ${STORE.financing ? `<span class="end-label">${finLogo()}</span>` : ''}
        <span class="end-title">${words(closing.title)}</span>
        <span class="end-text">${esc(closing.text)}</span>
      </div>` : '';
    const steps = [...p.highlights.map(() => 1), ...(closing ? [END_WEIGHT] : [])];
    const segs = steps.map(w => `<span style="flex:${w}"><i></i></span>`).join('');
    const art = photoOf(p)
      ? `<div class="shot"><img class="photo" src="${esc(photoOf(p))}" alt="${esc(fullName(p))}" loading="lazy" decoding="async"></div>`
      : `<div class="phone">${phoneSVG(p)}</div>`;
    const poster = p.poster ? `<img class="poster" src="${esc(p.poster)}" alt="" loading="lazy" decoding="async">` : '';
    const video = p.video
      ? `<video muted playsinline loop preload="none" data-src="${esc(p.video)}"${p.poster ? ` poster="${esc(p.poster)}"` : ''}></video>`
      : '';
    return `<div class="scene"><div class="rays"></div>${art}</div>${poster}${video}` +
      `${bars ? `<div class="segs">${segs}</div>` : ''}<div class="caps">${caps}</div>${endcard}`;
  }

  /* ---------- Reproductor: video real o short animado, con frases y barra de progreso ---------- */
  function playerFor(media) {
    if (media._player) return media._player;
    const video = $('video', media);
    const caps = $$('.cap', media);
    const bars = $$('.segs i', media);
    // Cada paso dura CAPTION_MS por su peso (la imagen final dura un poco más).
    const weights = caps.map(c => +c.dataset.w || 1);
    const starts = weights.map((_, i) => weights.slice(0, i).reduce((a, b) => a + b, 0));
    const total = weights.reduce((a, b) => a + b, 0);
    const loop = CAPTION_MS * total;
    let raf = 0, t0 = 0, elapsed = 0, lastF = 0, playing = false, usingVideo = false;

    function render(f) {
      const t = f * total;
      const k = f < 0 ? -1 : starts.filter(s => t >= s).length - 1;
      caps.forEach((c, i) => c.classList.toggle('on', i === k));
      bars.forEach((b, i) => { b.style.transform = `scaleX(${f < 0 ? 0 : Math.max(0, Math.min(1, (t - starts[i]) / weights[i]))})`; });
    }
    function tick(now) {
      if (!playing) return;
      const f = usingVideo ? (video.duration ? video.currentTime / video.duration : -1) : ((now - t0) % loop) / loop;
      if (f >= 0) {
        // Terminó la vuelta completa (los 3 títulos): el banner de portada pasa al siguiente celular.
        if (f < lastF && media.onloop) { lastF = 0; media.onloop(); if (!playing) return; }
        lastF = f;
        render(f);
      }
      raf = requestAnimationFrame(tick);
    }

    const player = {
      id: media.closest('[data-id]').dataset.id,
      media,
      card: media.closest('.card'),
      get playing() { return playing; },
      play({ withVideo = true } = {}) {
        if (playing) return;
        playing = true;
        media.classList.remove('paused');
        media.classList.add('playing');
        usingVideo = !!video && withVideo;
        if (usingVideo) {
          if (!video.src) video.src = video.dataset.src;
          video.play().catch(() => { usingVideo = false; });
        }
        t0 = performance.now() - elapsed;
        raf = requestAnimationFrame(tick);
      },
      pause({ keep = false } = {}) {
        playing = false;
        lastF = 0;
        cancelAnimationFrame(raf);
        if (video) video.pause();
        media.classList.remove('playing');
        if (keep) {
          elapsed = (performance.now() - t0) % loop;
          media.classList.add('paused');
        } else {
          elapsed = 0;
          media.classList.remove('paused');
          render(-1);
          if (video && video.readyState) video.currentTime = 0;
        }
      },
    };
    media._player = player;
    return player;
  }

  // Un solo video a la vez, en toda la página.
  let active = null, activeAt = 0;
  function activate(player, opts) {
    if (active === player) return;
    if (active) {
      active.pause();
      if (active.card) active.card.classList.remove('is-active');
      // El banner se reproduce solo: no cuenta como interés del visitante
      const secs = (performance.now() - activeAt) / 1000;
      if (!active.media.classList.contains('reel')) {
        bump(active.id, Math.min(15, secs - 1));
        if (secs >= 2) stat('vista', active.id, { s: Math.round(secs) });
      }
    }
    active = player;
    if (player) {
      player.play(opts);
      if (player.card) player.card.classList.add('is-active');
      activeAt = performance.now();
    }
  }

  /* ---------- Precio y cuotas ---------- */
  const plan = {};
  const planOf = p => plan[p.id] || 12;

  const memory = p => `${p.ram ? p.ram + ' GB RAM · ' : ''}${p.storage} GB`;

  function titleHTML(p, tag) {
    return `
      <div>
        <p class="kicker">${esc(p.brand)}</p>
        <${tag} class="title">${esc(p.name)}</${tag}>
        <p class="sub">${memory(p)}</p>
      </div>`;
  }

  function specsHTML(p) {
    return `<ul class="specs" aria-label="Características">${p.specs.map(s => `
      <li>${SPEC_ICON[s.icon] || ''}<b>${esc(s.v)}${s.u ? `<i>${esc(s.u)}</i>` : ''}</b><small>${esc(s.l)}</small></li>`).join('')}
    </ul>`;
  }

  function buyHTML(p) {
    return `
      <div class="price-pill">
        <span class="pp-n js-n"></span>
        <span class="pp-l">${STORE.sinInteres ? 'Cuotas<br>sin interés' : 'Cuotas<br>de'}</span>
        <span class="pp-amt"><span class="js-was"></span><strong class="js-amount"></strong><small>c/u</small></span>
      </div>
      <div class="plans" role="group" aria-label="Elegí la cantidad de cuotas">
        ${PLANS.map(n => `<button type="button" data-n="${n}">${n} cuotas<small>${esc(medio(n))}</small></button>`).join('')}
      </div>
      <p class="meta">
        ${sameTotal(p) ? '<span class="deal">Mismo precio en 9 o 12</span>' : ''}
        <span class="js-total"></span>
        <span class="fin js-medio"></span>
      </p>
      ${PAY ? `
      <button class="wa-btn buy-btn js-buy" type="button">${ICON.cart}<span>Comprar ahora</span></button>
      <a class="ask-wa js-wa" target="_blank" rel="noopener">${ICON.wa}Consultar por WhatsApp</a>` : `
      <a class="wa-btn js-wa" target="_blank" rel="noopener">${ICON.wa}<span>Pedilo por WhatsApp</span></a>`}`;
  }

  // Descripción tipo post: nombre de la tienda + texto, cortada a 2 renglones con "más".
  const hashtag = s => '#' + s.split(/\s+/).map(w => w[0].toUpperCase() + w.slice(1)).join('');
  function captionHTML(p, withName = true) {
    const lines = [
      p.pitch,
      '',
      ...p.details,
      ...PLANS.map(n => `💳 ${n} cuotas${sinInteres} de ${money(p.cuotas[n])} con ${medio(n)}`),
      `📍 ${STORE.city} · ${PAY ? 'Comprá online' : 'Pedilo por WhatsApp'}`,
    ].filter((l, i) => l || i === 1);
    const tags = [p.brand, p.name, ...STORE.hashtags].map(hashtag);
    return `
      <div class="caption js-cap" role="button" tabindex="0" aria-expanded="false" aria-label="Ver descripción completa">
        <p class="cap-text">${withName ? `<b>${esc(STORE.name)}</b> ` : ''}${esc(lines.join('\n'))}
<span class="tags">${esc([...new Set(tags)].join(' '))}</span></p>
        <span class="cap-more">más</span>
      </div>`;
  }

  function toggleCaption(cap) {
    const open = cap.classList.toggle('open');
    cap.setAttribute('aria-expanded', String(open));
    $('.cap-more', cap).textContent = open ? 'menos' : 'más';
    const host = cap.closest('[data-id]');
    if (open && host) {
      bump(host.dataset.id, 4);
      stat('abrir', host.dataset.id, { como: 'descripcion' });
    }
  }

  function paint(root, p) {
    const n = planOf(p);
    $('.js-n', root).textContent = n;
    $('.js-amount', root).textContent = money(p.cuotas[n]);
    const was = $('.js-was', root);
    if (was) was.innerHTML = FL ? FL.tachado(p.cuotas[n]) : '';
    $('.js-total', root).textContent = `Total ${money(p.cuotas[n] * n)}`;
    $('.js-medio', root).innerHTML = `Con ${medioHTML(n)}`;
    $$('.plans button', root).forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.n === n)));
    $('.js-wa', root).href = waHref(buyMessage(p, n));
  }

  function setPlan(id, n) {
    plan[id] = n;
    // El banner de arriba también lleva data-id, pero no muestra las cuotas
    $$(`[data-id="${id}"]`).filter(el => $('.plans', el)).forEach(el => paint(el, byId[id]));
  }

  const likeHTML = (p, inRail) => `
    <button class="${inRail ? 'rail-btn' : 'icon-btn'} js-like" type="button" aria-pressed="${likes.has(p.id)}" aria-label="Me gusta">
      ${inRail ? `<span class="circle">${ICON.heart}</span>Me gusta` : ICON.heart}
    </button>`;

  /* ---------- Tarjeta del feed ---------- */
  let hoverT = 0, hovered = null;
  function cardEl(p) {
    const el = document.createElement('article');
    el.className = 'card';
    el.dataset.id = p.id;
    tint(el, p);
    el.innerHTML = `
      <header class="card-head">
        <span class="avatar" aria-hidden="true"><img src="../media/marca/xoxo-isotipo-blanco.svg" alt=""></span>
        <span class="who"><b>${esc(STORE.name)}</b><small>${esc(STORE.city)}</small></span>
        <span class="head-actions">
          ${likeHTML(p)}
          <button class="icon-btn js-share" type="button" aria-label="Compartir ${esc(fullName(p))}">${ICON.share}</button>
          <button class="icon-btn js-open" type="button" aria-label="Ver ${esc(fullName(p))} en pantalla completa">${ICON.expand}</button>
        </span>
      </header>
      <div class="card-text">${captionHTML(p, false)}</div>
      <div class="media js-open" role="button" tabindex="0" aria-label="Ver el video del ${esc(fullName(p))}">
        ${mediaHTML(p)}
        <span class="hint">${ICON.play}Video</span>
      </div>
      <div class="card-body">
        ${titleHTML(p, 'h3')}
        ${specsHTML(p)}
        ${buyHTML(p)}
      </div>`;
    paint(el, p);

    const media = $('.media', el);
    if (canHover) {
      // Escritorio: como YouTube, el video arranca al dejar el mouse encima.
      el.addEventListener('mouseenter', () => {
        clearTimeout(hoverT);
        hoverT = setTimeout(() => { hovered = media; activate(playerFor(media)); }, 160);
      });
      el.addEventListener('mouseleave', () => {
        clearTimeout(hoverT);
        if (hovered === media) { hovered = null; schedulePick(); }
      });
      el.addEventListener('focusin', () => { hovered = media; activate(playerFor(media)); });
    } else {
      seen.observe(media);
    }
    return el;
  }

  // Qué se reproduce solo: en celular, lo que quedó en el centro de la pantalla;
  // en computadora, el banner de portada (las tarjetas, al pasar el mouse).
  const visible = new Set();
  const seen = new IntersectionObserver(entries => {
    entries.forEach(en => (en.isIntersecting ? visible.add(en.target) : visible.delete(en.target)));
    schedulePick();
  }, { threshold: [0, .6, 1] });
  let pickRaf = 0;
  function schedulePick() {
    if (!pickRaf) pickRaf = requestAnimationFrame(pick);
  }
  function pick() {
    pickRaf = 0;
    if (shortsOpen || storyOpen || (canHover && hovered)) return;
    const mid = innerHeight / 2;
    let best = null, bestD = Infinity;
    for (const m of visible) {
      if (!m.isConnected) { visible.delete(m); continue; }
      if (canHover && !m.classList.contains('ambient')) continue;
      const r = m.getBoundingClientRect();
      const shown = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
      if (shown < Math.min(r.height, innerHeight) * .6) continue;
      const d = Math.abs(r.top + r.height / 2 - mid);
      if (d < bestD) { bestD = d; best = m; }
    }
    activate(best ? playerFor(best) : null, { withVideo: canHover || !saveData });
  }

  /* ---------- Banner de portada: pasa por todos los celulares (cambia al terminar sus 3 títulos) ---------- */
  const reelFirst = byId[STORE.featured] || PRODUCTS[0];
  const reelOrder = [reelFirst, ...PRODUCTS.filter(p => p !== reelFirst)];
  let reelAt = 0;

  function showReel(p) {
    const box = $('#hero-reel');
    const old = $('.media:not(.leaving)', box);
    box.dataset.id = p.id;
    tint(box, p);
    box.insertAdjacentHTML('beforeend', `
      <div class="media ambient reel js-open" role="button" tabindex="0" aria-label="Ver el video del ${esc(fullName(p))}">
        ${mediaHTML(p, true)}
        <span class="reel-tag"><b>${esc(p.name)} ${p.storage} GB</b><span>12 x ${money(p.cuotas[12])}</span></span>
      </div>`);
    const media = box.lastElementChild;
    media.onloop = () => showReel(reelOrder[reelAt = (reelAt + 1) % reelOrder.length]);
    seen.observe(media);
    if (!old) return;
    seen.unobserve(old);
    visible.delete(old);
    if (active && active.media === old) activate(playerFor(media), { withVideo: canHover || !saveData });
    old.classList.add('leaving');
    setTimeout(() => old.remove(), 700);
  }

  /* ---------- Feed infinito con recomendaciones ---------- */
  const feed = $('#feed');
  const sentinel = $('#sentinel');
  const filters = { brand: '', max: 0, group: '', cat: '' };
  // Entre los celulares aparecen la calculadora de envíos y la garantía como posts (shared/secciones.js)
  // 27/11/2026: sin la calculadora (el envío se coordina por WhatsApp) no va el post de envíos
  const SEQUENCE = ['howto', 'envios', 'sucursales', 'foryou', 'garantia', 'cheap', 'share', 'memory', 'brands', 'ask'].filter(k => !(SIN_CALC && k === 'envios'));
  const PROMOS = ['sucursales', 'share', 'ask', 'howto', 'envios', 'garantia'];
  const MORE_TITLES = ['Seguí mirando', 'Más para vos', 'No te los pierdas', 'Mirá otra vez'];
  let step = 0, recent = [];

  const matches = p =>
    (filters.brand === 'likes' ? likes.has(p.id) : !filters.brand || p.brand === filters.brand) &&
    (!filters.max || p.cuotas[12] <= filters.max);
  const columns = () => getComputedStyle(feed).gridTemplateColumns.split(' ').length;
  const shelfSize = () => {
    const cols = columns();
    return cols >= 3 ? cols : 4;
  };

  function headEl(eyebrow, title, note) {
    const el = document.createElement('div');
    el.className = 'shelf-head';
    el.innerHTML = `<div><p class="eyebrow">${esc(eyebrow)}</p><h2>${esc(title)}</h2></div>` +
      (note ? `<span class="shelf-note">${esc(note)}</span>` : '');
    return el;
  }

  function addProducts(list) {
    list.forEach(p => feed.append(cardEl(p)));
    recent = [...recent, ...list.map(p => p.id)].slice(-4);
  }

  function promoEl(key) {
    const el = document.createElement('aside');
    el.className = `promo promo-${key}`;
    if (key === 'envios' || key === 'garantia') {
      el.className = `promo-sx sx-page promo-${key}`;
      el.innerHTML = key === 'envios' ? window.Secciones.calculadora() : window.Secciones.garantia() + window.Secciones.pasos();
    } else if (key === 'howto') {
      el.innerHTML = `
        <div class="p-icon" aria-hidden="true">🛍️</div>
        <div><h3>Comprar es así de fácil</h3>
          <ol class="steps">${HOWTO.map((s, i) => `<li><b>${i + 1}</b>${esc(s.title)}</li>`).join('')}</ol></div>
        <button class="p-btn js-story" type="button">${ICON.play}Ver cómo</button>`;
    } else if (key === 'sucursales') {
      el.innerHTML = `
        <div class="p-icon" aria-hidden="true">📍</div>
        <div><h3>Vení a conocernos</h3>${STORE.branches.map(b => `<p>${esc(b.name)}: ${esc(b.address || STORE.city)}</p>`).join('')}</div>
        <a class="p-btn" href="#sucursales">Ver sucursales</a>`;
    } else if (key === 'share') {
      el.innerHTML = `
        <div class="p-icon" aria-hidden="true">📲</div>
        <div><h3>¿Lo querés mostrar en casa?</h3><p>Mandale esta página a tu familia por WhatsApp.</p></div>
        <button class="p-btn js-share-store" type="button">${ICON.share}Compartir</button>`;
    } else {
      el.innerHTML = `
        <div class="p-icon" aria-hidden="true">🔎</div>
        <div><h3>¿Buscás otro modelo?</h3><p>Preguntanos por WhatsApp y te contamos qué tenemos en el local.</p></div>
        <a class="p-btn js-wa" target="_blank" rel="noopener" href="${waHref('¡Hola! Estoy buscando un modelo que no vi en la web: ')}">${ICON.wa}Preguntar</a>`;
    }
    return el;
  }

  function emptyEl() {
    const el = document.createElement('div');
    el.className = 'empty';
    el.innerHTML = filters.brand === 'likes' && !likes.size ? `
      <p><b>Todavía no le diste me gusta a ningún celular.</b></p>
      <p>Tocá el ♥ de cada post o tocá dos veces la foto, y van a aparecer acá.</p>` : `
      <p><b>No tenemos ${esc(filters.brand === 'likes' ? 'me gusta' : filters.brand || 'celulares')} en esas cuotas por ahora.</b></p>
      <p>Probá con otro monto o preguntanos por WhatsApp.</p>
      <a class="p-btn js-wa" target="_blank" rel="noopener" href="${waHref(STORE.greeting)}">${ICON.wa}Preguntar</a>`;
    return el;
  }

  function resetFeed() {
    activate(null);
    $$('.media', feed).forEach(m => { seen.unobserve(m); visible.delete(m); });
    hovered = null;
    feed.innerHTML = '';
    step = 0;
    recent = [];
    buildChips();
    if (filters.brand === EXTRAS_KEY) {
      const extras = Vidriera.filter(filters.group, filters.cat);
      const titulo = filters.group || (CAT ? CAT.name : 'Ventilación, contenido y audio');
      feed.append(headEl(CAT ? `Categoría ${String(CAT.num).padStart(2, '0')}` : 'Catálogo', titulo, `${extras.length} ${extras.length === 1 ? 'producto' : 'productos'}`));
      feed.insertAdjacentHTML('beforeend', Vidriera.gridHTML(filters.group, filters.cat));
      return;
    }
    const list = PRODUCTS.filter(matches);
    const personal = affinity().total > 5;
    const title = filters.brand === 'likes'
      ? 'Tus me gusta' + (filters.max ? ` hasta ${money(filters.max)} por mes` : '')
      : (filters.brand || 'Celulares') + (filters.max ? ` hasta ${money(filters.max)} por mes` : ' en cuotas');
    feed.append(headEl(personal ? 'Ordenado para vos' : 'Catálogo', title, `${list.length} ${list.length === 1 ? 'modelo' : 'modelos'}`));
    if (list.length) {
      const ordered = personal ? rank(list) : list;
      // Sin filtros, la vidriera aparece después de la primera fila de celulares
      const first = filters.brand || filters.max ? ordered.length : Math.max(2, columns());
      addProducts(ordered.slice(0, first));
      if (!filters.brand && !filters.max) feed.insertAdjacentHTML('beforeend', Vidriera.shelfHTML());
      addProducts(ordered.slice(first));
    } else feed.append(emptyEl());
    fill();
    schedulePick();
  }

  // Después del catálogo, el feed sigue para siempre con estantes de recomendaciones.
  // El inicio tiene un final: después de los bloques de SEQUENCE se ve el pie de página.
  // (El modo video sí sigue para siempre: ver appendSlides.)
  function nextBlock() {
    const key = SEQUENCE[step];
    if (!key) return false;
    step++;
    if (PROMOS.includes(key)) {
      const el = promoEl(key);
      feed.append(el);
      window.Secciones.init(el);
      return;
    }

    const a = affinity();
    let eyebrow, title, note = '', list;
    switch (key) {
      case 'foryou':
        eyebrow = 'Recomendados';
        title = a.top ? `Porque miraste el ${fullName(a.top)}` : 'Te pueden interesar';
        list = rank(PRODUCTS, { exclude: a.top ? [a.top.id] : [], jitter: a.top ? .3 : 1 });
        break;
      case 'cheap':
        eyebrow = 'Para tu bolsillo';
        title = 'Las cuotas más bajas';
        note = 'en 12 cuotas';
        list = [...PRODUCTS].sort((x, y) => x.cuotas[12] - y.cuotas[12]);
        break;
      case 'memory':
        eyebrow = 'Para guardar todo';
        title = 'Con más memoria';
        list = [...PRODUCTS].sort((x, y) => y.storage - x.storage || x.cuotas[12] - y.cuotas[12]);
        break;
      case 'brands':
        eyebrow = 'Descubrí';
        title = 'Otras marcas que también convienen';
        list = PRODUCTS
          .map(p => ({ p, s: (a.brand[p.brand] || 0) / (a.total || 1) + Math.random() * .5 }))
          .sort((x, y) => x.s - y.s)
          .map(x => x.p);
        break;
      default:
        eyebrow = 'Para vos';
        title = MORE_TITLES[step % MORE_TITLES.length];
        list = rank(PRODUCTS, { exclude: recent, jitter: .9 });
    }
    feed.append(headEl(eyebrow, title, note));
    addProducts(list.slice(0, shelfSize()));
  }

  function fill() {
    // En la home de una categoría no hay feed de celulares
    if (CAT || !PRODUCTS.length || filters.brand === EXTRAS_KEY) return;
    let guard = 0;
    while (sentinel.getBoundingClientRect().top < innerHeight + 1400 && guard++ < 8) if (nextBlock() === false) break;
  }
  let fillRaf = 0;
  function onScroll() {
    if (!fillRaf) fillRaf = requestAnimationFrame(() => { fillRaf = 0; fill(); });
    schedulePick();
  }

  /* ---------- Marcas (historias) y filtro por cuota ---------- */
  function buildStories() {
    const brands = [...new Set(PRODUCTS.map(p => p.brand))];
    const items = [
      { key: 'howto', label: 'Cómo comprar', inner: `<span class="ring-icon wa">${ICON.wa}</span>` },
      { key: 'likes', label: 'Tus likes', inner: `<span class="ring-icon likes">${ICON.heart}</span>` },
      { key: '', label: 'Todos', inner: `<span class="ring-icon all">${ICON.grid}</span>` },

      ...brands.map(b => {
        const p = PRODUCTS.find(x => x.brand === b);
        const art = photoOf(p) ? `<img src="${esc(photoOf(p))}" alt="" loading="lazy">` : phoneSVG(p);
        return { key: b, label: b, inner: `<span class="ring-phone">${art}</span>` };
      }),
    ];
    // Las 3 categorías van primero, como historias: cada una abre su página
    const cats = CATS.map(c => `
      <a class="story-btn" href="/red-social/${c.id}/"${CAT && CAT.id === c.id ? ' aria-current="page"' : ''}>
        <span class="ring"><span class="ring-icon cat" style="--c:${esc(c.color)}">${Vidriera.icon(CAT_ICON[c.id])}</span></span><span class="label">${esc(c.short)}</span>
      </a>`).join('');
    $('#stories').innerHTML = cats + (CAT ? `
      <a class="story-btn" href="/red-social/"><span class="ring"><span class="ring-icon all">${ICON.grid}</span></span><span class="label">Celulares</span></a>` : items.map(it => `
      <button class="story-btn" type="button" data-key="${esc(it.key)}"${it.key === 'howto' ? '' : ` aria-pressed="${it.key === filters.brand}"`}>
        <span class="ring">${it.inner}</span><span class="label">${esc(it.label)}</span>
        ${it.key === 'likes' ? '<span class="badge js-like-count"></span>' : ''}
      </button>`).join(''));
    if (mem.get('cc:howto-seen', false)) $('[data-key="howto"]').classList.add('seen');
    paintLikeCount();
  }

  // Celulares: se filtra por cuota. Vidriera: por tipo de producto.
  const budgetLabel = $('.filters-label').innerHTML;
  function buildChips() {
    const extras = filters.brand === EXTRAS_KEY;
    $('.filters-label').innerHTML = extras ? '¿Qué estás buscando?' : budgetLabel;
    $('#chips').innerHTML = extras
      ? ['', ...new Set(Vidriera.filter('', filters.cat).map(p => p.group))].map(g =>
        `<button class="chip" type="button" data-group="${esc(g)}" aria-pressed="${g === filters.group}">${esc(g || 'Todos')}</button>`).join('')
      : [0, ...STORE.budgets].map(v =>
        `<button class="chip" type="button" data-max="${v}" aria-pressed="${v === filters.max}">${v ? 'Hasta ' + money(v) : 'Todas'}</button>`).join('');
  }

  function scrollToFeed() {
    const y = $('.filters').getBoundingClientRect().top + scrollY - 70;
    if (scrollY > y) scrollTo({ top: y, behavior: 'smooth' });
  }

  function setBrand(brand) {
    filters.brand = brand;
    filters.group = '';
    $$('.story-btn[aria-pressed]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.key === brand)));
    resetFeed();
    scrollToFeed();
  }

  function setMax(max) {
    filters.max = max;
    resetFeed();
    scrollToFeed();
  }

  function setGroup(group) {
    filters.group = group;
    resetFeed();
    scrollToFeed();
  }

  /* ---------- Historial: el botón "atrás" del celular cierra la pantalla completa ---------- */
  const nav = {
    push(state, url) { try { history.pushState(state, '', url); } catch {} },
    replace(state, url) { try { history.replaceState(state, '', url); } catch {} },
  };
  let ignorePop = false;
  function exitOverlay() {
    closeShorts();
    closeStory();
    const s = history.state;
    if (s && (s.shorts || s.story)) { ignorePop = true; history.back(); }
  }
  addEventListener('popstate', () => {
    if (ignorePop) { ignorePop = false; return; }
    const s = history.state || {};
    if (!s.story) closeStory();
    if (s.shorts && !shortsOpen) openShorts(s.shorts, false);
    if (!s.shorts) closeShorts();
  });

  /* ---------- Modo shorts (pantalla completa, deslizar para el siguiente) ---------- */
  const shorts = $('#shorts');
  const track = $('#shorts-track');
  let shortsOpen = false, shortsIds = [], currentSlide = null, hinted = false;
  const slideSeen = new IntersectionObserver(entries => {
    entries.forEach(en => { if (en.isIntersecting) onSlide(en.target); });
  }, { root: track, threshold: .65 });

  function slideEl(p) {
    const el = document.createElement('section');
    el.className = 'slide';
    el.dataset.id = p.id;
    tint(el, p);
    el.innerHTML = `
      <div class="media">${mediaHTML(p)}</div>
      <div class="rail">
        ${likeHTML(p, true)}
        <button class="rail-btn js-brand" type="button" data-brand="${esc(p.brand)}" aria-label="Ver todos los ${esc(p.brand)}">
          <span class="circle">${esc(p.brand[0])}</span>${esc(p.brand)}
        </button>
        <button class="rail-btn js-share" type="button"><span class="circle">${ICON.share}</span>Compartir</button>
      </div>
      <div class="slide-info">
        ${captionHTML(p)}
        ${titleHTML(p, 'h2')}
        ${buyHTML(p)}
      </div>`;
    paint(el, p);
    slideSeen.observe(el);
    return el;
  }

  function appendSlides(list) {
    list.forEach(p => track.append(slideEl(p)));
    shortsIds = [...shortsIds, ...list.map(p => p.id)];
  }

  function openShorts(id, push = true) {
    if (!byId[id]) return;
    if (storyOpen) closeStory();
    activate(null);
    slideSeen.disconnect();
    track.innerHTML = '';
    shortsIds = [];
    appendSlides([byId[id], ...rank(PRODUCTS, { exclude: [id], jitter: .4 })]);
    shorts.hidden = false;
    document.documentElement.classList.add('lock');
    shortsOpen = true;
    track.scrollTop = 0;
    bump(id, 5);
    stat('abrir', id, { como: 'video' });
    if (push) nav.push({ shorts: id }, '#p=' + id);
    if (!hinted) {
      hinted = true;
      const h = $('#shorts-hint');
      h.textContent = canHover ? 'Usá la ruedita o las flechas ↕' : 'Deslizá hacia arriba para ver más ↑';
      h.classList.add('show');
      setTimeout(() => h.classList.remove('show'), 2800);
    }
    $('#shorts-close').focus({ preventScroll: true });
  }

  function closeShorts() {
    if (!shortsOpen) return;
    activate(null);
    slideSeen.disconnect();
    shorts.hidden = true;
    track.innerHTML = '';
    currentSlide = null;
    document.documentElement.classList.remove('lock');
    shortsOpen = false;
    schedulePick();
  }

  function onSlide(slide) {
    if (!shortsOpen || currentSlide === slide) return;
    currentSlide = slide;
    activate(playerFor($('.media', slide)), { withVideo: true });
    nav.replace({ shorts: slide.dataset.id }, '#p=' + slide.dataset.id);
    const slides = track.children;
    if (slide === slides[slides.length - 1] || slide === slides[slides.length - 2]) {
      appendSlides(rank(PRODUCTS, { exclude: shortsIds.slice(-3), jitter: .8 }));
    }
  }

  const slideBy = d => track.scrollBy({ top: d * track.clientHeight, behavior: 'smooth' });

  function togglePause(media) {
    const pl = playerFor(media);
    if (active !== pl) activate(pl, { withVideo: true });
    else if (pl.playing) pl.pause({ keep: true });
    else pl.play({ withVideo: true });
  }

  /* ---------- Historia "Cómo comprar" ---------- */
  const story = $('#story');
  let storyOpen = false, storyIdx = 0, storyT0 = 0, storyRaf = 0;

  function openStory(push = true) {
    if (shortsOpen) closeShorts();
    activate(null);
    story.hidden = false;
    document.documentElement.classList.add('lock');
    storyOpen = true;
    if (push) nav.push({ story: 1 }, '#como-comprar');
    mem.set('cc:howto-seen', true);
    $$('[data-key="howto"]').forEach(b => b.classList.add('seen'));
    goStep(0);
    storyRaf = requestAnimationFrame(storyTick);
    $('#story-close').focus({ preventScroll: true });
  }

  function closeStory() {
    if (!storyOpen) return;
    storyOpen = false;
    cancelAnimationFrame(storyRaf);
    story.hidden = true;
    document.documentElement.classList.remove('lock');
    schedulePick();
  }

  function goStep(i) {
    const steps = HOWTO;
    if (i >= steps.length) { exitOverlay(); return; }
    storyIdx = Math.max(0, i);
    const s = steps[storyIdx];
    const stage = $('#story-stage');
    stage.style.setProperty('--s-bg', s.bg);
    stage.style.setProperty('--s-fg', s.fg);
    $('#story-body').innerHTML = `
      <div class="story-icon" aria-hidden="true">${s.icon === 'wa' ? ICON.wa
        : s.icon === 'go' && STORE.financingLogo ? `<img class="go-icon" src="${esc(STORE.financingLogo.icon)}" alt="">`
        : esc(s.icon)}</div>
      <p class="story-step">Paso ${storyIdx + 1} de ${steps.length}</p>
      <h2>${esc(s.title)}</h2>
      <p class="story-text">${esc(s.text)}</p>
      ${storyIdx === steps.length - 1
        ? `<a class="wa-btn js-wa" target="_blank" rel="noopener" href="${waHref(STORE.greeting)}">${ICON.wa}<span>Escribir ahora</span></a>`
        : ''}`;
    storyT0 = performance.now();
  }

  function storyTick(now) {
    if (!storyOpen) return;
    const f = (now - storyT0) / STORY_MS;
    $$('#story-segs i').forEach((b, i) => {
      b.style.transform = `scaleX(${i < storyIdx ? 1 : i > storyIdx ? 0 : Math.min(1, f)})`;
    });
    if (f >= 1 && storyIdx < HOWTO.length - 1) goStep(storyIdx + 1);
    storyRaf = requestAnimationFrame(storyTick);
  }

  /* ---------- Compartir ---------- */
  async function share(title, text, url) {
    if (navigator.share) {
      try { await navigator.share({ title, text, url }); } catch {}
      return;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text + '\n' + url)}`, '_blank', 'noopener');
  }
  function shareProduct(p) {
    const n = planOf(p);
    bump(p.id, 10);
    share(fullName(p), `Mirá este ${fullName(p)}: ${n} cuotas${sinInteres} de ${money(p.cuotas[n])} con ${medio(n)}`, productUrl(p));
  }

  let toastT = 0;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => el.classList.remove('show'), 2200);
  }

  /* ---------- Eventos ---------- */
  // Desde qué botón escribió por WhatsApp (para las estadísticas)
  const waPlace = el => el.closest('.slide') ? 'video' : el.closest('.ficha') ? 'producto' : el.closest('.card, .xcard') ? 'tarjeta'
    : el.closest('.story') ? 'como-comprar' : el.closest('.promo') ? 'aviso' : el.closest('.empty') ? 'sin-resultados'
    : el.classList.contains('fab') ? 'boton-flotante' : el.closest('.site-head') ? 'encabezado' : 'otro';
  document.addEventListener('click', e => {
    const t = e.target;
    let el;
    if ((el = t.closest('.js-cap'))) return toggleCaption(el);
    if ((el = t.closest('.js-like'))) return toggleLike(el.closest('[data-id]').dataset.id);
    if ((el = t.closest('.plans button'))) return setPlan(el.closest('[data-id]').dataset.id, +el.dataset.n);
    if ((el = t.closest('.js-buy'))) {
      const id = el.closest('[data-id]').dataset.id;
      bump(id, 20);
      stat('checkout', id);
      return window.Checkout.open(id, planOf(byId[id]));
    }
    if ((el = t.closest('.js-wa'))) {
      const host = el.closest('[data-id]');
      if (host) bump(host.dataset.id, 20);
      stat('whatsapp', host ? host.dataset.id : el.dataset.x || '', { donde: waPlace(el), el });
      toast('Abriendo WhatsApp…');
      return;
    }
    if ((el = t.closest('.js-share'))) return shareProduct(byId[el.closest('[data-id]').dataset.id]);
    if (t.closest('.js-share-store')) return share(STORE.name, `Mirá estos celulares en cuotas de ${STORE.name}`, baseUrl());
    if (t.closest('.js-story')) return openStory();
    if (t.closest('.js-close')) return exitOverlay();
    if ((el = t.closest('.js-brand'))) { exitOverlay(); return setBrand(el.dataset.brand); }
    if ((el = t.closest('button.story-btn'))) return el.dataset.key === 'howto' ? openStory() : setBrand(el.dataset.key);
    if ((el = t.closest('.chip'))) return el.dataset.group != null ? setGroup(el.dataset.group) : setMax(+el.dataset.max);
    if (t.closest('.js-x-all')) return setBrand(EXTRAS_KEY);
    if (t.closest('#shorts-prev')) return slideBy(-1);
    if (t.closest('#shorts-next')) return slideBy(1);
    if (t.closest('#story-prev')) return goStep(storyIdx - 1);
    if (t.closest('#story-next')) return goStep(storyIdx + 1);
    if ((el = t.closest('.slide .media'))) return tap(el, e, () => togglePause(el));
    if ((el = t.closest('.media.js-open'))) return tap(el, e, () => openShorts(el.closest('[data-id]').dataset.id));
    if ((el = t.closest('.js-open'))) return openShorts(el.closest('[data-id]').dataset.id);
    if (t === shorts || t === story) return exitOverlay();
  });

  document.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.js-cap')) {
      e.preventDefault();
      toggleCaption(e.target);
    } else if (shortsOpen) {
      if (e.key === 'Escape') exitOverlay();
      else if (e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); slideBy(1); }
      else if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); slideBy(-1); }
    } else if (storyOpen) {
      if (e.key === 'Escape') exitOverlay();
      else if (e.key === 'ArrowRight') goStep(storyIdx + 1);
      else if (e.key === 'ArrowLeft') goStep(storyIdx - 1);
    } else if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.media.js-open')) {
      e.preventDefault();
      openShorts(e.target.closest('[data-id]').dataset.id);
    }
  });

  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);

  // Celular: al bajar, el encabezado se esconde y queda la barra del descuento flash; al subir un poco, vuelve
  const movil = matchMedia('(max-width: 899px)');
  let ultimoY = scrollY;
  addEventListener('scroll', () => {
    const head = $('.site-head');
    const y = scrollY;
    const d = y - ultimoY;
    if (!head || (Math.abs(d) < 8 && y > 10)) return;
    ultimoY = y;
    head.classList.toggle('oculto', movil.matches && d > 0 && y > head.offsetHeight + 80);
  }, { passive: true });
  movil.addEventListener('change', () => { const head = $('.site-head'); if (head) head.classList.remove('oculto'); });

  /* ---------- Ventilación en modo promoción (17/11/2026): banner de fiestas y el precio en cuotas primero ---------- */
  const PROMO = {
    ventilacion: {
      tag: 'Fiestas calurosas',
      titulo: 'Ofertón',
      titulo2: 'para las fiestas',
      grito: '¡Comprá ya!',
      debito: '¡Sacá tu ventilador en <b>{n} cuotas</b> con tu tarjeta de <b>débito</b> hoy!',
      ofertas: 'Elegí el tuyo y llevalo en cuotas',
      iconos: ['ventilador-pie', 'ventilador-piso', 'ventilador-techo'],
    },
    // 22/11/2026: los 21 productos SOUL. Arriba los 3 destacados (uno por tipo) y abajo todos, con filtro
    contenido: {
      tag: 'Regalá contenido estas fiestas',
      titulo: 'Tu kit',
      titulo2: 'de creador',
      grito: '¡Grabá hoy!',
      debito: '¡Armá tu kit en <b>{n} cuotas</b> con tu tarjeta de <b>débito</b> hoy!',
      ofertas: 'Luz, trípode y micrófono',
      iconos: ['luz', 'tripode', 'mic'],
    },
    audio: {
      tag: 'La juntada suena mejor',
      titulo: 'Subí',
      titulo2: 'el volumen',
      grito: '¡Que suene!',
      debito: '¡Llevate tu parlante o tus auriculares en <b>{n} cuotas</b> con tu <b>débito</b> hoy!',
      ofertas: 'Parlantes y auriculares',
      iconos: ['parlante', 'auricular', 'tws'],
    },
  };
  // Auriculares inalámbricos (dos auriculares de los que van adentro del oído), para el banner de audio
  const TWS = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 4a3.5 3.5 0 0 1 3.5 3.5V9a3 3 0 0 1-3 3h-.5A3.5 3.5 0 0 1 4 8.5v-1A3.5 3.5 0 0 1 7.5 4z"/><path d="M8.5 12v7a1.5 1.5 0 0 1-3 0v-6"/><path d="M16.5 4A3.5 3.5 0 0 0 13 7.5V9a3 3 0 0 0 3 3h.5A3.5 3.5 0 0 0 20 8.5v-1A3.5 3.5 0 0 0 16.5 4z"/><path d="M15.5 12v7a1.5 1.5 0 0 0 3 0v-6"/></svg>';
  const iconoPromo = ic => (ic === 'tws' ? TWS : conAspas(window.Vidriera.icon(ic) || ''));
  const SOL = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 1.5v2.5M12 20v2.5M1.5 12H4M20 12h2.5M4.6 4.6l1.8 1.8M17.6 17.6l1.8 1.8M4.6 19.4l1.8-1.8M17.6 6.4l1.8-1.8"/></svg>';
  const FLECHA = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
  const cuotaDe = (precio, n) => Math.ceil(precio / n);
  // Para la animación: las aspas (y la rejilla punteada) van juntas en un grupo que gira entero. Cada aspa ya
  // trae su ángulo (0, 120 y 240°) y, si se las gira por separado, el navegador se lo pisa y quedan encimadas.
  const conAspas = svg => svg
    .replace(/(<circle[^>]*stroke-dasharray[^>]*\/>)((?:<path transform="rotate\([^"]*\)"[^>]*\/>)+)/, (m, rejilla, aspas) => `<g class="pr-aspas">${rejilla}${aspas}</g>`)
    .replace(/(<path d="M16\.8 16\.2[^"]*"\/>)/, (m, aspas) => `<g class="pr-aspas-techo">${aspas}</g>`);

  // tipo: cartelito arriba de la foto ("Parlante grande"); mini: para la grilla de todos los productos (de a 4)
  function promoCard(p, tipo = '', mini = false) {
    const V = window.Vidriera;
    const cu = V.cuotasDe(p);
    const n = cu.debito;
    const off = FL ? FL.cfg.percent : 0;
    const ver = `href="#x=${esc(p.id)}" data-x="${esc(p.id)}"`;
    return `
      <article class="pr-card${mini ? ' pr-card-mini' : ''}${V.sinStock(p) ? ' x-out' : ''}" data-g="${esc(p.group || '')}">
        <a class="pr-media x-prev-host js-ficha" ${ver} aria-label="Ver ${esc(p.name)}">
          ${V.coverHTML(p, false)}${V.previewHTML(p)}${V.stockTagHTML(p)}
          ${tipo ? `<span class="pr-tipo">${esc(tipo)}</span>` : ''}
          ${off ? `<span class="pr-off fl-only"><b>-${off}%</b><small>off</small></span>` : ''}
        </a>
        <div class="pr-body">
          ${n ? `
          <div class="pr-deb">
            <p class="pr-deb-l"><b>${n} cuotas${sinInteres}</b> con tu <b>débito</b></p>
            <p class="pr-deb-amt"><small>$</small>${fmt.format(cuotaDe(p.price, n))}<span>c/u</span></p>
            <span class="pr-go">${finLogo()}</span>
          </div>` : ''}
          ${!cu.credito ? '' : `<p class="pr-cred">${cu.credito > 1 ? `<b>${cu.credito} cuotas${sinInteres}</b> de <b>${money(cuotaDe(p.price, cu.credito))}</b> con crédito` : '<b>En 1 pago</b> con crédito o débito'}</p>`}
          <div class="pr-total"><span>Total</span>${V.priceHTML(p)}</div>
          <p class="pr-kicker">${esc([p.group, p.brand].filter(Boolean).join(' · '))}</p>
          <h3 class="pr-name"><a class="js-ficha" ${ver}>${esc(p.name)}</a></h3>
          <div class="pr-ctas">${PAY ? V.buyButton(p, '¡Lo quiero!') : V.waLink(p, '¡Lo quiero!')}</div>
        </div>
      </article>`;
  }

  function promoHTML(c, pr) {
    const V = window.Vidriera;
    const S = window.Secciones;
    const n = Number(STORE.extras.cuotas) || 6;
    const off = FL ? FL.cfg.percent : 0;
    const cinta = [
      STORE.financing ? `${n} cuotas con débito` : '', MP_ON ? `12 cuotas${sinInteres} con crédito` : '', 'Envíos a todo el país',
      `${((window.SITE && window.SITE.story) || {}).warrantyDays || 30} días de garantía`, (r => (r ? `Retiro gratis en ${r}` : 'Retiro gratis en sucursal'))([...new Set((STORE.branches || []).filter(b => b.retiro !== false).map(b => b.province).filter(Boolean))].join(' y ')),
    ].filter(Boolean).map(t => `<span>${esc(t)}</span><i>★</i>`).join('');
    const dest = S.destacados(c);
    const todos = V.byCat(c.id);
    const grupos = [...new Set(todos.map(p => p.group).filter(Boolean))];
    return `<div class="sx-page pr-page" style="--sx-accent:${esc(c.color)}" data-sx-cat="${esc(c.id)}">
      <section class="pr-hero">
        <span class="pr-muro" aria-hidden="true">${'<b>PROMO</b><b>CUOTAS</b>'.repeat(10)}</span>
        <img class="pr-xo" src="/media/marca/xoxo-isotipo-blanco.svg" alt="" aria-hidden="true">
        <div class="pr-hero-in">
          <div class="pr-copy">
            <p class="pr-tag">${SOL}${esc(pr.tag)}</p>
            <h1 class="pr-title"><span class="pr-t1">${esc(pr.titulo)}</span><span class="pr-t2">${esc(pr.titulo2)}</span></h1>
            <p class="pr-grito">${esc(pr.grito)}</p>
            ${STORE.financing ? `<p class="pr-debito"><span>${pr.debito.replace('{n}', esc(n))}</span><span class="pr-go">${finLogo()}</span></p>` : ''}
            ${off ? `<p class="pr-reloj fl-only"><b>-${off}% flash</b> termina en <b class="js-flash-reloj">${FL.reloj(FL.restante())}</b></p>` : ''}
            <div class="pr-ctas-hero">
              <a class="pr-btn" href="#pr-ofertas" data-sx-go="pr-ofertas">Ver ofertas ${FLECHA}</a>
              ${SIN_CALC ? `<a class="pr-btn pr-btn-2 js-wa" data-donde="portada" href="${esc(waHref(STORE.greeting || '¡Hola!'))}" target="_blank" rel="noopener">Consultanos</a>`
                : '<a class="pr-btn pr-btn-2" href="#sx-envios" data-sx-go="sx-envios">Calculá tu envío</a>'}
            </div>
          </div>
          <div class="pr-art" aria-hidden="true">
            <span class="pr-rayos"></span>
            ${pr.iconos.map((ic, i) => `<span class="pr-fan pr-fan-${i + 1} pr-ico-${esc(ic)}">${iconoPromo(ic)}</span>`).join('')}
            ${STORE.financing ? `<span class="pr-burst pr-burst-1"><b>${esc(n)}</b><small>cuotas<br>débito</small></span>` : ''}
            ${off ? `<span class="pr-burst pr-burst-2 fl-only"><b>-${off}%</b></span>` : ''}
          </div>
        </div>
      </section>
      <div class="pr-cinta" aria-hidden="true"><div>${cinta}${cinta}</div></div>
      <section class="pr-ofertas" id="pr-ofertas">
        <header class="pr-head"><p class="pr-kicker">${dest.length ? 'Los destacados' : 'Ofertas'} de ${esc(c.name.toLowerCase())}</p><h2 class="pr-h2">${esc(pr.ofertas)}</h2></header>
        <div class="pr-grid${dest.length ? ' pr-grid-3' : ''}">${(dest.length ? dest : todos).map(p => promoCard(p, dest.length ? S.tipo(p) : '')).join('')}</div>
      </section>
      ${dest.length && todos.length > dest.length ? `
      <section class="pr-todos" id="pr-todos">
        <header class="pr-head pr-head-fila">
          <div><p class="pr-kicker">${todos.length} productos SOUL</p><h2 class="pr-h2">Todos los productos</h2></div>
          ${grupos.length > 1 ? `<div class="pr-chips" role="group" aria-label="Filtrar por tipo">${['', ...grupos].map(g => `<button type="button" class="pr-chip" data-g="${esc(g)}" aria-pressed="${!g}">${esc(g || 'Todos')}</button>`).join('')}</div>` : ''}
        </header>
        <div class="pr-grid pr-grid-4">${todos.map(p => promoCard(p, '', true)).join('')}</div>
      </section>` : ''}
      ${S.pasos()}${S.calculadora()}${S.garantia()}${S.faq(c)}${S.otras(c, '/red-social')}
    </div>`;
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { activate(null); currentSlide = null; return; }
    const slide = shortsOpen && [...track.children].find(s => Math.abs(s.offsetTop - track.scrollTop) < 10);
    if (slide) onSlide(slide);
    else schedulePick();
  });

  /* ---------- Pie de página ---------- */
  function buildFooter() {
    const el = $('#rs-foot');
    if (!el) return;
    const F = (window.SITE && window.SITE.footer) || {};
    const ST = (window.SITE && window.SITE.story) || {};
    const email = F.email || 'ventas@xoxotecno.com.ar';
    const porProv = {};
    for (const b of STORE.branches || []) (porProv[b.province || STORE.city] = porProv[b.province || STORE.city] || []).push(b);
    el.innerHTML = `
      <div class="rsf-grid">
        <div class="rsf-brand">
          <span class="rsf-logo">${$('.logo-xoxo').innerHTML}</span>
          <p>${esc(F.about || 'Ventilación, creación de contenido y audio, en cuotas.')}</p>
          <ul class="rsf-badges">
            <li>🛡️ ${esc(ST.warrantyDays || 30)} días de garantía</li>
            <li>🚚 Envíos a todo el país</li>
            <li>💳 ${MP_ON ? `Mercado Pago${STORE.financing ? ` y ${esc(STORE.financing)} (débito)` : ''}` : `Cuotas con débito en ${esc(STORE.financing || 'GO cuotas')}`}</li>
          </ul>
        </div>
        <nav aria-label="Secciones"><h3>Tienda</h3><a href="/red-social/">Inicio</a>${CATS.map(c => `<a href="/red-social/${c.id}/">${esc(c.name)}</a>`).join('')}<a href="/seguimiento">Seguí tu compra</a></nav>
        <div><h3>Sucursales</h3>${Object.entries(porProv).map(([p, list]) => `<p><b>${esc(p)}</b>${list.map(b => `<span>${esc(b.name)}${b.address && !/a confirmar/i.test(b.address) ? ` · ${esc(b.address.split(',')[0])}` : ''}</span>`).join('')}</p>`).join('')}</div>
        <div><h3>Contacto</h3>
          <a class="js-wa js-wa-general" target="_blank" rel="noopener" href="${esc(waHref(STORE.greeting))}">WhatsApp</a>
          <a href="mailto:${esc(email)}">${esc(email)}</a>
          ${F.instagram ? `<a href="https://instagram.com/${esc(F.instagram.replace(/^@/, ''))}" target="_blank" rel="noopener">${esc(F.instagram)}</a>` : ''}
          ${F.hours ? `<p>${esc(F.hours)}</p>` : ''}
        </div>
      </div>
      <p class="rsf-legal">© ${new Date().getFullYear()} ${esc(STORE.name)}${F.legal ? ` · ${esc(F.legal)}` : ''}</p>`;
  }

  /* ---------- Avisos de la barra superior (desde /admin) ---------- */
  function buildTopbar() {
    if (!$('.topbar')) return; // la barra de avisos se sacó el 17/11/2026
    const items = (TEXT.notices || [])
      .filter(s => s && (STORE.financing || !s.includes('{financiera}')))
      .slice(0, 3)
      .map(richText);
    // En pantallas chicas el 3.º se oculta y los dos primeros van uno abajo del otro
    const cls = ['', '', 'opt'];
    $('.topbar').innerHTML = items.map((h, i) =>
      `${i ? `<span class="dot ${cls[i]}" aria-hidden="true">•</span>` : ''}<span class="${cls[i]}">${h}</span>`).join('');
    $('.topbar').hidden = !items.length;
  }

  /* ---------- Inicio ---------- */
  $$('[data-icon]').forEach(el => el.insertAdjacentHTML('afterbegin', ICON[el.dataset.icon]));
  $$('[data-store]').forEach(el => { el.textContent = STORE[el.dataset.store] || ''; });
  $$('[data-store="financing"]').forEach(el => { el.innerHTML = finLogo(); });
  if (!STORE.financing) $$('.js-financing').forEach(el => { el.hidden = true; });
  $$('.js-wa-general').forEach(a => { a.href = waHref(STORE.greeting); });
  $('#story-segs').innerHTML = HOWTO.map(() => '<span><i></i></span>').join('');
  buildTopbar();
  buildFooter();
  $('#hero-debito').innerHTML = boldText(TEXT.heroDebito);
  $('#hero-debito').hidden = !TEXT.heroDebito || (!STORE.financing && TEXT.heroDebito.includes('{financiera}'));
  // Menú de las 4 vistas (Inicio y la home de cada categoría) y, en una categoría, su home (shared/secciones.js)
  $('#rs-nav').innerHTML = window.Secciones.nav('/red-social', CAT ? CAT.id : '');
  if (CAT && PROMO[CAT.id]) {
    document.body.classList.add('cat-page', 'promo-page');
    $('main').insertAdjacentHTML('afterbegin', `<div id="cat-home">${promoHTML(CAT, PROMO[CAT.id])}</div>`);
    window.Secciones.init($('#cat-home'));
    $('#cat-home').addEventListener('click', e => {
      const b = e.target.closest('.pr-chip');
      if (!b) return;
      $$('.pr-chip').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      $$('.pr-grid-4 .pr-card').forEach(card => { card.hidden = Boolean(b.dataset.g) && card.dataset.g !== b.dataset.g; });
    });
  } else if (CAT) {
    document.body.classList.add('cat-page');
    // Red social va sin la guía para elegir (17/11/2026)
    $('main').insertAdjacentHTML('afterbegin', `<div id="cat-home">${window.Secciones.categoria(CAT, '/red-social', { guia: false })}</div>`);
    window.Secciones.init($('#cat-home'));
  } else if (!PRODUCTS.length) {
    // Sin celulares (se dejaron de vender el 17/11/2026): el inicio muestra las 3 categorías (shared/secciones.js)
    document.body.classList.add('cat-page');
    $('main').insertAdjacentHTML('afterbegin', `<div id="cat-home">${window.Secciones.inicio('/red-social')}</div>`);
    window.Secciones.init($('#cat-home'));
  } else {
    buildStories();
    showReel(reelOrder[0]);
    resetFeed();
  }
  if (FL) FL.montar();

  // Links compartidos: #p=moto-g06-128 abre directo ese celular en pantalla completa.
  const deep = location.hash.match(/^#p=([\w-]+)/);
  if (deep && byId[deep[1]]) {
    nav.replace(null, baseUrl());
    nav.push({ shorts: deep[1] }, '#p=' + deep[1]);
    openShorts(deep[1], false);
  } else if (location.hash === '#como-comprar') {
    nav.replace(null, baseUrl());
    nav.push({ story: 1 }, '#como-comprar');
    openStory(false);
  }
})();
