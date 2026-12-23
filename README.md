# Kaia-Pay

Cobros QR para agentes de IA, en bolivianos, para comercios de Bolivia. El comercio dice el monto y la glosa y los confirma; Kaia-Pay emite el QR; la persona que paga lo aprueba en su banca al escanearlo.

Agentic QR payments for merchants in Bolivia, with a human confirming every charge. This repository holds the public parts of Kaia-Pay: the Claude plugin, the OpenAPI spec, a small TypeScript SDK and examples.

- **Producción:** acceso por invitación.
- **Sandbox:** registro libre y sin dinero real, en <https://sandbox.pay.kaialatam.com/sandbox/signup>. Empiece por [`docs/SANDBOX.md`](docs/SANDBOX.md).

## Qué hay en este repositorio

| Parte | Dónde | Para qué |
|---|---|---|
| Plugin de Claude | `.claude-plugin/`, `.mcp.json`, `skills/`, `commands/` | Cobrar, reenviar un QR y ver ventas desde Claude |
| Vista MCP App | [`ui/`](ui/README.md) | El QR del cobro dentro del chat |
| Guía del Sandbox | [`docs/SANDBOX.md`](docs/SANDBOX.md) | Primer cobro de prueba, de punta a punta |
| Especificación OpenAPI | [`openapi/openapi-v1.yaml`](openapi/openapi-v1.yaml) | Contrato de la API REST `/v1` y de los webhooks |
| SDK de TypeScript | [`sdk/`](sdk/src/index.ts) | Cliente REST y verificación de la firma de los webhooks |
| Ejemplos | [`examples/`](examples/README.md) | Crear un cobro y recibir webhooks |

El servidor de pagos no está en este repositorio. Aquí no se reimplementa el cobro ni la liquidación.

## Entornos

| | Producción | Sandbox |
|---|---|---|
| Acceso | Por invitación | Registro libre |
| MCP | `https://mcp.pay.kaialatam.com/mcp` | `https://sandbox.pay.kaialatam.com/mcp` |
| API REST | `https://api.pay.kaialatam.com` | `https://sandbox.pay.kaialatam.com` |
| API key | `pbk_live_…` | `pbk_test_…` |
| Dinero | Real | Simulado |

Una key de un entorno no sirve en el otro (responde 401).

## Conectar un agente

Hay dos formas, y las dos hablan con el mismo servidor.

### Conector personalizado

En Claude, abra **Customize → Connectors → Add custom connector** y pegue la URL:

```text
https://mcp.pay.kaialatam.com/mcp
```

El acceso es OAuth: inicie sesión con el correo del comercio invitado, después de completar el enlace de conexión que recibió. Los scopes son `kp:read` y `kp:charge`. Los metadatos públicos del recurso están en `https://mcp.pay.kaialatam.com/.well-known/oauth-protected-resource`. No pegue claves en el chat ni en este repositorio.

Para probar sin invitación, use la URL del Sandbox.

### Plugin de Claude

El plugin agrega las skills y los comandos `/kaia-pay:cobrar`, `/kaia-pay:reenviar-qr`, `/kaia-pay:ventas-hoy` y `/kaia-pay:qr-vencidos`. En Claude, abra **Customize → Plugins**, instale Kaia-Pay y conecte el servidor en la pestaña Connectors del plugin.

Para probarlo con Claude Code, desde la carpeta que contiene este repositorio: `claude --plugin-dir ./kaia-pay-mcp`.

## Qué puede hacer el comercio

- **Cobrar.** Monto en Bs y glosa. `create_qr_charge` emite el QR y `get_payment_status` dice si ya se pagó. Si el comercio dice que ya le pagaron y el estado sigue pendiente, `refresh_charge_status` lo vuelve a consultar.
- **Reenviar un QR.** `get_qr_image`, con `chargeId` o `reference`.
- **Ventas de hoy.** `get_daily_digest` y, para el cierre, `cash_close`.
- **QR vencidos.** `expiredUnpaid` del resumen, o `list_transactions` con `status` `expired`. Un QR vencido no se reabre.
- **Última dispersión.** `get_latest_settlement` muestra el último abono informado por el procesador de pagos QR: periodo, monto cobrado, comisión, neto y estado. Kaia-Pay solo informa; quien abona es el procesador.

`amount` es un monto libre en BOB y tiene que coincidir con lo que dijo el comercio. En v1 no hay carrito ni catálogo de productos. La imagen y los enlaces del QR se copian de la respuesta de la herramienta; el agente no los inventa ni los reescribe.

## Qué ve cada cliente

El servidor usa solo lo que declara cada cliente. Las herramientas funcionan en todos.

| Capacidad | Claude (web y Desktop, con MCP 2026-07-28) | ChatGPT, Cursor, Grok Bot, Claude Code y versiones anteriores de Claude |
|---|---|---|
| Confirmar un cobro | En el chat o con la vista QR; en un formulario si el cliente lo muestra | En el chat, antes de crear el cobro |
| Anular un cobro | Formulario de confirmación | Se confirma en el chat; el servidor puede pedir una segunda llamada con `confirm: true` |
| Esperar el pago o la dispersión | Tarea en segundo plano (`await_charge_payment`, `await_settlement`) | `await_charge_payment` espera hasta 25 s y, si sigue pendiente, responde `pending`; `await_settlement` responde el estado actual |
| Skills | Las sirve el propio servidor | Las de este repositorio, en los clientes que admiten plugins o skills |
| QR | Vista `ui://kaia-pay/qr-charge` | Imagen y enlaces en la respuesta |

Las capacidades de la primera columna dependen de que el servidor tenga activo el protocolo 2026-07-28 y de que el cliente las declare. ChatGPT Plus, por ahora, solo consulta: para cobrar use Claude.

## API REST y SDK

La API `/v1` sirve para integrar cobros QR en su backend. El contrato completo está en [`openapi/openapi-v1.yaml`](openapi/openapi-v1.yaml) y la documentación en <https://pay.kaialatam.com/docs/rest.html>.

El SDK no tiene dependencias en ejecución y requiere Node 20 o superior. Se instala desde GitHub, porque no está publicado en npm:

```bash
npm install github:carlos-olivera/kaia-pay-mcp
```

```ts
import { KaiaPayClient, KaiaPayError } from 'kaia-pay-sdk';

// pbk_test_… usa el Sandbox; cualquier otra key, producción.
const kaia = new KaiaPayClient({ apiKey: process.env.KAIA_PAY_API_KEY! });

try {
  const charge = await kaia.createCharge(
    { amount: 85, description: 'Almuerzo mesa 4', externalReference: 'pedido-4711' },
    { idempotencyKey: 'pedido-4711-cobro' },
  );
  console.log(charge.chargeId, charge.qr_page_url);
} catch (e) {
  if (e instanceof KaiaPayError) console.error(e.status, e.code, e.message, e.details);
  else throw e;
}
```

**Idempotencia.** Crear y anular un cobro exigen `Idempotency-Key`. Si no pasa `idempotencyKey`, el SDK genera un UUID, así que cada llamada es una operación nueva. El SDK no reintenta solo. Tras un `TIMEOUT` o un 5xx el cobro pudo haberse creado: reintente con la misma clave, que también está en `error.idempotencyKey`.

### Verificar webhooks

Cada entrega lleva `X-PayBo-Signature: t=<unix>,v1=<hex>`, un HMAC-SHA256 de `<t>.<cuerpo crudo>` con su secreto `whsec_…`. `parseAndVerifyWebhook` revisa la firma en tiempo constante, rechaza las que se alejan más de 5 minutos de su reloj y devuelve el evento:

```ts
import { KaiaPayWebhookError, parseAndVerifyWebhook } from 'kaia-pay-sdk';

const event = parseAndVerifyWebhook({
  secret: process.env.KAIA_PAY_WEBHOOK_SECRET!,
  headers: req.headers,
  rawBody, // el cuerpo tal como llegó, antes de JSON.parse
});
if (event.type === 'charge.paid') console.log(event.data.chargeId);
```

Si la solicitud no es válida lanza `KaiaPayWebhookError`; responda 400. Durante las 24 horas posteriores a rotar el secreto llegan dos firmas `v1`, y basta con que una coincida. Un mismo evento puede llegar más de una vez: descarte los repetidos por `event.id`. Hay servidores completos en [`examples/`](examples/README.md).

## Security model

- `merchant_id` sale del token de OAuth en el servidor. Las herramientas no reciben ese id como parámetro.
- La cuenta de liquidación queda fijada en el servidor para ese comercio. Ningún parámetro elige una cuenta de destino.
- El comercio confirma el monto y la glosa. Quien paga confirma aparte, al escanear el QR en su app bancaria.
- Los topes por cobro y por periodo los aplica el servidor.
- El conector personalizado y el plugin usan el mismo servidor: `https://mcp.pay.kaialatam.com/mcp`.
- OAuth expone `kp:read` y `kp:charge`. No hay herramientas de reembolso en ese camino.
- Los enlaces del QR equivalen al QR: quien los tenga puede pagar mientras siga vigente.
- La API key y el secreto del webhook van solo en su backend, nunca en el navegador, en el chat ni en el repositorio.

Para reportar una vulnerabilidad, escriba a carlos.olivera@kaialatam.com en lugar de abrir un issue público.

## Desarrollo

```bash
npm install        # también compila el SDK en sdk/dist
npm run typecheck
npm test           # requiere Node 22.18 o superior
npm run check      # revisa el plugin, las URLs y que no haya textos internos
```

## Datos y términos

El plugin no guarda comercios ni pagos. Claude envía el monto, la glosa y los identificadores del cobro al MCP de Kaia-Pay y recibe el estado, los totales y el QR. Vea [`PRIVACY.md`](PRIVACY.md) y [`TERMS.md`](TERMS.md).

Kaia-Pay es operado a título personal por Carlos Alberto Olivera Terrazas. ValidMe LLC solo publica el plugin en el Claude Directory.

El código de este repositorio tiene licencia [MIT](LICENSE). Los logos están en `brand/`.
