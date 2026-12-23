// Receptor de webhooks con node:http, sin dependencias.
//
//   KAIA_PAY_WEBHOOK_SECRET=whsec_… node examples/webhook-server-node.mjs
import { createServer } from 'node:http';
import { KaiaPayWebhookError, parseAndVerifyWebhook } from 'kaia-pay-sdk';

const secret = process.env.KAIA_PAY_WEBHOOK_SECRET;
if (!secret) {
  console.error('Defina KAIA_PAY_WEBHOOK_SECRET (whsec_…).');
  process.exit(1);
}
const port = Number(process.env.PORT ?? 3000);
const MAX_BODY_BYTES = 1024 * 1024;

// En producción guarde los ids en su base de datos: esta memoria se pierde al reiniciar.
const seen = new Set();

function handleEvent(event) {
  switch (event.type) {
    case 'charge.paid':
      console.log(`Pagado: ${event.data.chargeId}, Bs ${event.data.amount}`);
      break;
    case 'charge.expired':
    case 'charge.failed':
      console.log(`Sin pago: ${event.data.chargeId} (${event.type})`);
      break;
    default:
      console.log(`${event.type}: ${event.summary}`);
  }
}

/** Los bytes exactos que llegaron: la firma se calcula sobre ellos. Null si el cuerpo es muy grande. */
async function readRawBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const server = createServer(async (req, res) => {
  const reply = (status) => res.writeHead(status, { connection: 'close' }).end();
  try {
    if (req.method !== 'POST' || req.url !== '/webhooks/kaia') return reply(404);
    const rawBody = await readRawBody(req);
    if (!rawBody) return reply(413);

    const event = parseAndVerifyWebhook({ secret, headers: req.headers, rawBody });
    // Responda pronto (menos de 10 s) y deje el trabajo pesado para después.
    reply(200);
    if (seen.has(event.id)) return;
    seen.add(event.id);
    handleEvent(event);
  } catch (e) {
    if (e instanceof KaiaPayWebhookError) {
      console.warn(`Webhook rechazado: ${e.code}`);
      return reply(400);
    }
    console.error(e);
    if (!res.headersSent) reply(500);
  }
});

server.listen(port, () => console.log(`Escuchando en http://localhost:${port}/webhooks/kaia`));
