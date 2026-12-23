import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { inspect } from 'node:util';
import { KaiaPayClient, KaiaPayError, type KaiaPayClientOptions } from '../sdk/dist/index.js';

interface Call {
  method: string;
  url: string;
  path: string;
  headers: Headers;
  body: unknown;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Client whose fetch records each call and answers with `reply`. */
function mock(
  reply: { status?: number; body?: unknown; text?: string; headers?: Record<string, string> } = {},
  options: Partial<KaiaPayClientOptions> = {},
) {
  const calls: Call[] = [];
  const fetchMock: typeof fetch = async (input, init) => {
    const url = String(input);
    calls.push({
      method: init?.method ?? 'GET',
      url,
      path: url.replace(/^https:\/\/[^/]+/, ''),
      headers: new Headers(init?.headers),
      body: init?.body === undefined ? undefined : JSON.parse(String(init.body)),
    });
    return new Response(reply.text ?? JSON.stringify(reply.body ?? { ok: true, data: { mocked: true } }), {
      status: reply.status ?? 200,
      headers: reply.headers ?? {},
    });
  };
  const client = new KaiaPayClient({ apiKey: 'pbk_test_key', fetch: fetchMock, ...options });
  return { client, calls, last: () => calls.at(-1)! };
}

async function rejection(promise: Promise<unknown>): Promise<KaiaPayError> {
  const e = await promise.then(
    () => assert.fail('expected a rejection'),
    (error: unknown) => error,
  );
  assert.ok(e instanceof KaiaPayError, String(e));
  return e;
}

test('picks the base URL from the key prefix, unless overridden', async () => {
  const urlFor = async (options: Partial<KaiaPayClientOptions>) => {
    const { client, last } = mock({}, options);
    await client.getLimits();
    return last().url;
  };
  assert.equal(await urlFor({ apiKey: 'pbk_test_key' }), 'https://sandbox.pay.kaialatam.com/v1/limits');
  assert.equal(await urlFor({ apiKey: 'pbk_live_key' }), 'https://api.pay.kaialatam.com/v1/limits');
  assert.equal(await urlFor({ baseUrl: 'https://localhost:8080//' }), 'https://localhost:8080/v1/limits');
});

test('requires an API key and does not print it', () => {
  assert.throws(() => new KaiaPayClient({ apiKey: '' }), TypeError);
  assert.throws(() => new KaiaPayClient({ apiKey: undefined as unknown as string }), TypeError);
  const client = new KaiaPayClient({ apiKey: 'pbk_live_key' });
  assert.doesNotMatch(inspect(client, { showHidden: true }) + JSON.stringify(client), /pbk_live_key/);
});

test('sends the bearer token and unwraps data', async () => {
  const { client, last } = mock({ body: { ok: true, data: { perTx: '100.00' } } });
  assert.deepEqual(await client.getLimits(), { perTx: '100.00' });
  assert.equal(last().headers.get('authorization'), 'Bearer pbk_test_key');
  assert.equal(last().headers.get('accept'), 'application/json');
});

test('every method calls its route in the OpenAPI spec', async () => {
  const spec = readFileSync(new URL('../openapi/openapi-v1.yaml', import.meta.url), 'utf8');
  const { client, last } = mock();
  const body = { url: 'https://example.com/hook' };
  const routes: Array<[() => Promise<unknown>, string, string, unknown?]> = [
    [() => client.createCharge({ amount: 85 }), 'post', '/v1/charges', { amount: 85 }],
    [() => client.listCharges(), 'get', '/v1/charges'],
    [() => client.getCharge('ID'), 'get', '/v1/charges/{chargeId}'],
    [() => client.getChargeQr('ID'), 'get', '/v1/charges/{chargeId}/qr'],
    [() => client.cancelCharge('ID'), 'post', '/v1/charges/{chargeId}/cancel'],
    [() => client.refreshCharge('ID'), 'post', '/v1/charges/{chargeId}/refresh'],
    [() => client.getPaymentStatus({ chargeId: 'ID' }), 'get', '/v1/payments/status'],
    [() => client.getLimits(), 'get', '/v1/limits'],
    [() => client.getLatestSettlement(), 'get', '/v1/settlements/latest'],
    [() => client.getWebhook(), 'get', '/v1/webhook'],
    [() => client.configureWebhook(body), 'put', '/v1/webhook', body],
    [() => client.deleteWebhook(), 'delete', '/v1/webhook'],
    [() => client.rotateWebhookSecret(), 'post', '/v1/webhook/rotate-secret'],
    [() => client.testWebhook(), 'post', '/v1/webhook/test'],
    [() => client.listWebhookDeliveries(), 'get', '/v1/webhook/deliveries'],
    [() => client.redeliverWebhook('ID'), 'post', '/v1/webhook/deliveries/{deliveryId}/redeliver'],
    [() => client.sandboxSimulatePayment('ID'), 'post', '/v1/test/charges/{chargeId}/pay'],
    [
      () => client.sandboxSimulateFailure('ID'),
      'post',
      '/v1/test/charges/{chargeId}/fail',
      { as: 'rejected' },
    ],
  ];
  for (const [call, method, route, expectedBody] of routes) {
    await call();
    const { path, headers, ...sent } = last();
    assert.equal(sent.method, method.toUpperCase(), route);
    assert.equal(path.split('?')[0], route.replace(/\{\w+\}/, 'ID'));
    assert.deepEqual(sent.body, expectedBody, route);
    // An empty body declared as JSON is a 400 on the server.
    assert.equal(headers.get('content-type'), expectedBody ? 'application/json' : null, route);

    const block = spec.split(`\n  ${route}:\n`)[1]?.split(/\n  \S/)[0];
    assert.ok(block, `${route} is not in the spec`);
    const operation = `\n${block}`.split(`\n    ${method}:\n`)[1]?.split(/\n    \S/)[0];
    assert.ok(operation, `${method} ${route} is not in the spec`);
    const keyRequired = operation.includes('idempotencyKeyRequired');
    assert.equal(headers.has('idempotency-key'), keyRequired, `Idempotency-Key on ${method} ${route}`);
  }
});

test('createCharge and cancelCharge send an Idempotency-Key, generated or explicit', async () => {
  const { client, calls, last } = mock({ status: 201 });
  await client.createCharge({ amount: 1 });
  await client.createCharge({ amount: 1 });
  await client.cancelCharge('ch_1');
  const keys = calls.map((c) => c.headers.get('idempotency-key')!);
  for (const key of keys) assert.match(key, UUID);
  assert.equal(new Set(keys).size, 3);

  await client.createCharge({ amount: 1 }, { idempotencyKey: 'order-4711' });
  assert.equal(last().headers.get('idempotency-key'), 'order-4711');
  await client.cancelCharge('ch_1', { idempotencyKey: 'order-4711-cancel', reason: 'Pagó en efectivo' });
  assert.equal(last().headers.get('idempotency-key'), 'order-4711-cancel');
  assert.deepEqual(last().body, { reason: 'Pagó en efectivo' });
});

test('rejects idempotency keys the server would refuse or ignore', async () => {
  const { client, calls } = mock();
  for (const idempotencyKey of ['', 'short', 'x'.repeat(65), 'with spaces', 'pedido-ñ-4711']) {
    await assert.rejects(client.createCharge({ amount: 1 }, { idempotencyKey }), TypeError);
    await assert.rejects(client.testWebhook({ idempotencyKey }), TypeError);
  }
  assert.equal(calls.length, 0);
});

test('webhook mutations forward an explicit Idempotency-Key', async () => {
  const { client, calls } = mock();
  const options = { idempotencyKey: 'webhook-config-001' };
  await client.configureWebhook({ url: 'https://example.com', events: ['charge.paid'] }, options);
  await client.deleteWebhook(options);
  await client.rotateWebhookSecret(options);
  await client.testWebhook(options);
  await client.redeliverWebhook('whd_1', options);
  assert.equal(calls.length, 5);
  for (const c of calls) assert.equal(c.headers.get('idempotency-key'), 'webhook-config-001');
  assert.deepEqual(calls[0]!.body, { url: 'https://example.com', events: ['charge.paid'] });
});

test('serializes queries and skips undefined values', async () => {
  const { client, last } = mock();
  await client.listCharges({
    status: 'paid',
    from: '2026-11-10T00:00:00-04:00',
    to: undefined as unknown as string,
    externalReference: 'pedido 4711&x',
    limit: 50,
    cursor: 'a+b/c=',
  });
  const url = new URL(last().url);
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    status: 'paid',
    from: '2026-11-10T00:00:00-04:00',
    externalReference: 'pedido 4711&x',
    limit: '50',
    cursor: 'a+b/c=',
  });
  await client.listCharges();
  assert.equal(last().path, '/v1/charges');
  await client.getPaymentStatus({ reference: 'KPY-1' });
  assert.equal(last().path, '/v1/payments/status?reference=KPY-1');
  await client.listWebhookDeliveries({ status: 'failed', limit: 5 });
  assert.equal(last().path, '/v1/webhook/deliveries?status=failed&limit=5');
});

test('path ids cannot change the route', async () => {
  const { client, calls, last } = mock();
  await client.getCharge('../limits?x=1');
  assert.equal(last().path, '/v1/charges/..%2Flimits%3Fx%3D1');
  for (const id of ['', '.', '..', undefined as unknown as string]) {
    await assert.rejects(client.getCharge(id), TypeError);
  }
  assert.equal(calls.length, 1);
});

test('sandbox helpers send their bodies', async () => {
  const { client, last } = mock();
  await client.sandboxSimulatePayment('ch_1', { amountCents: 100, payerName: 'Juan Pérez' });
  assert.deepEqual(last().body, { amountCents: 100, payerName: 'Juan Pérez' });
  await client.sandboxSimulateFailure('ch_1', { as: 'blocked' });
  assert.deepEqual(last().body, { as: 'blocked' });
});

test('API errors become KaiaPayError', async () => {
  const details = [{ path: ['amount'], message: 'Too small' }];
  const { client } = mock({
    status: 400,
    body: { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Parámetros inválidos', details } },
  });
  const e = await rejection(client.createCharge({ amount: 0 }, { idempotencyKey: 'order-4711' }));
  assert.equal(e.name, 'KaiaPayError');
  assert.equal(e.status, 400);
  assert.equal(e.code, 'VALIDATION_ERROR');
  assert.equal(e.message, 'Parámetros inválidos');
  assert.deepEqual(e.details, details);
  assert.equal(e.idempotencyKey, 'order-4711');
});

test('{ ok: false } is an error even with a 2xx status', async () => {
  const { client } = mock({ body: { ok: false, error: { code: 'CONFLICT', message: 'x' } } });
  assert.equal((await rejection(client.getLimits())).code, 'CONFLICT');
});

test('rate limits expose Retry-After', async () => {
  const { client } = mock({
    status: 429,
    headers: { 'retry-after': '12' },
    body: { ok: false, error: { code: 'RATE_LIMITED', message: 'Demasiadas solicitudes' } },
  });
  const e = await rejection(client.getLimits());
  assert.equal(e.retryAfterSec, 12);
  assert.equal(e.details, undefined);
});

test('non-JSON or unexpected responses become INVALID_RESPONSE', async () => {
  for (const [status, text] of [
    [502, '<html>Bad gateway</html>'],
    [200, ''],
    [200, 'null'],
    [200, '{"ok":true}'],
    [500, '{"ok":true,"data":{}}'],
  ] as const) {
    const e = await rejection(mock({ status, text }).client.getLimits());
    assert.equal(e.code, 'INVALID_RESPONSE');
    assert.equal(e.status, status);
  }
});

test('getChargeQr returns the 410 answer of a QR that can no longer be paid', async () => {
  const data = { chargeId: 'ch_1', qrState: 'expired', qrPayable: false, message: 'El QR venció' };
  const gone = { status: 410, body: { ok: true, data } };
  assert.deepEqual(await mock(gone).client.getChargeQr('ch_1'), data);
  assert.equal((await rejection(mock(gone).client.getCharge('ch_1'))).status, 410);
});

test('network failures keep the generated idempotency key for a safe retry', async () => {
  const cause = new TypeError('fetch failed');
  const client = new KaiaPayClient({
    apiKey: 'pbk_test_key',
    fetch: () => Promise.reject(cause),
  });
  const e = await rejection(client.createCharge({ amount: 1 }));
  assert.equal(e.code, 'NETWORK_ERROR');
  assert.equal(e.status, 0);
  assert.equal(e.cause, cause);
  assert.match(e.idempotencyKey!, UUID);
});

test('times out with the real fetch, before the headers and while reading the body', async (t) => {
  const server = createServer((req, res) => {
    if (req.url === '/v1/webhook') res.writeHead(200).write('{"ok":');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const { port } = server.address() as AddressInfo;
  const client = new KaiaPayClient({
    apiKey: 'pbk_test_key',
    baseUrl: `http://127.0.0.1:${port}`,
    timeoutMs: 100,
  });
  for (const call of [client.getLimits(), client.getWebhook()]) {
    const e = await rejection(call);
    assert.equal(e.code, 'TIMEOUT');
    assert.equal(e.status, 0);
  }
});
