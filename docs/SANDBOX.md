# Primeros pasos en el Sandbox

El Sandbox usa la misma API y las mismas herramientas que producción, con un proveedor de pagos simulado. No se mueve dinero real. El registro es libre; una cuenta del Sandbox no da acceso a producción, que es por invitación.

| | |
|---|---|
| Registro | <https://sandbox.pay.kaialatam.com/sandbox/signup> |
| MCP | `https://sandbox.pay.kaialatam.com/mcp` |
| API REST | `https://sandbox.pay.kaialatam.com` |
| API key | `pbk_test_…` |

Por defecto, cada comercio puede crear hasta 100 QR por día, y la cuenta se borra tras 30 días sin actividad.

## 1. Cree su cuenta

1. Abra <https://sandbox.pay.kaialatam.com/sandbox/signup> y escriba su correo y un nombre de comercio de prueba.
2. Ingrese el código de 6 dígitos que le llega por correo.
3. Guarde la key `pbk_test_…`. **Se muestra una sola vez.**

El mismo correo le sirve para entrar al MCP con OAuth, sin la API key.

## 2. Conecte Claude u otro cliente MCP

En Claude, abra **Customize → Connectors → Add custom connector** y pegue:

```text
https://sandbox.pay.kaialatam.com/mcp
```

Inicie sesión con el correo con el que se registró y autorice los permisos. En Claude Code:

```bash
claude mcp add --transport http kaia-pay-sandbox https://sandbox.pay.kaialatam.com/mcp
```

Después use `/mcp` para iniciar sesión.

El plugin de este repositorio apunta a producción. Para probar, agregue el conector del Sandbox aparte.

## 3. Cree un cobro y simule qué pasa después

Pídale a Claude, por ejemplo: *«Cobra Bs 25 por un café»*. Sin otra indicación, el QR vence a los 15 minutos. Después puede simular el resultado de tres maneras.

**Desde el chat**, con herramientas que solo existen en el Sandbox:

| Herramienta | Qué simula | Resultado |
|---|---|---|
| `sandbox_simulate_payment` | Alguien paga el QR | El cobro pasa a `paid` y sale `charge.paid`. Con un `amountCents` distinto, el cobro queda sin pagar |
| `sandbox_simulate_expiry` | El QR se cierra sin pago | El cobro pasa a `expired` y salen `charge.expired` y `charge.failed` |
| `sandbox_simulate_settlement` | El abono de los cobros de un día | Se ve en `get_latest_settlement` y sale `settlement.confirmed` o `settlement.rejected` |

`sandbox_simulate_settlement` usa los cobros de ayer. Para abonar los que pagó hoy, envíe la fecha de hoy en `date`.

**Desde la página del QR** (`qr_page_url`, en `/q/…`), con los botones **Simular pago** y **Simular vencimiento**.

**Por REST**, con los endpoints `/v1/test/*`, que en producción no existen:

```bash
export KAIA_PAY_API_KEY=pbk_test_TU_KEY
SB=https://sandbox.pay.kaialatam.com

# Crear el cobro (Idempotency-Key es obligatoria)
curl -sS -X POST "$SB/v1/charges" \
  -H "Authorization: Bearer $KAIA_PAY_API_KEY" \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: cafe-0001' \
  -d '{"amount": 25, "description": "Café"}'

# Pagarlo (reemplace ch_XXXX por el chargeId de la respuesta)
curl -sS -X POST "$SB/v1/test/charges/ch_XXXX/pay" \
  -H "Authorization: Bearer $KAIA_PAY_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"payerName": "Juan Pérez"}'

# Consultar el estado
curl -sS "$SB/v1/payments/status?chargeId=ch_XXXX" \
  -H "Authorization: Bearer $KAIA_PAY_API_KEY"
```

| Endpoint | Cuerpo |
|---|---|
| `POST /v1/test/charges/{chargeId}/pay` | `{amountCents?, payerName?, payerDocument?}` |
| `POST /v1/test/charges/{chargeId}/fail` | `{as: "rejected" \| "blocked"}` |
| `POST /v1/test/settlements` | `{date?, status: "Confirmed" \| "Rejected" \| "pending"}` |
| `POST /v1/test/webhook-sink` | `{configureWebhook?, events?}` |

Con el SDK, los dos primeros son `sandboxSimulatePayment` y `sandboxSimulateFailure`. El ejemplo [`create-and-poll-sandbox-charge.mjs`](../examples/create-and-poll-sandbox-charge.mjs) hace el recorrido completo.

## 4. Pruebe los webhooks

El webhook necesita una URL https pública. Si todavía no tiene una, el Sandbox le presta un receptor de prueba.

1. Cree el receptor. Queda configurado como su webhook, **en reemplazo del que tuviera**, y recibe todos los eventos:

   ```bash
   curl -sS -X POST "$SB/v1/test/webhook-sink" -H "Authorization: Bearer $KAIA_PAY_API_KEY"
   ```

   Guarde `data.token` y `data.webhook.secret` (`whsec_…`, se muestra una sola vez).

2. Cree un cobro y páguelo, como en el paso 3.

3. Lea lo que llegó y verifique cada firma. En la raíz de este repositorio, después de `npm install`, guarde esto como `verificar.mjs`:

   ```js
   import { verifyWebhookSignature } from 'kaia-pay-sdk';

   const { KAIA_PAY_API_KEY, KAIA_PAY_WEBHOOK_SECRET, SINK_TOKEN } = process.env;
   const res = await fetch(`https://sandbox.pay.kaialatam.com/v1/test/webhook-sink/${SINK_TOKEN}`, {
     headers: { authorization: `Bearer ${KAIA_PAY_API_KEY}` },
   });
   const { data } = await res.json();

   for (const request of data.requests) {
     const valid = verifyWebhookSignature({
       secret: KAIA_PAY_WEBHOOK_SECRET,
       header: request.headers['x-paybo-signature'],
       rawBody: request.body,
       // Se compara con la hora de llegada, porque aquí leemos entregas ya recibidas.
       nowSec: Math.floor(Date.parse(request.receivedAt) / 1000),
     });
     console.log(valid ? 'válida  ' : 'INVÁLIDA', request.headers['x-paybo-event-type']);
   }
   ```

   ```bash
   KAIA_PAY_WEBHOOK_SECRET=whsec_… SINK_TOKEN=… node verificar.mjs
   ```

4. Cuando tenga su servidor, configure su URL con `PUT /v1/webhook` (o `configureWebhook` en el SDK) y envíe un evento `webhook.test` con `POST /v1/webhook/test`. Hay servidores listos en [`examples/`](../examples/README.md).

La cabecera es `X-PayBo-Signature: t=<unix>,v1=<hex>`. El HMAC-SHA256 se calcula sobre `<t>.<cuerpo crudo>`: verifique antes de interpretar el JSON. En su servidor no pase `nowSec`, para que se rechacen las entregas de hace más de 5 minutos.

Responda 2xx en menos de 10 segundos. Con otro código, Kaia-Pay reintenta durante 24 horas, así que un evento puede llegar más de una vez: descarte los repetidos por `event.id`.

## Pasar a producción

Escriba a carlos.olivera@kaialatam.com para pedir una invitación. Con la key `pbk_live_…`, el SDK usa `https://api.pay.kaialatam.com` sin más cambios. El webhook se configura de nuevo, porque cada entorno tiene su propio secreto.
