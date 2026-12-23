// Receptor de webhooks con Express. Fragmento para copiar en su proyecto:
//
//   npm install express github:carlos-olivera/kaia-pay-mcp
import express from 'express';
import { KaiaPayWebhookError, parseAndVerifyWebhook } from 'kaia-pay-sdk';

const secret = process.env.KAIA_PAY_WEBHOOK_SECRET;
if (!secret) throw new Error('Defina KAIA_PAY_WEBHOOK_SECRET (whsec_…)');

const app = express();

// express.raw entrega el cuerpo sin tocar, como Buffer. Registre esta ruta ANTES de app.use(express.json()):
// si el JSON ya fue interpretado, la firma no se puede verificar.
app.post('/webhooks/kaia', express.raw({ type: 'application/json' }), (req, res) => {
  let event;
  try {
    event = parseAndVerifyWebhook({ secret, headers: req.headers, rawBody: req.body });
  } catch (e) {
    if (!(e instanceof KaiaPayWebhookError)) throw e;
    res.status(400).json({ error: e.code });
    return;
  }

  // Responda pronto y procese después. El mismo evento puede repetirse: guarde event.id.
  res.sendStatus(200);

  if (event.type === 'charge.paid') {
    console.log(`Pagado: ${event.data.chargeId}, Bs ${event.data.amount}`);
  }
});

app.use(express.json());

app.listen(3000);
