/* Checkout del pago online, en los tres diseños.
 * Muestra el formulario, elige Mercado Pago (el medio principal) o GO cuotas, calcula el envío con Andreani o
 * Correo Argentino (shared/envios.js) y le pide al servidor (nucleo/pagos.js) la dirección de pago. El servidor
 * vuelve a calcular el precio y el envío: lo que muestra la página es solo para que la persona sepa el total.
 * Las claves de las pasarelas nunca están en la página: viven en el .env del servidor.
 * Uso desde la página: Checkout.carrito() paga el carrito (shared/carrito.js); Checkout.open('id') paga un solo producto
 */
(() => {
  'use strict';

  const { STORE, PRODUCTS, EXTRAS = [], SITE = {} } = window;
  const SHIP = SITE.shipping || null;
  const Envios = window.Envios || null;
  const Flash = window.Flash || null;
  const CATALOG = [...PRODUCTS, ...EXTRAS]; // EXTRAS: productos que no son celulares, con un solo precio
  const byId = Object.fromEntries(CATALOG.map(p => [p.id, p]));
  // El diseño de la página (lo pone el servidor): en la página principal la dirección no lo dice
  const VERSION = window.TB_DISENO || location.pathname.split('/').filter(Boolean)[0] || '';
  const fmt = new Intl.NumberFormat('es-AR');
  const money = n => '$' + fmt.format(n);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fullName = p => (p.storage ? `${/^(moto|nubia)/i.test(p.name) ? '' : p.brand + ' '}${p.name} ${p.storage} GB` : p.name);
  const priceOf = p => p.price || p.cuotas[12] * 12; // mismo cálculo que el servidor
  const sinInteres = STORE.sinInteres ? ' sin interés' : '';
  // WhatsApp pasa por el reparto entre sucursales (shared/seguimiento.js)
  const waHref = text => window.TB_WA(text);
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  };

  // Las cuotas de cada producto (las define shared/vidriera.js, que carga antes de pagar) y las del pedido entero:
  // crédito hasta lo que permitan todos sus productos; débito solo si todos lo aceptan
  const cuotasDe = p => window.Vidriera.cuotasDe(p);
  const cuotasPedido = () => (window.Carrito ? window.Carrito.cuotas(lines) : { credito: cuotasDe(product).credito, debito: cuotasDe(product).debito });
  // Mercado Pago va primero: es el medio principal
  const METHODS = {
    mercadopago: {
      name: 'Mercado Pago',
      logo: '/media/marcas/mercadopago-icono.svg',
      // Celulares: 12 cuotas sin interés con tarjeta de crédito. El resto: las cuotas se eligen en Mercado Pago
      plan: p => (p.cuotas ? 12 : 1),
      text: p => (p.cuotas
        ? `12 cuotas${sinInteres} de ${money(p.cuotas[12])} con tarjeta de crédito. También débito, dinero en cuenta o efectivo.`
        : `${cuotasPedido().credito > 1 ? `Hasta ${cuotasPedido().credito} cuotas` : 'En 1 pago'} con tarjeta de crédito. También débito, dinero en cuenta o efectivo.`),
    },
    gocuotas: {
      name: 'GO cuotas',
      logo: STORE.financingLogo && STORE.financingLogo.color,
      // Celulares: 9 cuotas sin interés. El resto de los productos: las cuotas de STORE.extras
      plan: p => (p.cuotas ? 9 : cuotasPedido().debito),
      text: p => (p.cuotas
        ? `9 cuotas${sinInteres} de ${money(p.cuotas[9])} con tu tarjeta de débito. La primera se paga hoy.`
        : cuotasPedido().debito ? `${cuotasPedido().debito} cuotas con tu tarjeta de débito. La primera se paga hoy.`
          : lines.length > 1 ? 'Algún producto del carrito no se puede pagar con débito en cuotas.' : 'Este producto no se puede pagar con débito en cuotas.'),
    },
  };
  // 27/11/2026: solo los medios prendidos (Mercado Pago está apagado en /admin hasta tener su webhook)
  const ACTIVOS = Object.keys(METHODS).filter(k => !(window.TB_PAGOS && window.TB_PAGOS[k] === false));
  // Sin la calculadora: el envío se coordina por WhatsApp después de la compra (se pide solo provincia y localidad)
  const COORD = Boolean(SHIP && SHIP.modo === 'coordinar');
  // Para retirar: solo las sucursales donde se puede (30/11/2026: las de Tucumán)
  const branches = (STORE.branches || []).filter(b => b.retiro !== false).map((b, i) => ({ ...b, i }));
  const dondeRetiro = [...new Set(branches.map(b => b.province).filter(Boolean))].join(' y ');
  // 30/11/2026: al elegir retiro, cada sucursal con su foto, la dirección, los horarios y el teléfono (si están
  // cargados en /admin → Sucursales) y el link para llegar
  const calleDe = b => {
    // (sin el código postal: "T4000 San Miguel de Tucumán" → "San Miguel de Tucumán")
    const partes = String(b.address || '').replace(/\b[A-Z]\d{4}[A-Z]{0,3}\s*/g, '').split(',').map(x => x.trim()).filter(Boolean);
    if (partes.length > 1 && b.province && partes[partes.length - 1] === b.province) partes.pop();
    return partes.join(', ');
  };
  const mapaDe = b => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(String(b.address || '').includes(b.province || '-') ? b.address : [b.address, b.name, b.province].filter(Boolean).join(', '))}`;
  const PIN = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-6.5-5.7-6.5-11a6.5 6.5 0 0 1 13 0c0 5.3-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>';
  const sucursalesHTML = () => `
              <div class="co-branch" role="radiogroup" aria-label="Sucursal donde retirás" hidden>
                <p class="co-branch-t">¿En qué sucursal lo retirás?</p>
                ${branches.map((b, i) => {
                  const foto = (b.photos && b.photos[0]) || b.photo;
                  return `<label class="co-suc">
                    <input type="radio" name="branch" value="${esc(b.id)}"${i ? '' : ' checked'}>
                    ${foto ? `<img class="co-suc-foto" src="${esc(foto)}" alt="" loading="lazy">` : `<span class="co-suc-foto co-suc-ico">${PIN}</span>`}
                    <span class="co-suc-info"><b>${esc(b.name)}</b><small>${esc(calleDe(b) || b.province || '')}</small>
                      ${b.hours ? `<small>Horario: ${esc(b.hours)}</small>` : ''}${b.phone ? `<small>Teléfono: ${esc(b.phone)}</small>` : ''}
                      ${b.address && !/a confirmar/i.test(b.address) ? `<a href="${esc(mapaDe(b))}" target="_blank" rel="noopener">${PIN}Cómo llegar</a>` : ''}</span>
                  </label>`;
                }).join('')}
                <p class="co-note">Retirás sin cargo. Te avisamos por mail y WhatsApp cuando esté listo; llevá tu DNI y el código de la compra.</p>
              </div>`;

  let root = null;
  let lines = [];      // [{ p, n }]: el carrito, o un solo producto
  let product = null;  // el primero (para los textos de un solo producto)

  // 07/12/2026: cada paso del pago queda en el Registro (tocó Pagar, empezó a completar, mandó el formulario y, si no
  // pasó, por qué) y en Carritos (hasta dónde llegó), para saber dónde se cortan las compras
  let empezo = false;
  const track = (tipo, data = {}) => { if (window.TB_TRACK) window.TB_TRACK(tipo, (lines[0] && lines[0].p.id) || '', data); };
  const paso = p => { if (window.Carrito && window.Carrito.paso) window.Carrito.paso(p); };
  // 10/12/2026: avisos al píxel de Meta (nucleo/paginas.js): abrió el formulario de pago (InitiateCheckout) y tocó
  // "Pagar con …" y el pedido se creó (Purchase, la compra que cuenta Meta)
  const meta = (evento, datos, id) => { if (window.TB_META) window.TB_META(evento, datos, id); };
  const paraMeta = () => ({
    content_ids: lines.map(l => l.p.id),
    content_type: 'product',
    num_items: lines.reduce((s, l) => s + l.n, 0),
    currency: 'ARS',
  });
  const CAMPOS = {
    name: 'nombre y apellido', email: 'email', phone: 'celular', dni: 'DNI', address: 'dirección', city: 'localidad',
    province: 'provincia', cp: 'código postal', branch: 'sucursal', clave: 'contraseña de la cuenta',
  };
  // Regalo de bienvenida sin sesión: lo activa el tilde "Usá tus $7.000 de regalo" (crea la cuenta al pagar)
  const REGALO = SITE.bienvenida || null;
  const sinSesion = () => !window.TB_CLIENTE;
  const conCuentaNueva = () => Boolean(REGALO && sinSesion() && root && $('[name="crearCuenta"]') && $('[name="crearCuenta"]').checked);
  const subtotal = () => lines.reduce((s, l) => s + priceOf(l.p) * l.n, 0);
  const peso = () => lines.reduce((s, l) => s + (Envios ? Envios.peso(l.p) : 0) * l.n, 0);
  let plan = 12;
  let lastFocus = null;
  let config = null;

  // Qué pasarelas están activas en el servidor (se pregunta una vez)
  function loadConfig() {
    if (!config) {
      config = fetch('/api/checkout/config')
        .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .catch(() => null);
    }
    return config;
  }

  const icon = {
    close: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    lock: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg>',
    good: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    wait: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
    bad: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 7v6M12 16.8v.2"/></svg>',
  };

  function build() {
    root = document.createElement('div');
    root.className = 'co';
    root.hidden = true;
    root.innerHTML = `
      <div class="co-panel" role="dialog" aria-modal="true" aria-labelledby="co-title">
        <header class="co-head">
          <h2 id="co-title">Finalizá tu compra</h2>
          <button class="co-x" type="button" aria-label="Cerrar">${icon.close}</button>
        </header>
        <form class="co-form" novalidate>
          <div class="co-body">
            <div class="co-product"></div>

            <fieldset class="co-methods">
              <legend>¿Cómo querés pagar?</legend>
              ${Object.entries(METHODS).filter(([key]) => ACTIVOS.includes(key)).map(([key, m]) => `
                <label class="co-method" data-method="${key}">
                  <input type="radio" name="method" value="${key}">
                  <span class="co-logo">${m.logo ? `<img src="${esc(m.logo)}" alt="">` : ''}</span>
                  <span class="co-mtext"><b>${esc(m.name)}</b><small class="co-mdesc"></small></span>
                  <span class="co-demo" hidden>Demo</span>
                </label>`).join('')}
            </fieldset>

            <fieldset class="co-fields">
              <legend>Tus datos</legend>
              <label class="co-field"><span>Nombre y apellido</span>
                <input name="name" autocomplete="name" required minlength="3" maxlength="80"></label>
              <label class="co-field"><span>Email</span>
                <input name="email" type="email" autocomplete="email" inputmode="email" required maxlength="120"></label>
              <div class="co-row">
                <label class="co-field"><span>Celular (WhatsApp)</span>
                  <input name="phone" type="tel" autocomplete="tel" inputmode="tel" required placeholder="381 5123456" pattern="[0-9 +\\(\\)\\-]{8,20}"></label>
                <label class="co-field"><span>DNI</span>
                  <input name="dni" inputmode="numeric" required pattern="[0-9.]{7,10}" maxlength="10" placeholder="Sin puntos"></label>
              </div>
            </fieldset>

            <div class="co-cuenta" hidden>
              <label class="co-check"><input type="checkbox" name="crearCuenta">
                <span><b class="co-cuenta-t"></b><small class="co-cuenta-s"></small></span></label>
              <label class="co-field co-clave" hidden><span>Elegí una contraseña para tu cuenta</span>
                <input name="clave" type="password" autocomplete="new-password" minlength="8" maxlength="100" placeholder="8 caracteres o más"></label>
            </div>

            ${COORD ? `
            <fieldset class="co-fields co-ship">
              <legend>Entrega</legend>
              <div class="co-options" role="radiogroup" aria-label="Forma de entrega"></div>
              ${sucursalesHTML()}
              <div class="co-address" hidden>
                <p class="co-aviso" role="note"><span aria-hidden="true">⚠️</span>El envío se paga aparte</p>
                <p class="co-note">¿A dónde te lo mandamos? Después de la compra te escribimos por WhatsApp para coordinar la empresa y el costo del envío.</p>
                <div class="co-row co-row-calle">
                  <label class="co-field"><span>Calle y número</span>
                    <input name="address" autocomplete="address-line1" maxlength="120" placeholder="Ej: San Martín 1234"></label>
                  <label class="co-field"><span>Piso / depto <i>(opcional)</i></span>
                    <input name="floor" autocomplete="address-line2" maxlength="30" placeholder="Ej: 3° B"></label>
                </div>
                <div class="co-row">
                  <label class="co-field"><span>Localidad</span>
                    <input name="city" autocomplete="address-level2" maxlength="80" placeholder="Ej: Yerba Buena"></label>
                  <label class="co-field"><span>Provincia</span>
                    <input name="province" autocomplete="address-level1" maxlength="40" placeholder="Ej: Tucumán"></label>
                </div>
                <label class="co-field co-cp"><span>Código postal</span>
                  <input name="cp" autocomplete="postal-code" maxlength="8" inputmode="text" placeholder="Ej: 4107"></label>
              </div>
            </fieldset>` : `
            <fieldset class="co-fields co-ship">
              <legend>Entrega</legend>
              <div class="co-row">
                <label class="co-field"><span>Provincia</span>
                  <select name="province" autocomplete="address-level1">
                    <option value="">Elegí…</option>
                    ${Envios ? Envios.PROVINCIAS.map(p => `<option>${esc(p.nombre)}</option>`).join('') : ''}
                  </select></label>
                <label class="co-field"><span>Código postal</span>
                  <input name="cp" autocomplete="postal-code" maxlength="8" placeholder="4000" inputmode="text"></label>
              </div>
              <div class="co-options" role="radiogroup" aria-label="Forma de entrega"></div>
              ${sucursalesHTML()}
              <div class="co-address" hidden>
                <label class="co-field co-street"><span>Dirección</span>
                  <input name="address" autocomplete="street-address" maxlength="160" placeholder="Calle, número, piso"></label>
                <label class="co-field"><span>Localidad</span>
                  <input name="city" autocomplete="address-level2" maxlength="80"></label>
                <p class="co-note"></p>
              </div>
            </fieldset>`}

            <div class="co-regalo" hidden></div>

            <fieldset class="co-fields co-coupon">
              <legend>Código de descuento</legend>
              <div class="co-coupon-row">
                <input name="coupon" maxlength="30" placeholder="¿Tenés un código?" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Código de descuento">
                <button class="co-apply" type="button">Aplicar</button>
              </div>
              <p class="co-coupon-msg" aria-live="polite"></p>
            </fieldset>

            <fieldset class="co-fields">
              <legend>Resumen</legend>
              <dl class="co-sum"></dl>
            </fieldset>

            <div class="co-error" role="alert" hidden></div>
          </div>

          <footer class="co-foot">
            <div class="co-total"><span>Total</span><strong></strong></div>
            <p class="co-cuota"></p>
            <button class="co-pay" type="submit"></button>
            <p class="co-secure">${icon.lock}<span></span></p>
          </footer>
        </form>
      </div>`;
    document.body.append(root);

    const form = $('.co-form');
    $('.co-x').addEventListener('click', close);
    root.addEventListener('click', e => { if (e.target === root) close(); });
    root.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
    form.addEventListener('change', e => {
      if (e.target.name === 'method') paintMethod();
      if (e.target.name === 'delivery') paintDelivery();
      if (e.target.name === 'province') paintShipping();
      if (e.target.name === 'crearCuenta') {
        const clave = form.elements.clave;
        $('.co-clave').hidden = !e.target.checked;
        clave.required = e.target.checked;
        paintTotals();
        if (e.target.checked) clave.focus();
      }
    });
    // 07/12/2026: cuando empieza a completar sus datos (una vez por formulario abierto) queda en el Registro y en Carritos
    form.addEventListener('input', e => {
      if (empezo || ['coupon', 'method', 'crearCuenta'].includes(e.target.name)) return;
      empezo = true;
      track('datos');
      paso('datos');
    });
    // El código postal completa la provincia (se puede corregir)
    form.elements.cp.addEventListener('input', () => {
      const p = Envios && Envios.provinciaDeCp(form.elements.cp.value);
      // (en el envío a coordinar la provincia es texto: el código postal solo la completa si está vacía)
      if (COORD && form.elements.province.value.trim()) return;
      if (p && form.elements.province.value !== p.nombre) {
        form.elements.province.value = p.nombre;
        paintShipping();
      }
    });
    $('.co-apply').addEventListener('click', applyCoupon);
    form.elements.coupon.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); applyCoupon(); } });
    form.addEventListener('submit', submit);
  }

  const $ = sel => root.querySelector(sel);
  const $$ = sel => [...root.querySelectorAll(sel)];
  const selectedMethod = () => ($('input[name="method"]:checked') || {}).value;

  /* ---------- Envío: retiro gratis o Andreani / Correo Argentino según la provincia ---------- */
  let shipOptions = [];
  const selectedShip = () => {
    const v = ($('input[name="delivery"]:checked') || {}).value || 'retiro';
    return v === 'retiro' ? { id: 'retiro', nombre: 'Retiro en sucursal', costo: 0 } : shipOptions.find(o => o.id === v) || null;
  };

  function paintShipping() {
    const form = $('.co-form');
    const prov = Envios && Envios.provincia(form.elements.province.value);
    const before = ($('input[name="delivery"]:checked') || {}).value || 'retiro';
    // Sin la calculadora (COORD): una sola opción de envío, que se coordina por WhatsApp y se paga aparte
    shipOptions = COORD ? [{ id: 'coordinar', nombre: 'Envío a todo el país', costo: 0, coordinar: true }]
      : prov && SHIP ? Envios.opciones(SHIP, prov.zona, peso(), subtotal()) : [];
    const pickup = (!SHIP || SHIP.pickup) && branches.length > 0;
    const opt = (value, title, price, note) => `
      <label class="co-opt">
        <input type="radio" name="delivery" value="${esc(value)}">
        <span class="co-opt-main"><b>${esc(title)}</b><small>${esc(note)}</small></span>
        <span class="co-opt-price">${price}</span>
      </label>`;
    $('.co-options').innerHTML = [
      pickup ? opt('retiro', dondeRetiro ? `Retiro en sucursal (${dondeRetiro})` : 'Retiro en sucursal', 'Gratis',
        branches.length > 1 ? `Solo en nuestras ${branches.length} sucursales${dondeRetiro ? ` de ${dondeRetiro}` : ''}` : (branches[0] && branches[0].name) || '') : '',
      ...shipOptions.map(o => (o.coordinar ? opt(o.id, o.nombre, 'A coordinar', 'Lo coordinamos por WhatsApp después de la compra')
        : opt(o.id, o.nombre, o.costo ? money(o.costo) : 'Gratis', `Llega en ${Envios.diasTexto(o.dias)}`))),
      !prov && !COORD ? '<p class="co-ship-hint">Elegí tu provincia o escribí tu código postal para ver el envío con Andreani y Correo Argentino.</p>' : '',
    ].join('');
    const keep = $(`input[name="delivery"][value="${CSS.escape(before)}"]`) || $('input[name="delivery"]');
    if (keep) keep.checked = true;
    paintDelivery();
  }

  function paintDelivery() {
    const ship = selectedShip();
    const envio = Boolean(ship && ship.id !== 'retiro');
    const domicilio = envio && ship.id.endsWith('domicilio');
    $('.co-branch').hidden = Boolean(envio) || !branches.length;
    $('.co-address').hidden = !envio;
    const form = $('.co-form');
    form.elements.city.required = envio;
    // Envío a coordinar: la dirección completa (la provincia, como texto)
    if (COORD) for (const k of ['address', 'province', 'cp']) form.elements[k].required = envio;
    if (!COORD) {
      $('.co-street').hidden = !domicilio;
      form.elements.address.required = domicilio;
      form.elements.cp.required = envio;
      $('.co-note').textContent = envio
        ? (domicilio ? 'Te mandamos el número de seguimiento por email y WhatsApp.' : `Retirás en la sucursal de ${ship.nombre.split(' a ')[0]} más cercana a esa dirección.`)
        : '';
    }
    paintTotals();
  }

  /* ---------- Código de descuento: el del flash o uno propio ---------- */
  let couponOk = false; // el del flash vigente (el precio de la página ya lo tiene)
  let own = null;       // uno propio: { code, percent } (baja el precio; el servidor lo vuelve a revisar)
  async function applyCoupon() {
    const input = $('.co-form').elements.coupon;
    const msg = $('.co-coupon-msg');
    const value = input.value.trim();
    couponOk = Boolean(Flash && value && Flash.cuponValido(value, Flash.cfg) && Flash.activo());
    own = null;
    let bad = '';
    if (value && !couponOk && !(Flash && Flash.cuponValido(value, Flash.cfg)) && window.Carrito) {
      const r = await window.Carrito.consultar(value);
      if (r.percent) { own = r; window.Carrito.codigo(r); } else bad = r.error;
    }
    msg.className = `co-coupon-msg${value ? (couponOk || own ? ' ok' : ' bad') : ''}`;
    if (!value) msg.textContent = '';
    else if (own) msg.textContent = `¡Listo! Código ${own.code}: ${own.percent}% de descuento.`;
    else if (couponOk) msg.textContent = `¡Listo! Descuento flash del ${Flash.cfg.percent}% aplicado.`;
    else if (Flash && Flash.cuponValido(value, Flash.cfg)) msg.textContent = 'Tu hora del descuento flash ya terminó.';
    else msg.textContent = bad || 'Ese código no es válido.';
    paintTotals();
  }

  // Resumen: productos, descuento (flash o código propio), envío y total
  function paintTotals() {
    if (!lines.length) return;
    const ship = selectedShip();
    const price = subtotal();
    const shipCost = ship ? ship.costo : 0;
    const flashOn = Flash && Flash.activo() && Flash.cfg.percent > 0;
    const list = flashOn ? lines.reduce((s, l) => s + Flash.lista(priceOf(l.p), Flash.cfg.percent) * l.n, 0) : 0;
    // Código propio o regalo de bienvenida (cuenta nueva, primera compra): el que más descuenta, igual que el servidor
    const R = window.Carrito && window.Carrito.regalo;
    const deCodigo = own ? Math.round(price * own.percent / 100) : 0;
    // Con sesión: el regalo de su cuenta (si le toca). Sin sesión: el de la tienda, si tildó "crear mi cuenta"
    const deRegalo = !R ? 0 : sinSesion() ? (conCuentaNueva() ? R.monto(REGALO, price) : 0) : R.monto(R.mio(), price);
    const regalo = deRegalo > deCodigo;
    const desc = regalo ? deRegalo : deCodigo;
    const n = lines.reduce((s, l) => s + l.n, 0);
    const row = (a, b, cls = '') => `<div class="${cls}"><dt>${a}</dt><dd>${b}</dd></div>`;
    $('.co-sum').innerHTML = [
      flashOn && couponOk && !own ? row('Precio de lista', `<s>${money(list)}</s>`) : '',
      flashOn && couponOk && !own ? row(`Descuento flash (${esc(Flash.cupon())})`, `−${money(list - price)}`, 'co-save') : '',
      row(n > 1 ? `Productos (${n})` : 'Producto', money(price)),
      regalo ? row('Regalo de bienvenida', `−${money(desc)}`, 'co-save') : own ? row(`Código ${esc(own.code)} (−${own.percent}%)`, `−${money(desc)}`, 'co-save') : '',
      row(ship ? esc(ship.coordinar ? 'Envío' : ship.nombre) : 'Envío', ship ? (shipCost ? money(shipCost) : ship.coordinar ? 'A coordinar' : 'Gratis') : 'Elegí la entrega'),
    ].join('');
    $('.co-total strong').textContent = money(price - desc + shipCost);
    totalActual = price - desc + shipCost;
    aplicarMinimos();
    // Con sesión: el aviso de que el regalo ya está aplicado (R.html). Sin sesión: el tilde para crear la cuenta acá
    const box = $('.co-regalo');
    const html = R && !sinSesion() ? R.html({ regalo, subtotal: price }) : '';
    box.innerHTML = html;
    box.hidden = !html;
    const cta = $('.co-cuenta');
    const monto = !REGALO ? '' : REGALO.tipo === 'porcentaje' ? `${REGALO.valor}%` : money(REGALO.valor);
    const posible = R && REGALO ? R.monto(REGALO, price) : 0;
    cta.hidden = !(REGALO && sinSesion());
    if (!cta.hidden) {
      const tildado = conCuentaNueva();
      $('.co-cuenta-t').textContent = `🎁 Usá tus ${monto} de regalo`;
      $('.co-cuenta-s').textContent = !posible
        ? `Vale en compras desde ${money(REGALO.minimo || 0)}.`
        : posible <= deCodigo ? `Tu código ${own.code} ya descuenta más que el regalo en esta compra.`
        : tildado ? `Listo: creamos tu cuenta con estos datos y pagás ${money(price - posible + shipCost)}.`
        : `Tildalo y pagás ${money(price - posible + shipCost)} en vez de ${money(price - deCodigo + shipCost)}: creamos tu cuenta con estos datos.`;
    }
  }

  // Monto mínimo de cada medio (30/11/2026: GO cuotas, desde $1.500; lo dice el servidor en /api/checkout/config).
  // Por debajo, ese medio queda apagado con el aviso y, si estaba elegido, pasa al otro.
  let cfgMedios = null;
  let totalActual = 0;
  // Y la compra mínima de la tienda ($100): por debajo, ningún medio y el aviso
  const COMPRA_MINIMA = (window.TB_PAGOS && window.TB_PAGOS.compraMinima) || 0;
  const bajoCompraMinima = () => Boolean(COMPRA_MINIMA && totalActual && totalActual < COMPRA_MINIMA);
  function aplicarMinimos() {
    if (!cfgMedios || !root) return;
    let cambio = false;
    const nada = bajoCompraMinima();
    $$('.co-method').forEach(el => {
      const st = cfgMedios.methods[el.dataset.method] || {};
      const bajo = nada || Boolean(st.minimo && totalActual && totalActual < st.minimo);
      const on = el.dataset.on === '1' && !bajo;
      const input = el.querySelector('input');
      if (input.disabled === on) cambio = true;
      el.classList.toggle('off', !on);
      input.disabled = !on;
      const desc = el.querySelector('.co-mdesc');
      if (bajo && el.dataset.on === '1') desc.textContent = `Disponible en compras desde ${money(nada ? COMPRA_MINIMA : st.minimo)}.`;
      else if (desc.textContent.startsWith('Disponible en compras desde')) desc.textContent = METHODS[el.dataset.method].text(product);
    });
    const actual = $('input[name="method"]:checked');
    if (!actual || actual.disabled) {
      const libre = $$('.co-method input').find(i => !i.disabled);
      if (libre) libre.checked = true;
      cambio = true;
    }
    if (cambio) paintMethod();
  }

  function paintMethod() {
    const key = selectedMethod();
    const m = METHODS[key];
    if (m) plan = m.plan(product);
    const detail = planText();
    $('.co-cuota').textContent = detail;
    // Debajo de la compra mínima no se puede pagar con ningún medio
    if (bajoCompraMinima()) {
      $('.co-cuota').textContent = `La compra mínima es de ${money(COMPRA_MINIMA)}.`;
      $('.co-pay').textContent = `Compra mínima ${money(COMPRA_MINIMA)}`;
      $('.co-pay').disabled = true;
      $('.co-secure span').textContent = '';
      return;
    }
    $('.co-pay').textContent = m ? `Pagar con ${m.name}` : 'Elegí cómo pagar';
    $('.co-pay').disabled = !m;
    $('.co-secure span').textContent = m ? `Vas a terminar el pago en el sitio seguro de ${m.name}.` : '';
  }

  // Texto del plan elegido, con su medio de pago
  function planText() {
    if (product.cuotas && lines.length === 1) return `${plan} cuotas${sinInteres} de ${money(product.cuotas[plan])} con ${STORE.plans[plan]}`;
    if (selectedMethod() === 'gocuotas') return plan > 1 ? `${plan} cuotas con ${STORE.financing}` : '';
    const c = cuotasPedido().credito;
    return c > 1 ? `Hasta ${c} cuotas${sinInteres} con tarjeta de crédito en Mercado Pago` : 'En 1 pago con Mercado Pago';
  }

  // Un solo producto (los celulares de antes, o "Intentar de nuevo"): como antes
  function open(id, chosenPlan) {
    if (!byId[id]) return;
    lines = [{ p: byId[id], n: 1 }];
    return abrirPedido(byId[id].cuotas && chosenPlan === 9 ? 'gocuotas' : 'mercadopago');
  }
  // El carrito entero (shared/carrito.js)
  function carrito() {
    const ls = window.Carrito ? window.Carrito.lineas() : [];
    if (!ls.length) return window.Carrito && window.Carrito.abrir();
    lines = ls;
    return abrirPedido('mercadopago');
  }

  async function abrirPedido(wanted) {
    product = lines[0].p;
    // Si quedó armado el cartel de un pago anterior (sin formulario), se arma de cero
    if (root && !root.querySelector('.co-form')) resetPanel();
    if (!root) build();
    lastFocus = document.activeElement;

    $('.co-product').innerHTML = lines.map(l => {
      const photo = l.p.gallery && l.p.gallery[0];
      return `<div class="co-line">${photo ? `<img src="${esc(photo)}" alt="">` : `<span class="co-line-ico">${(window.Vidriera && window.Vidriera.icon(l.p.icon)) || ''}</span>`}
        <div><b>${esc(fullName(l.p))}</b><small>${l.n > 1 ? `${l.n} × ${money(priceOf(l.p))}` : money(priceOf(l.p))}</small></div></div>`;
    }).join('');
    $$('.co-method').forEach(el => { el.querySelector('.co-mdesc').textContent = METHODS[el.dataset.method].text(product); });
    // El medio pedido, o el primero que esté prendido (sin Mercado Pago: GO cuotas)
    const pick = $(`.co-method[data-method="${wanted}"] input`) || $('.co-method input');
    if (pick) pick.checked = true;
    paintMethod();
    showError('');
    fillBuyer();
    // Código: el que se puso en el carrito; si no, el del descuento flash vigente (va puesto solo)
    const form = $('.co-form');
    const actual = window.Carrito && window.Carrito.codigoActual();
    if (!form.elements.coupon.value) form.elements.coupon.value = (actual && actual.code) || (Flash && Flash.elegido()) || '';
    if (form.elements.coupon.value) applyCoupon();
    else { own = null; couponOk = false; }
    paintShipping();

    root.hidden = false;
    document.documentElement.classList.add('co-lock');
    $('.co-x').focus({ preventScroll: true });
    // Tocó "Pagar": se abrió el formulario
    empezo = false;
    track('pagar', { n: lines.reduce((s, l) => s + l.n, 0) });
    meta('InitiateCheckout', { ...paraMeta(), value: subtotal() });
    paso('formulario');

    // Medios activos según el servidor
    const cfg = await loadConfig();
    cfgMedios = cfg;
    let first = null;
    $$('.co-method').forEach(el => {
      const state = cfg && cfg.methods[el.dataset.method];
      // GO cuotas, solo si todos los productos aceptan débito en cuotas (/admin → Otros productos → Cuotas)
      const on = Boolean(state && state.enabled) && !(el.dataset.method === 'gocuotas' && !product.cuotas && !cuotasPedido().debito);
      el.dataset.on = on ? '1' : '';
      el.classList.toggle('off', !on);
      el.querySelector('input').disabled = !on;
      el.querySelector('.co-demo').hidden = !(state && state.demo);
      if (on && !first) first = el;
    });
    if (!cfg) {
      showError(`El pago online no está disponible en este momento. <a href="${esc(waHref(askText()))}" target="_blank" rel="noopener">Compralo por WhatsApp</a>.`, true);
    } else if (!first) {
      showError(`Todavía no hay medios de pago configurados. <a href="${esc(waHref(askText()))}" target="_blank" rel="noopener">Compralo por WhatsApp</a>.`, true);
    }
    const current = $('input[name="method"]:checked');
    if ((!current || current.disabled) && first) first.querySelector('input').checked = true;
    // Al final: los mínimos de cada medio (si el elegido no llega, pasa al otro)
    aplicarMinimos();
    paintMethod();
  }

  function close() {
    if (!root || root.hidden) return;
    root.hidden = true;
    document.documentElement.classList.remove('co-lock');
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    // Al cerrar el cartel del resultado de un pago (tocando afuera o con Esc) se descarta: si no, el próximo
    // "Pagar" no encontraba el formulario y no abría nada
    if (root.querySelector('.co-panel[data-result]')) resetPanel();
  }

  function fillBuyer() {
    const form = $('.co-form');
    // Con la sesión iniciada: los datos de la cuenta (Mi cuenta → Mis datos)
    const c = window.TB_CLIENTE;
    if (c) {
      const d = c.direccion || {};
      const desdeCuenta = { name: c.nombre, email: c.email, phone: c.telefono, dni: c.dni, address: d.address, city: d.city, province: d.province, cp: d.cp };
      for (const [key, v] of Object.entries(desdeCuenta)) if (v && form.elements[key] && !form.elements[key].value) form.elements[key].value = v;
    }
    const saved = store.get('cc:buyer');
    if (!saved) return;
    for (const key of ['name', 'email', 'phone', 'dni', 'address', 'floor', 'city', 'province', 'cp', 'branch']) {
      if (saved[key] && form.elements[key] && !form.elements[key].value) form.elements[key].value = saved[key];
    }
  }

  const askText = () => `¡Hola! Quiero comprar ${lines.map(l => `${l.n > 1 ? `${l.n} × ` : 'el '}${fullName(l.p)}`).join(', ')}${planText() ? ` en ${planText()}` : ` (${money(subtotal())})`}.`;

  function showError(message, isHtml = false) {
    const box = $('.co-error');
    box.hidden = !message;
    if (isHtml) box.innerHTML = message;
    else box.textContent = message;
  }

  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    showError('');
    const noPasa = motivo => track('enviar', { ok: false, motivo });
    if (!form.reportValidity()) {
      const mal = [...form.elements].find(el => el.willValidate && !el.checkValidity());
      return noPasa(mal ? `Falta completar o revisar: ${CAMPOS[mal.name] || mal.name}` : 'Faltan datos');
    }
    const method = selectedMethod();
    if (!method) { noPasa('Falta elegir cómo pagar'); return showError('Elegí cómo querés pagar.'); }
    const f = form.elements;
    const ship = selectedShip();
    if (!ship) { noPasa('Falta elegir la entrega'); return showError('Elegí cómo querés recibir tu compra.'); }
    paso('enviado');
    const payload = {
      version: VERSION,
      productId: product.id,
      items: lines.map(l => ({ id: l.p.id, n: l.n })),
      plan,
      method,
      buyer: { name: f.name.value, email: f.email.value, phone: f.phone.value, dni: f.dni.value },
      // (el piso o depto va pegado a la dirección)
      delivery: { type: ship.id, address: [f.address.value.trim(), f.floor && f.floor.value.trim()].filter(Boolean).join(', '), city: f.city.value, province: f.province.value, cp: f.cp.value, branch: f.branch.value },
      coupon: own ? own.code : couponOk ? f.coupon.value.trim() : '',
      vid: (() => { try { return localStorage.getItem('tb:vid') || ''; } catch { return ''; } })(),
      // Tildó "Usá tus $7.000 de regalo": el servidor crea la cuenta con estos datos y esta contraseña (no se guarda acá)
      ...(conCuentaNueva() ? { cuenta: { clave: f.clave.value } } : {}),
    };
    store.set('cc:buyer', {
      name: f.name.value, email: f.email.value, phone: f.phone.value, dni: f.dni.value,
      address: f.address.value, floor: f.floor ? f.floor.value : '', city: f.city.value, province: f.province.value, cp: f.cp.value, branch: f.branch.value,
    });

    const btn = $('.co-pay');
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    btn.textContent = `Conectando con ${METHODS[method].name}…`;
    try {
      const res = await fetch('/api/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) throw new Error(data.error || 'No pudimos iniciar el pago.');
      track('enviar', { ok: true });
      // La compra para Meta: con el número de pedido, así no se cuenta dos veces. Se espera un momento antes de ir a
      // la pasarela para que el aviso alcance a salir
      if (window.TB_META) {
        meta('Purchase', { ...paraMeta(), value: Number(data.total) || subtotal() }, data.pedido);
        await new Promise(r => setTimeout(r, 400));
      }
      location.href = data.url; // a la pasarela (GO cuotas o Mercado Pago)
    } catch (err) {
      const msg = err instanceof TypeError ? 'No hay conexión con el servidor de pagos.' : err.message;
      noPasa(msg);
      showError(`${esc(msg)} <a href="${esc(waHref(askText()))}" target="_blank" rel="noopener">Comprar por WhatsApp</a>`, true);
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      paintMethod();
    }
  }

  /* ---------- Al volver de la pasarela: ?pago=ok|pendiente|error&pedido=… ---------- */
  async function showResult() {
    const params = new URLSearchParams(location.search);
    const id = params.get('pedido');
    const result = params.get('pago');
    if (!id || !result) return;
    const paymentId = params.get('payment_id') || params.get('collection_id');
    history.replaceState(history.state, '', location.pathname + location.hash); // limpia la dirección

    let info = null;
    try {
      const res = await fetch(`/api/pedidos/${encodeURIComponent(id)}${paymentId ? `?payment_id=${encodeURIComponent(paymentId)}` : ''}`);
      if (res.ok) info = await res.json();
    } catch {}

    const status = info && info.status !== 'created' ? info.status : result === 'ok' ? 'pending' : result === 'pendiente' ? 'pending' : 'rejected';
    const ref = info ? `#${info.ref}` : '';
    const name = info ? info.product : 'tu compra';
    const view = {
      approved: { title: '¡Pago aprobado!', text: `Tu código de compra es ${ref}: guardalo, con él seguís el pedido y lo retirás. Te mandamos el detalle y el comprobante a tu email.` },
      pending: { title: 'Estamos confirmando tu pago', text: `Tu pedido ${ref} del ${name} quedó registrado. Apenas se acredite el pago te escribimos por WhatsApp.` },
      review: { title: 'Estamos confirmando tu pago', text: `Tu pedido ${ref} del ${name} quedó registrado. Lo revisamos y te escribimos por WhatsApp.` },
      rejected: { title: 'El pago no se completó', text: 'No se cobró nada. Podés intentar de nuevo con otro medio de pago o escribirnos y te ayudamos.' },
      error: { title: 'El pago no se completó', text: 'No se cobró nada. Podés intentar de nuevo o escribirnos y te ayudamos.' },
    }[status] || { title: 'Estamos confirmando tu pago', text: 'Te escribimos por WhatsApp apenas se acredite.' };

    if (status === 'approved' && window.Carrito) window.Carrito.vaciar();
    if (!root) build();
    const panel = $('.co-panel');
    const failed = status === 'rejected' || status === 'error';
    const tone = failed ? 'bad' : status === 'approved' ? 'good' : 'wait';
    const wa = waHref(`¡Hola! ${ref ? `Hice el pedido ${ref} ` : 'Hice un pedido '}del ${name} en la web.`);
    const productId = info && CATALOG.find(p => fullName(p) === info.product)?.id;
    panel.dataset.result = status;
    panel.innerHTML = `
      <div class="co-result ${tone}">
        <button class="co-x" type="button" aria-label="Cerrar">${icon.close}</button>
        <span class="co-badge" aria-hidden="true">${icon[tone]}</span>
        <h2 id="co-title">${esc(view.title)}</h2>
        <p>${esc(view.text)}</p>
        ${info && info.demo ? '<p class="co-demo-note">Pago simulado (modo demo): no se cobró nada.</p>' : ''}
        ${status === 'approved' ? `<a class="co-pay" href="/api/pedidos/${encodeURIComponent(id)}/comprobante.pdf" target="_blank" rel="noopener">Descargar el comprobante (PDF)</a>` : ''}
        ${info ? `<a class="co-again co-track" href="/seguimiento?${esc(new URLSearchParams({ pedido: info.ref, email: (store.get('cc:buyer') || {}).email || '' }))}">Seguí tu pedido</a>` : ''}
        <a class="${status === 'approved' ? 'co-again' : 'co-pay'}" href="${esc(wa)}" target="_blank" rel="noopener">Escribinos por WhatsApp</a>
        ${failed && (productId || (window.Carrito && window.Carrito.contar())) ? `<button class="co-again" type="button" data-id="${productId || ''}" data-plan="${info ? info.plan : 1}">Intentar de nuevo</button>` : ''}
        <button class="co-back" type="button">Seguir mirando</button>
      </div>`;
    panel.querySelectorAll('.co-x, .co-back').forEach(b => b.addEventListener('click', () => { close(); resetPanel(); }));
    const again = panel.querySelector('.co-again');
    if (again) again.addEventListener('click', () => { resetPanel(); if (window.Carrito && window.Carrito.contar()) carrito(); else open(again.dataset.id, Number(again.dataset.plan)); });
    root.hidden = false;
    document.documentElement.classList.add('co-lock');
  }

  // Después de mostrar un resultado, el formulario se vuelve a armar de cero
  function resetPanel() {
    if (!root) return;
    root.remove();
    root = null;
  }

  window.Checkout = { open, carrito, close };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', showResult);
  else showResult();
})();
