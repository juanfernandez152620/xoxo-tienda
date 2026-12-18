# Manual de la tienda

Para el dueño de la tienda.

## Dónde está cada cosa

| Dirección | Para qué |
|---|---|
| `/admin/` | El panel del dueño: pedidos, productos, stock, clientes, textos, estadísticas, reportes y copias |
| `/admin/versiones/` | Cambiar la tienda con una IA, editar archivos y volver atrás |
| `/administracion/` | El panel de los vendedores (ven menos cosas) |

## Cambiar la tienda con una IA

1. Entrá a `/admin/versiones/`.
2. Tocá **Copiar la guía** y pegala en la IA que uses: ChatGPT, Claude, Gemini u otra.
3. Contale qué querés.
   - Ejemplos: "agregá estos 3 productos con estas fotos", "subí 10% todos los precios de audio", "poné el botón de comprar en verde".
4. La IA te contesta con un JSON. Copiá toda la respuesta y pegala en **Pegá lo que te respondió**.
5. Si el cambio nombra fotos (`adjunto:foto.jpg`), elegilas con el botón.
6. Tocá **Revisar el cambio**.
   - El panel te muestra qué va a cambiar.
   - Si hay errores, pasáselos a la IA para que lo corrija.
7. Tocá **Aplicar el cambio**. Listo: ya se ve en la tienda.

Para cambios de diseño o funciones nuevas, bajá la **guía con el código** de las partes que se van a cambiar: así la IA ve cómo está hecho.

## Volver atrás

En **Versiones** está cada cambio, el más nuevo arriba.

- **Ver qué cambió**: lo que se agregó en verde y lo que se sacó en rojo.
- **Deshacer este cambio**: vuelve al anterior.
- **Volver a esta versión**: la tienda queda como en ese momento.
- **Volver a la original**: como estaba antes del primer cambio.

Volver atrás también queda guardado como una versión, así que siempre se puede deshacer.

Los pedidos, clientes, estadísticas y el stock **nunca** vuelven atrás.

Si un cambio rompe el servidor, la tienda no arranca y en 30 segundos vuelve sola a como estaba. La página de Versiones sigue andando aunque la tienda esté rota.

## Editar a mano

En **Archivos** podés abrir cualquier archivo de la tienda para verlo, editarlo, descargarlo o reemplazarlo (por ejemplo, una foto). Cada cambio guardado queda como una versión.

Los archivos con candado (🔒) no se cambian desde el panel: son los que permiten volver atrás.

## Reportes

En `/admin` → **Reportes** elegís el período y bajás cada reporte en Excel, o todos juntos en un ZIP:

- ventas por pedido, por producto, por día y por mes;
- stock y movimientos de stock;
- compradores y clientes con cuenta;
- carritos abandonados;
- códigos de descuento;
- visitas por diseño.

## Copias

- **El código**: `/admin/versiones/` → Copia del código. Es un ZIP con todos los archivos.
- **El contenido** (productos y textos): `/admin` → Copias. Se guardan las últimas 100 versiones solas.
- **Los datos** (pedidos, clientes, estadísticas, stock) están en la carpeta de datos del servidor (`DATOS`). Conviene copiarla entera de vez en cuando.

## Claves y ajustes

Las claves de Mercado Pago, GO cuotas, el correo y Google van en el archivo `.env` del servidor (ver `.env.example`). No están en el código, ni en los ZIP, ni en el panel. Si cambian, se cambian en ese archivo y se reinicia la tienda.

El píxel de Meta se carga en `/admin` → Tienda y textos.

## Si algo no anda

1. Entrá a `/admin/versiones/` → **Versiones** y deshacé el último cambio.
2. Si no alcanza, tocá **Volver a esta versión** en una versión de cuando andaba bien.
3. Si ni siquiera abre `/admin/versiones/`, hay que reiniciar el servidor (`node servidor.js`) o pedirle ayuda a un programador con el ZIP del código.

## Para el programador

- Se arranca con `node servidor.js` (Node 20 o más nuevo, `npm ci`). Ver `LEEME.md`.
- `servidor.js` es el arranque: vigila la tienda (`tienda.js`), atiende `/admin/versiones/` y vuelve atrás solo.
- El motor de versiones está en `nucleo/versiones.js`. Guarda todo en `DATOS/versiones/`.
- La guía para la IA sale de `nucleo/guia-ia.md`, con los datos de la tienda.
- **Publicar desde GitHub pisa los cambios hechos desde el panel.** Si se usa GitHub, primero hay que pasar esos cambios al repositorio: cada versión se baja como JSON.
