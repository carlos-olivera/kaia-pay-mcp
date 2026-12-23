import { randomUUID } from 'node:crypto';
import type {
  CancelChargeResult,
  Charge,
  ConfigureWebhookInput,
  ConfiguredWebhook,
  CreateChargeInput,
  DeletedWebhook,
  LatestSettlement,
  LimitsUsage,
  ListChargesQuery,
  ListWebhookDeliveriesQuery,
  Page,
  PaymentStatus,
  PaymentStatusQuery,
  QrShare,
  RotatedWebhookSecret,
  SandboxFailureInput,
  SandboxFailureResult,
  SandboxPaymentInput,
  SandboxPaymentResult,
  WebhookDelivery,
  WebhookInfo,
} from './types.js';

export const PRODUCTION_BASE_URL = 'https://api.pay.kaialatam.com';
export const SANDBOX_BASE_URL = 'https://sandbox.pay.kaialatam.com';
export const DEFAULT_TIMEOUT_MS = 30_000;

export interface KaiaPayClientOptions {
  /** Merchant API key: `pbk_live_…` (production) or `pbk_test_…` (Sandbox). Keep it on your server. */
  apiKey: string;
  /** Defaults to the Sandbox for `pbk_test_…` keys and to production for any other key. */
  baseUrl?: string;
  /** Custom `fetch`, for tests or proxies. */
  fetch?: typeof globalThis.fetch;
  /** Time limit per request, including reading the body. Defaults to 30 seconds. */
  timeoutMs?: number;
}

export interface IdempotencyOptions {
  /**
   * `Idempotency-Key`: 8–64 characters out of letters, digits and `. _ : -`. Repeating it within 24 h
   * returns the stored response instead of running the operation again.
   */
  idempotencyKey?: string;
}

export interface CancelChargeOptions extends IdempotencyOptions {
  /** Max 200 characters. */
  reason?: string;
}

export interface KaiaPayErrorInit {
  status: number;
  code: string;
  message: string;
  details?: unknown;
  idempotencyKey?: string | undefined;
  retryAfterSec?: number | undefined;
  cause?: unknown;
}

/**
 * Any failed request. `code` is the stable API code (`VALIDATION_ERROR`, `UNAUTHORIZED`,
 * `AMOUNT_EXCEEDS_PER_TX_LIMIT`…, see `x-error-codes` in the OpenAPI spec) or one set by this client:
 * `TIMEOUT`, `NETWORK_ERROR` (both with `status` 0) and `INVALID_RESPONSE`.
 */
export class KaiaPayError extends Error {
  override readonly name = 'KaiaPayError';
  /** HTTP status, or 0 when there was no complete response. */
  readonly status: number;
  readonly code: string;
  readonly details: unknown;
  /**
   * Key sent with the failed request, also when the client generated it. After a timeout or a 5xx the
   * operation may have happened: retry with this same key to avoid a duplicate charge.
   */
  readonly idempotencyKey: string | undefined;
  /** Seconds to wait, from `Retry-After` (sent with 429). */
  readonly retryAfterSec: number | undefined;

  constructor(init: KaiaPayErrorInit) {
    super(init.message, init.cause === undefined ? undefined : { cause: init.cause });
    this.status = init.status;
    this.code = init.code;
    this.details = init.details;
    this.idempotencyKey = init.idempotencyKey;
    this.retryAfterSec = init.retryAfterSec;
  }
}

interface RequestOptions {
  query?: object | undefined;
  body?: object | undefined;
  idempotencyKey?: string | undefined;
  /** Non-2xx status whose `{ ok: true, data }` body is still a valid answer. */
  alsoOk?: number;
}

const IDEMPOTENCY_KEY = /^[A-Za-z0-9._:-]{8,64}$/;

function checkIdempotencyKey(key: string): string {
  // The server silently ignores a key of the wrong length on webhook routes, so reject it here.
  if (!IDEMPOTENCY_KEY.test(key)) {
    throw new TypeError('idempotencyKey must be 8–64 characters: letters, digits and . _ : -');
  }
  return key;
}

function pathId(id: string, name: string): string {
  // "." and ".." survive encodeURIComponent and would change the route.
  if (typeof id !== 'string' || !id || /^\.+$/.test(id)) throw new TypeError(`${name} is required`);
  return encodeURIComponent(id);
}

function parseRetryAfter(value: string | null): number | undefined {
  return value !== null && /^\d+$/.test(value) ? Number(value) : undefined;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/**
 * Client for the Kaia-Pay REST API `/v1`. Every method resolves to the `data` of the response and
 * rejects with `KaiaPayError` when the API answers with an error. It never retries on its own.
 */
export class KaiaPayClient {
  readonly baseUrl: string;
  readonly timeoutMs: number;
  // Private so that logging the client does not print the key.
  readonly #apiKey: string;
  readonly #fetch: typeof globalThis.fetch;

  constructor(options: KaiaPayClientOptions) {
    const apiKey = options.apiKey;
    if (typeof apiKey !== 'string' || !apiKey) throw new TypeError('apiKey is required');
    this.#apiKey = apiKey;
    const defaultBaseUrl = apiKey.startsWith('pbk_test_') ? SANDBOX_BASE_URL : PRODUCTION_BASE_URL;
    this.baseUrl = (options.baseUrl ?? defaultBaseUrl).replace(/\/+$/, '');
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const customFetch = options.fetch;
    this.#fetch = customFetch ?? ((input, init) => globalThis.fetch(input, init));
  }

  // --- Charges ---------------------------------------------------------------------------------

  /**
   * Creates a QR charge. `POST /v1/charges`.
   *
   * The API requires an `Idempotency-Key`. Without `idempotencyKey` the client generates a UUID, so
   * each call creates a new charge. Pass your own (e.g. `order-4711`) to make retries safe across
   * processes, or reuse `error.idempotencyKey` after a timeout.
   */
  async createCharge(input: CreateChargeInput, options: IdempotencyOptions = {}): Promise<Charge> {
    return this.#request('POST', '/v1/charges', {
      body: input,
      idempotencyKey: options.idempotencyKey ?? randomUUID(),
    });
  }

  /** Lists charges, newest first. `GET /v1/charges`. */
  async listCharges(query?: ListChargesQuery): Promise<Page<Charge>> {
    return this.#request('GET', '/v1/charges', { query });
  }

  /** Charge with its status history and QR image. `GET /v1/charges/{chargeId}`. */
  async getCharge(chargeId: string): Promise<Charge> {
    return this.#request('GET', `/v1/charges/${pathId(chargeId, 'chargeId')}`);
  }

  /**
   * QR links to share; each call issues new ones. `GET /v1/charges/{chargeId}/qr`.
   *
   * When the QR can no longer be paid the API answers 410 with the same shape. That is not an error
   * here: check `qrPayable`, `qrState` and `message`.
   */
  async getChargeQr(chargeId: string): Promise<QrShare> {
    return this.#request('GET', `/v1/charges/${pathId(chargeId, 'chargeId')}/qr`, { alsoOk: 410 });
  }

  /**
   * Blocks the QR so it cannot be paid. Irreversible. `POST /v1/charges/{chargeId}/cancel`.
   *
   * The API requires an `Idempotency-Key`; the client generates a UUID when you do not pass one.
   */
  async cancelCharge(chargeId: string, options: CancelChargeOptions = {}): Promise<CancelChargeResult> {
    return this.#request('POST', `/v1/charges/${pathId(chargeId, 'chargeId')}/cancel`, {
      body: options.reason === undefined ? undefined : { reason: options.reason },
      idempotencyKey: options.idempotencyKey ?? randomUUID(),
    });
  }

  /**
   * Asks the payment provider for the current status. `POST /v1/charges/{chargeId}/refresh`.
   * Use it when the payer says they already paid; for polling prefer `getPaymentStatus`.
   */
  async refreshCharge(chargeId: string): Promise<Charge> {
    return this.#request('POST', `/v1/charges/${pathId(chargeId, 'chargeId')}/refresh`);
  }

  // --- Payment status, limits and settlements ----------------------------------------------------

  /** Read-only status by `chargeId` or `reference`, exactly one. `GET /v1/payments/status`. */
  async getPaymentStatus(query: PaymentStatusQuery): Promise<PaymentStatus> {
    return this.#request('GET', '/v1/payments/status', { query });
  }

  /** Limit per charge and usage of the rolling 7-day window. `GET /v1/limits`. */
  async getLimits(): Promise<LimitsUsage> {
    return this.#request('GET', '/v1/limits');
  }

  /**
   * Latest settlement reported by the payment provider. `GET /v1/settlements/latest`.
   * Kaia-Pay only informs; the provider is the one that credits the merchant's account.
   */
  async getLatestSettlement(): Promise<LatestSettlement> {
    return this.#request('GET', '/v1/settlements/latest');
  }

  // --- Webhook -----------------------------------------------------------------------------------
  // `Idempotency-Key` is optional on these routes: it is sent only when you pass one.

  /** Current webhook, available events and default events. `GET /v1/webhook`. */
  async getWebhook(): Promise<WebhookInfo> {
    return this.#request('GET', '/v1/webhook');
  }

  /**
   * Creates or replaces the webhook. `PUT /v1/webhook`.
   *
   * Returns a new `whsec_…` secret, shown only once. The previous one stops working immediately; to
   * rotate with a 24 h grace period use `rotateWebhookSecret`.
   */
  async configureWebhook(
    input: ConfigureWebhookInput,
    options: IdempotencyOptions = {},
  ): Promise<ConfiguredWebhook> {
    return this.#request('PUT', '/v1/webhook', { body: input, idempotencyKey: options.idempotencyKey });
  }

  /** Deletes the webhook; pending deliveries end as `failed`. `DELETE /v1/webhook`. */
  async deleteWebhook(options: IdempotencyOptions = {}): Promise<DeletedWebhook> {
    return this.#request('DELETE', '/v1/webhook', { idempotencyKey: options.idempotencyKey });
  }

  /**
   * Issues a new secret, shown only once. `POST /v1/webhook/rotate-secret`.
   * For 24 h (`graceUntil`) deliveries are signed with both the new and the previous secret.
   */
  async rotateWebhookSecret(options: IdempotencyOptions = {}): Promise<RotatedWebhookSecret> {
    return this.#request('POST', '/v1/webhook/rotate-secret', { idempotencyKey: options.idempotencyKey });
  }

  /** Sends a `webhook.test` event to your URL. `POST /v1/webhook/test`. */
  async testWebhook(options: IdempotencyOptions = {}): Promise<WebhookDelivery> {
    return this.#request('POST', '/v1/webhook/test', { idempotencyKey: options.idempotencyKey });
  }

  /** Lists deliveries, newest first. `GET /v1/webhook/deliveries`. */
  async listWebhookDeliveries(query?: ListWebhookDeliveriesQuery): Promise<Page<WebhookDelivery>> {
    return this.#request('GET', '/v1/webhook/deliveries', { query });
  }

  /**
   * Queues a copy of a delivery with the same event. `POST /v1/webhook/deliveries/{id}/redeliver`.
   */
  async redeliverWebhook(deliveryId: string, options: IdempotencyOptions = {}): Promise<WebhookDelivery> {
    return this.#request('POST', `/v1/webhook/deliveries/${pathId(deliveryId, 'deliveryId')}/redeliver`, {
      idempotencyKey: options.idempotencyKey,
    });
  }

  // --- Sandbox only --------------------------------------------------------------------------------

  /**
   * **Sandbox only** (`pbk_test_…`; production answers 404). Simulates the payment of a charge, with
   * no real money. `POST /v1/test/charges/{chargeId}/pay`.
   */
  async sandboxSimulatePayment(chargeId: string, body?: SandboxPaymentInput): Promise<SandboxPaymentResult> {
    return this.#request('POST', `/v1/test/charges/${pathId(chargeId, 'chargeId')}/pay`, { body });
  }

  /**
   * **Sandbox only** (`pbk_test_…`; production answers 404). Simulates a QR rejected (default) or
   * blocked by the provider: the charge ends as `expired`. `POST /v1/test/charges/{chargeId}/fail`.
   */
  async sandboxSimulateFailure(
    chargeId: string,
    body: SandboxFailureInput = { as: 'rejected' },
  ): Promise<SandboxFailureResult> {
    return this.#request('POST', `/v1/test/charges/${pathId(chargeId, 'chargeId')}/fail`, { body });
  }

  async #request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
    const url = new URL(this.baseUrl + path);
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
    }

    const headers: Record<string, string> = {
      accept: 'application/json',
      authorization: `Bearer ${this.#apiKey}`,
    };
    const { idempotencyKey } = options;
    if (idempotencyKey !== undefined) headers['idempotency-key'] = checkIdempotencyKey(idempotencyKey);
    const init: RequestInit = { method, headers, signal: AbortSignal.timeout(this.timeoutMs) };
    // The server rejects an empty body declared as JSON, so set the content type only with a body.
    if (options.body !== undefined) {
      headers['content-type'] = 'application/json';
      init.body = JSON.stringify(options.body);
    }

    let response: Response;
    let text: string;
    try {
      response = await this.#fetch(url.href, init);
      text = await response.text();
    } catch (cause) {
      const timedOut = isObject(cause) && cause.name === 'TimeoutError';
      throw new KaiaPayError({
        status: 0,
        code: timedOut ? 'TIMEOUT' : 'NETWORK_ERROR',
        message: timedOut
          ? `No response from Kaia-Pay after ${this.timeoutMs} ms`
          : 'Could not reach Kaia-Pay',
        idempotencyKey,
        cause,
      });
    }

    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      body = undefined;
    }

    const accepted = response.ok || response.status === options.alsoOk;
    if (accepted && isObject(body) && body.ok === true && 'data' in body) return body.data as T;

    const error = isObject(body) && isObject(body.error) ? body.error : {};
    throw new KaiaPayError({
      status: response.status,
      code: typeof error.code === 'string' ? error.code : 'INVALID_RESPONSE',
      message:
        typeof error.message === 'string'
          ? error.message
          : `Unexpected response from Kaia-Pay (HTTP ${response.status})`,
      details: error.details,
      idempotencyKey,
      retryAfterSec: parseRetryAfter(response.headers.get('retry-after')),
    });
  }
}
