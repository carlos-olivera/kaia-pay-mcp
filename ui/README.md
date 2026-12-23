# Vista MCP App — QR de cobro

Archivo único: `qr-charge.html`.

El host (Claude) lo carga en un iframe aislado cuando el servidor MCP publica este HTML como recurso `ui://`. Este repositorio no ejecuta el servidor de pagos: el MCP de producción atiende en `https://mcp.pay.kaialatam.com/mcp`.

## Contrato que la vista espera

La vista lee el resultado de `create_qr_charge` o `get_qr_image`:

- Monto, moneda y glosa: `structuredContent.data.amount`, `.currency`, `.description`.
- Estado: `.status`, `.paid`, `.qrState`, `.qrPayable`.
- Imagen: el bloque `content[]` con `type: "image"` y `mimeType: "image/png"`, o `data.qr.imagePngBase64`. Solo se dibuja si el base64 es un PNG (`iVBORw0KGgo`).
- Enlaces: `qr_image_url` y `qr_page_url` se muestran tal cual, y solo si empiezan por `https://`. La vista no los reescribe ni los arma.

Hasta que el comercio pulsa **Mostrar QR al cliente**, el QR permanece oculto. Esa pulsación es la confirmación de “ya se puede mostrar al cliente”. Las herramientas siguen respondiendo con texto e imagen para un host sin UI.

`get_payment_status` (botón Actualizar estado, y un sondeo corto después de confirmar) solo cambia la insignia de estado. No crea otro cobro.

## Cómo la publica el servidor

El MCP de Kaia-Pay ya registra la vista como recurso MCP App y la enlaza a las herramientas de QR:

- URI: `ui://kaia-pay/qr-charge-<versión>`. La versión cambia con el HTML, porque hay hosts que lo guardan en caché por URI. `ui://kaia-pay/qr-charge` sigue como alias.
- MIME: `text/html;profile=mcp-app`
- Herramientas: `create_qr_charge` y `get_qr_image`, con `_meta.ui.resourceUri` apuntando a esa URI.
- `ui.domain` para Claude: los primeros 32 caracteres hex del SHA-256 del URL del servidor. Para `https://mcp.pay.kaialatam.com/mcp` es `d23d479b72d108b029ecf864bf944223.claudemcpcontent.com`.
- CSP: la vista no carga scripts ni imágenes de otra red. No hace falta `resourceDomains`. La imagen del QR va en `data:`.

Si el host no dibuja vistas, las herramientas responden igual con texto e imagen. El plugin no reimplementa el cobro.

## Probar la vista sola

Abra `qr-charge.html` en el navegador (nivel superior, sin iframe). Carga un cobro de prueba, no un QR de pago. El botón de confirmar revela la imagen; **Simular pago** cambia la insignia a Pagado.

## Origen de esta copia

`qr-charge.html` se genera desde la plantilla del servidor de Kaia-Pay, sin el correo de soporte. No la edite a mano: se regenera desde el servidor. Es una copia de referencia y va por detrás de la vista que sirve producción: solo dibuja el cobro si `amount` llega como número, mientras que el MCP lo envía como texto decimal (`"85.00"`), que la vista del servidor sí lee.
