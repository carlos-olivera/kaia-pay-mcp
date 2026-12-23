# Ejemplos

Necesita Node 20 o superior y una key del Sandbox (`pbk_test_…`), que se obtiene gratis en <https://sandbox.pay.kaialatam.com/sandbox/signup>. La guía completa está en [`docs/SANDBOX.md`](../docs/SANDBOX.md).

Desde la raíz del repositorio, prepare el SDK una vez:

```bash
npm install
export KAIA_PAY_API_KEY=pbk_test_TU_KEY
```

No guarde keys ni secretos en el código.

## Crear un cobro y esperar el pago

```bash
node examples/create-and-poll-sandbox-charge.mjs --pay      # simula el pago
node examples/create-and-poll-sandbox-charge.mjs 12.50      # otro monto; pague desde la página del QR
```

Solo acepta keys del Sandbox.

## Recibir webhooks con Node

```bash
KAIA_PAY_WEBHOOK_SECRET=whsec_prueba node examples/webhook-server-node.mjs
```

Para probarlo sin salir de su máquina, firme un evento con el mismo secreto en otra terminal:

```bash
node --input-type=module -e "
import { signWebhookPayload } from 'kaia-pay-sdk';
const body = JSON.stringify({ id: 'evt_local', type: 'charge.paid', data: { chargeId: 'ch_local', amount: '25.00' } });
const signature = signWebhookPayload('whsec_prueba', Math.floor(Date.now() / 1000), body);
const res = await fetch('http://localhost:3000/webhooks/kaia', { method: 'POST', body, headers: { 'Content-Type': 'application/json', 'X-PayBo-Signature': signature } });
console.log(res.status);
"
```

Responde 200 y el servidor muestra el pago. Con otro secreto responde 400.

Para recibir eventos reales del Sandbox, exponga el puerto con una URL https pública (por ejemplo, con un túnel), configúrela con `PUT /v1/webhook` y use el `whsec_…` de esa respuesta.

## Recibir webhooks con Express

[`webhook-express-snippet.ts`](webhook-express-snippet.ts) es un fragmento para copiar en su proyecto. Lo importante es usar `express.raw({ type: 'application/json' })` en esa ruta, antes de `express.json()`.
