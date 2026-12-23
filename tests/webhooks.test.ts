import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import {
  DEFAULT_TOLERANCE_SECONDS,
  KaiaPayWebhookError,
  parseAndVerifyWebhook,
  signWebhookPayload,
  verifyWebhookSignature,
  WEBHOOK_EVENT_ID_HEADER,
  WEBHOOK_EVENT_TYPE_HEADER,
  WEBHOOK_SIGNATURE_HEADER,
  type KaiaPayWebhookErrorCode,
} from '../sdk/dist/index.js';

const secret = 'whsec_example';
const oldSecret = 'whsec_previous';
const now = 1_762_801_924;
const event = {
  id: 'evt_1',
  type: 'charge.paid',
  apiVersion: '2026-11-10',
  createdAt: '2026-11-10T19:12:05.000Z',
  merchantId: 'mer_1',
  summary: 'Te pagaron Bs 85,00 — Almuerzo ñandú.',
  data: { chargeId: 'ch_1', status: 'paid', amount: '85.00', amountCents: 8500, late: false },
};
const rawBody = JSON.stringify(event);
const header = signWebhookPayload(secret, now, rawBody);
const v1 = (s: string) => signWebhookPayload(s, now, rawBody).split(',')[1]!;

const verify = (over: Partial<Parameters<typeof verifyWebhookSignature>[0]> = {}) =>
  verifyWebhookSignature({ secret, header, rawBody, nowSec: now, ...over });

test('uses the header names and tolerance of the server', () => {
  assert.equal(WEBHOOK_SIGNATURE_HEADER, 'X-PayBo-Signature');
  assert.equal(WEBHOOK_EVENT_ID_HEADER, 'X-PayBo-Event-Id');
  assert.equal(WEBHOOK_EVENT_TYPE_HEADER, 'X-PayBo-Event-Type');
  assert.equal(DEFAULT_TOLERANCE_SECONDS, 300);
});

test('signs as t=<unix>,v1=<hex HMAC-SHA256("<t>.<body>")>', () => {
  const hex = createHmac('sha256', secret).update(`${now}.${rawBody}`).digest('hex');
  assert.equal(header, `t=${now},v1=${hex}`);
  // Fixed vector, computed with: printf '1700000000.{"a":1}' | openssl dgst -sha256 -hmac whsec_example
  assert.equal(
    signWebhookPayload('whsec_example', 1_700_000_000, '{"a":1}'),
    't=1700000000,v1=3500e4cbdbe983dfd06e403872463b7fdd63367811622e0b0ff04bf7aa1f839f',
  );
});

test('accepts a valid signature', () => {
  assert.equal(verify(), true);
  assert.equal(verify({ header: header.replace(',', ' , ') }), true, 'spaces around parts');
  assert.equal(verify({ header: `t=${now},${v1(secret).toUpperCase().replace('V1', 'v1')}` }), true);
});

test('accepts any matching v1 while a rotated secret is in its grace period', () => {
  const rotated = `t=${now},${v1(secret)},${v1(oldSecret)}`;
  assert.equal(verify({ header: rotated }), true);
  assert.equal(verify({ header: rotated, secret: oldSecret }), true);
  assert.equal(verify({ header: rotated, secret: 'whsec_other' }), false);
});

test('rejects timestamps outside the tolerance, past or future', () => {
  assert.equal(verify({ nowSec: now + 300 }), true);
  assert.equal(verify({ nowSec: now + 301 }), false);
  assert.equal(verify({ nowSec: now - 300 }), true);
  assert.equal(verify({ nowSec: now - 301 }), false);
  assert.equal(verify({ nowSec: now + 301, toleranceSec: 600 }), true);
  assert.equal(verify({ nowSec: NaN }), false);
  assert.equal(verify({ toleranceSec: NaN }), false);
});

test('defaults to the system clock', () => {
  const current = Math.floor(Date.now() / 1000);
  assert.equal(
    verifyWebhookSignature({ secret, rawBody, header: signWebhookPayload(secret, current, rawBody) }),
    true,
  );
  assert.equal(verifyWebhookSignature({ secret, rawBody, header }), false);
});

test('rejects a tampered body, timestamp or secret', () => {
  assert.equal(verify({ rawBody: rawBody.replace('8500', '9500') }), false);
  assert.equal(verify({ rawBody: `${rawBody} ` }), false);
  assert.equal(verify({ header: header.replace(`t=${now}`, `t=${now + 1}`) }), false);
  assert.equal(verify({ secret: 'whsec_other' }), false);
});

test('rejects missing and malformed headers without throwing', () => {
  for (const bad of [
    undefined,
    null,
    '',
    'garbage',
    ',,,',
    `t=${now}`,
    `t=${now},v1=`,
    v1(secret),
    `t=,${v1(secret)}`,
    `t=abc,${v1(secret)}`,
    `t=${now}.5,${v1(secret)}`,
    `t=${now},v0=${v1(secret).slice(3)}`,
    `t=${now},v1=${'z'.repeat(64)}`,
    `t=${now},v1=${v1(secret).slice(3, -1)}z`,
    `t=${now},v1=${v1(secret).slice(3, -2)}`,
    `t=${now},v1=${v1(secret).slice(3)}00`,
    `t=${now},v1=ñ`,
  ]) {
    assert.equal(verify({ header: bad }), false, String(bad));
  }
});

test('a bad v1 does not hide a good one', () => {
  assert.equal(verify({ header: `t=${now},v1=nothex,${v1(secret)}` }), true);
});

test('accepts the raw body as string, Buffer or Uint8Array', () => {
  assert.equal(verify({ rawBody: Buffer.from(rawBody) }), true);
  assert.equal(verify({ rawBody: new TextEncoder().encode(rawBody) }), true);
  assert.equal(verify({ rawBody: Buffer.from(rawBody.replace('8500', '9500')) }), false);
});

test('fails loudly on a missing secret or a parsed body', () => {
  assert.throws(() => verify({ secret: '' }), TypeError);
  assert.throws(() => verify({ secret: undefined as unknown as string }), TypeError);
  assert.throws(() => verify({ rawBody: event as unknown as string }), TypeError);
  assert.throws(() => signWebhookPayload('', now, rawBody), TypeError);
  assert.throws(
    () => parseAndVerifyWebhook({ secret: '', headers: {}, rawBody, nowSec: now }),
    TypeError,
  );
});

test('parseAndVerifyWebhook finds the header in any case and returns the event', () => {
  for (const headers of [
    { 'X-PayBo-Signature': header },
    { 'x-paybo-signature': header, 'content-type': 'application/json' },
    { 'X-PAYBO-SIGNATURE': header },
    { 'x-paybo-signature': [header] },
    new Headers({ 'X-PayBo-Signature': header }),
  ]) {
    assert.deepEqual(parseAndVerifyWebhook({ secret, headers, rawBody, nowSec: now }), event);
  }
  const parsed = parseAndVerifyWebhook({
    secret,
    headers: { 'x-paybo-signature': header },
    rawBody: Buffer.from(rawBody),
    nowSec: now,
  });
  // The union narrows by type.
  assert.equal(parsed.type === 'charge.paid' && parsed.data.amountCents, 8500);
});

test('parseAndVerifyWebhook throws KaiaPayWebhookError with a code', () => {
  const signed = (body: string) => ({ 'x-paybo-signature': signWebhookPayload(secret, now, body) });
  const cases: Array<[KaiaPayWebhookErrorCode, Record<string, string>, unknown]> = [
    ['MISSING_SIGNATURE', {}, rawBody],
    ['MISSING_SIGNATURE', { 'x-other-signature': header }, rawBody],
    ['INVALID_SIGNATURE', { 'x-paybo-signature': 'garbage' }, rawBody],
    ['INVALID_SIGNATURE', { 'x-paybo-signature': header }, `${rawBody} `],
    ['INVALID_PAYLOAD', { 'x-paybo-signature': header }, event],
    ['INVALID_PAYLOAD', { 'x-paybo-signature': header }, undefined],
    ['INVALID_PAYLOAD', signed('not json'), 'not json'],
    ['INVALID_PAYLOAD', signed('null'), 'null'],
    ['INVALID_PAYLOAD', signed('{"ok":true}'), '{"ok":true}'],
  ];
  for (const [code, headers, body] of cases) {
    assert.throws(
      () => parseAndVerifyWebhook({ secret, headers, rawBody: body as string, nowSec: now }),
      (e) => e instanceof KaiaPayWebhookError && e.code === code,
      code,
    );
  }
});
