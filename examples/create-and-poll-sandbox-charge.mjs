// Crea un cobro QR en el Sandbox y espera el pago.
//
//   KAIA_PAY_API_KEY=pbk_test_… node examples/create-and-poll-sandbox-charge.mjs [--pay] [monto]
//
// Con --pay simula el pago. Sin --pay, abra la página del QR y pulse «Simular pago».
import { KaiaPayClient, KaiaPayError } from 'kaia-pay-sdk';

const POLL_MS = 3_000;
const MAX_WAIT_MS = 3 * 60_000;
const FINAL = new Set(['paid', 'paid_late', 'cancelled', 'expired', 'failed']);

const args = process.argv.slice(2);
const pay = args.includes('--pay');
const amount = Number(args.find((a) => a !== '--pay') ?? 25);

const apiKey = process.env.KAIA_PAY_API_KEY ?? '';
if (!apiKey.startsWith('pbk_test_')) {
  console.error('Defina KAIA_PAY_API_KEY con una key del Sandbox (pbk_test_…).');
  console.error('Se obtiene gratis en https://sandbox.pay.kaialatam.com/sandbox/signup');
  process.exit(1);
}

// KAIA_PAY_BASE_URL es opcional: con una key pbk_test_ el SDK ya usa el Sandbox.
const kaia = new KaiaPayClient({ apiKey, baseUrl: process.env.KAIA_PAY_BASE_URL });

try {
  const charge = await kaia.createCharge({ amount, description: 'Ejemplo del SDK' });
  console.log(`Cobro ${charge.chargeId} (${charge.reference})`);
  console.log(`Monto:  Bs ${charge.amount}`);
  console.log(`Estado: ${charge.status}`);
  console.log(`QR:     ${charge.qr_page_url}`);
  console.log(`Vence:  ${charge.expiresAt}`);

  if (pay) {
    await kaia.sandboxSimulatePayment(charge.chargeId, { payerName: 'Juan Pérez' });
    console.log('\nPago simulado.');
  } else {
    console.log('\nAbra el enlace y pulse «Simular pago».');
  }

  const deadline = Date.now() + MAX_WAIT_MS;
  let payment = await kaia.getPaymentStatus({ chargeId: charge.chargeId });
  while (!FINAL.has(payment.status) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    payment = await kaia.getPaymentStatus({ chargeId: charge.chargeId });
  }

  if (payment.paid) console.log(`Pagado: ${payment.paidAt}`);
  else if (FINAL.has(payment.status)) console.log(`Terminó sin pago: ${payment.status}`);
  else console.log(`Sigue pendiente (${payment.status}). El QR vale hasta que vence.`);
} catch (e) {
  if (!(e instanceof KaiaPayError)) throw e;
  console.error(`Error ${e.code} (HTTP ${e.status}): ${e.message}`);
  if (e.details) console.error(JSON.stringify(e.details, null, 2));
  process.exitCode = 1;
}
