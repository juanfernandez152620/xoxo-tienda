# Cambios

Qué trae cada versión del código de la tienda. El número está en el archivo `VERSION`.
Los cambios que se hacen desde el panel (*Versiones*) no van acá: quedan en su propia lista, en `/admin/versiones/`.

## 1.0.0 · 18/12/2026

Primera versión para entregar.

- **Versiones** (`/admin/versiones/`):
  - Cambiar la tienda con el JSON de una IA: diseño, textos, productos, precios, stock y funciones nuevas.
  - Editar o reemplazar cualquier archivo.
  - Volver a cualquier versión anterior, o a la original.
  - Bajar todo el código en un ZIP.
  - Si un cambio no deja arrancar la tienda, vuelve sola a como estaba.
- **Guía para la IA**: se baja del panel con los productos y los archivos de esta tienda. Sola, o junto con el código de las partes elegidas.
- **Reportes** (`/admin` → Reportes): para Excel, con período. También se bajan todos juntos en un ZIP.
  - Ventas por pedido, por producto, por día y por mes.
  - Stock y sus movimientos.
  - Compradores y clientes con cuenta.
  - Carritos abandonados.
  - Códigos de descuento.
  - Visitas por diseño.
- **Píxel de Meta**: el número se carga en `/admin` → Tienda y textos (vacío = sin píxel).
- **Arranque nuevo**: `node servidor.js` ahora arranca y vigila la tienda (`tienda.js`), que antes era el mismo archivo.

Lo que ya tenía la tienda:
- Los diseños Historia, Minimalista, Red social y Profesional.
- La página de un producto para anuncios.
- El carrito y el pago con Mercado Pago y GO cuotas.
- Las cuentas de clientes, con email o Google.
- El seguimiento de pedidos y los correos.
- El stock y los códigos de descuento.
- El descuento flash y el regalo de bienvenida.
- El panel de vendedores (`/administracion`).
- Las estadísticas y el registro de visitas.
