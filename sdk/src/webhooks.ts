import { createHmac, timingSafeEqual } from 'node:crypto';
import type { WebhookEvent } from './types.js';

/** `t=<unix>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>[,v1=<hex>…]` */
export const WEBHOOK_SIGNATURE_HEADER = 'X-PayBo-Signature';
/** Same value as `event.id`. Not covered by the signature: trust the one in the verified body. */
export const WEBHOOK_EVENT_ID_HEADER = 'X-PayBo-Event-Id';
/** Same value as `event.type`. Not covered by the signature: trust the one in the verified body. */
export const WEBHOOK_EVENT_TYPE_HEADER = 'X-PayBo-Event-Type';
/** Maximum distance between `t` and your clock (anti-replay). */
export const DEFAULT_TOLERANCE_SECONDS = 300;

/** The body exactly as received, before any JSON parsing. */
export type RawBody = string | Uint8Array;

export type WebhookHeaders =
  | Headers
  | Readonly<Record<string, string | readonly string[] | undefined>>;

export type KaiaPayWebhookErrorCode =
  /** The request has no signature header. */
  | 'MISSING_SIGNATURE'
  /** Malformed header, wrong secret, altered body or timestamp outside the tolerance. */
  | 'INVALID_SIGNATURE'
  /** The body is not raw text or bytes, or the signed content is not a Kaia-Pay event. */
  | 'INVALID_PAYLOAD';

/** The request cannot be trusted or read. Answer it with a 4xx. */
export class KaiaPayWebhookError extends Error {
  override readonly name = 'KaiaPayWebhookError';
  readonly code: KaiaPayWebhookErrorCode;

  constructor(code: KaiaPayWebhookErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.code = code;
  }
}

const isRawBody = (v: unknown): v is RawBody => typeof v === 'string' || v instanceof Uint8Array;

function assertSecret(secret: string): void {
  // An empty HMAC key would let anyone forge signatures, so an unset env var must fail loudly.
  if (typeof secret !== 'string' || !secret) {
    throw new TypeError('Kaia-Pay webhook secret (whsec_…) is missing');
  }
}

function hmacHex(secret: string, timestampSec: number, rawBody: RawBody): string {
  return createHmac('sha256', secret).update(`${timestampSec}.`).update(rawBody).digest('hex');
}

const HEX = /^(?:[0-9a-f]{2})+$/i;

/** `Buffer.from(x, 'hex')` silently stops at the first bad character, so check the format first. */
function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || !HEX.test(a)) return false;
  return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

/** Builds the signature header value the server would send. Meant for tests and local development. */
export function signWebhookPayload(secret: string, timestampSec: number, rawBody: RawBody): string {
  assertSecret(secret);
  return `t=${timestampSec},v1=${hmacHex(secret, timestampSec, rawBody)}`;
}

export interface VerifyWebhookSignatureInput {
  /** `whsec_…`, returned once by `configureWebhook` or `rotateWebhookSecret`. */
  secret: string;
  /** Value of the `X-PayBo-Signature` header. */
  header: string | null | undefined;
  rawBody: RawBody;
  /** Current time in Unix seconds. Defaults to the system clock. */
  nowSec?: number;
  /** Defaults to 300 seconds. */
  toleranceSec?: number;
}

/**
 * Verifies a webhook signature in constant time. Returns `false` for anything that does not match and
 * throws `TypeError` only for a missing secret or a body that is not raw.
 *
 * Several `v1` values are valid at once for 24 h after rotating the secret; one match is enough.
 */
export function verifyWebhookSignature(input: VerifyWebhookSignatureInput): boolean {
  const { secret, header, rawBody } = input;
  const nowSec = input.nowSec ?? Math.floor(Date.now() / 1000);
  const toleranceSec = input.toleranceSec ?? DEFAULT_TOLERANCE_SECONDS;
  assertSecret(secret);
  if (!isRawBody(rawBody)) {
    throw new TypeError('rawBody must be the raw request body (string, Buffer or Uint8Array)');
  }
  if (typeof header !== 'string') return false;

  let timestamp: string | undefined;
  const signatures: string[] = [];
  for (const part of header.split(',')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const key = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    if (key === 't') timestamp ??= value;
    else if (key === 'v1' && value) signatures.push(value);
  }

  const t = timestamp ? Number(timestamp) : NaN;
  if (!Number.isInteger(t) || signatures.length === 0) return false;
  // Written as !(x <= y) so that a NaN clock or tolerance rejects instead of accepting.
  if (!(Math.abs(nowSec - t) <= toleranceSec)) return false;

  const expected = hmacHex(secret, t, rawBody);
  return signatures.some((signature) => safeEqualHex(signature, expected));
}

function findHeader(headers: WebhookHeaders, name: string): string | undefined {
  const wanted = name.toLowerCase();
  if (typeof (headers as Headers).get === 'function') {
    return (headers as Headers).get(wanted) ?? undefined;
  }
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== wanted || value === undefined) continue;
    return typeof value === 'string' ? value : value.join(',');
  }
  return undefined;
}

export interface ParseAndVerifyWebhookInput extends Omit<VerifyWebhookSignatureInput, 'header'> {
  /** Request headers: a `Headers` instance or a plain object (`req.headers`), in any letter case. */
  headers: WebhookHeaders;
}

/**
 * Verifies the signature and returns the parsed event. Throws `KaiaPayWebhookError` when the request
 * is not a valid signed event, and `TypeError` when the secret is missing (your configuration).
 *
 * The same event can arrive more than once: deduplicate by `event.id`.
 */
export function parseAndVerifyWebhook(input: ParseAndVerifyWebhookInput): WebhookEvent {
  const { headers, ...rest } = input;
  assertSecret(rest.secret);
  if (!isRawBody(rest.rawBody)) {
    throw new KaiaPayWebhookError(
      'INVALID_PAYLOAD',
      'The body is not raw. Read it before any JSON parser, e.g. express.raw({ type: "application/json" })',
    );
  }
  const header = findHeader(headers, WEBHOOK_SIGNATURE_HEADER);
  if (!header) {
    throw new KaiaPayWebhookError('MISSING_SIGNATURE', `Missing ${WEBHOOK_SIGNATURE_HEADER} header`);
  }
  if (!verifyWebhookSignature({ ...rest, header })) {
    throw new KaiaPayWebhookError('INVALID_SIGNATURE', 'Invalid or expired webhook signature');
  }

  const text = typeof rest.rawBody === 'string' ? rest.rawBody : new TextDecoder().decode(rest.rawBody);
  let event: Partial<WebhookEvent> | null;
  try {
    event = JSON.parse(text) as Partial<WebhookEvent> | null;
  } catch (cause) {
    throw new KaiaPayWebhookError('INVALID_PAYLOAD', 'The webhook body is not valid JSON', { cause });
  }
  if (typeof event?.id !== 'string' || typeof event.type !== 'string') {
    throw new KaiaPayWebhookError('INVALID_PAYLOAD', 'The webhook body is not a Kaia-Pay event');
  }
  return event as WebhookEvent;
}
