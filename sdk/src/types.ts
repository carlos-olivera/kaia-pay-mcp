/**
 * Types for the Kaia-Pay REST API `/v1`, mirroring `openapi/openapi-v1.yaml`.
 *
 * The API only adds fields over time, so ignore the ones you do not know. Money comes twice: as a
 * decimal string (`amount: "85.00"`) and as integer cents (`amountCents: 8500`). Prefer cents for
 * arithmetic. Dates are ISO 8601 in UTC; calendar dates (`YYYY-MM-DD`) are in America/La_Paz.
 */

export type ChargeStatus =
  | 'created'
  | 'qr_pending'
  | 'qr_issued'
  | 'cancel_requested'
  | 'paid'
  | 'paid_late'
  | 'cancelled'
  | 'expired'
  | 'failed'
  | 'refunded'
  | 'partially_refunded';

/** Body of `createCharge`. The idempotency key goes in the method options, not here. */
export interface CreateChargeInput {
  /** Amount in bolivianos (BOB), up to 2 decimals. Minimum 0.01. */
  amount: number;
  /** Charge concept shown to the payer (max 120). Send either this or `glosa`, not both. */
  description?: string;
  /** Alias of `description`. */
  glosa?: string;
  /** Expiry day, `YYYY-MM-DD` in America/La_Paz, from today up to 30 days ahead. */
  fechaVencimiento?: string;
  /** Validity in minutes (1–999). Without it: 15 minutes if it expires today, else end of day. */
  tiempoDuracion?: number;
  /** @deprecated Alias of `tiempoDuracion`. */
  expiresInMinutes?: number;
  /** Point of sale or terminal (max 50). */
  pos?: string;
  /** User or cashier (max 50). */
  cajero?: string;
  canal?: 'WEB' | 'MOVIL';
  /** Merchant name on the QR (max 20). */
  nombreComercio?: string;
  /** Only `true` is accepted: one QR is one payment. */
  usoUnico?: true;
  /** Your internal reference (max 100, not unique). */
  externalReference?: string;
  /** Your own key/value pairs (key ≤ 40, value ≤ 500 characters). */
  metadata?: Record<string, string>;
}

export interface ChargeQr {
  payload?: string | null;
  /** Base64 PNG. Present on create and on `getCharge`, not in listings. Check `qrPayable` first. */
  imagePngBase64?: string | null;
  expiresAt?: string;
}

export interface ChargePayer {
  name?: string | null;
  /** Masked by the server. */
  document?: string | null;
  bankCode?: string | null;
  providerTxId?: string | null;
}

export interface Charge {
  chargeId: string;
  /** Unique per charge, `KPY-…`. */
  reference: string;
  status: ChargeStatus;
  /** Decimal string with 2 digits, e.g. `"85.00"`. */
  amount: string;
  amountCents: number;
  currency: string;
  description?: string;
  externalReference?: string | null;
  metadata?: Record<string, string>;
  provider?: string;
  providerPaymentId?: string | null;
  qr?: ChargeQr | null;
  expiresAt?: string | null;
  qrParams?: Record<string, unknown> | null;
  paidAt?: string | null;
  payer?: ChargePayer | null;
  /** A payment was reported with a different amount; the charge is not marked as paid. */
  amountMismatch?: Record<string, unknown> | null;
  failureReason?: string | null;
  cancelledAt?: string | null;
  createdAt?: string;
  /** Only on `getCharge`. */
  statusHistory?: Array<Record<string, unknown>>;
  /** Only on `getCharge`: whether the QR can still be paid. */
  qrPayable?: boolean;
  /** Only on `createCharge`. */
  serverDate?: { today: string; timezone: string };
  /** Public PNG link. Only on `createCharge` and `getChargeQr`. Whoever has it can pay. */
  qr_image_url?: string | null;
  /** Public page link. Only on `createCharge` and `getChargeQr`. */
  qr_page_url?: string | null;
  qr_link_expires_at?: string | null;
}

export type QrState = 'payable' | 'paid' | 'expired' | 'cancelled' | 'unavailable';

export interface QrShare {
  chargeId: string;
  reference: string;
  status: ChargeStatus;
  qrState: QrState;
  amount: string;
  amountCents: number;
  currency: string;
  description?: string;
  expiresAt?: string | null;
  qrPayable: boolean;
  qr_image_url?: string | null;
  qr_page_url?: string | null;
  qr_link_expires_at?: string | null;
  /** Why there is no QR, when `qrPayable` is false. */
  message?: string | null;
}

export interface ListChargesQuery {
  status?: ChargeStatus;
  /** ISO 8601 with offset. */
  from?: string;
  /** ISO 8601 with offset. */
  to?: string;
  externalReference?: string;
  /** 1–100, default 20. */
  limit?: number;
  /** `nextCursor` from the previous page. */
  cursor?: string;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface CancelChargeResult {
  chargeId: string;
  /** `cancelled`, or `cancel_requested` while the cancellation is in progress. */
  status: ChargeStatus;
}

/** Exactly one of `chargeId` or `reference`. */
export type PaymentStatusQuery =
  | { chargeId: string; reference?: undefined }
  | { reference: string; chargeId?: undefined };

export interface PaymentStatus {
  chargeId: string;
  reference: string;
  externalReference?: string | null;
  status: ChargeStatus;
  paid: boolean;
  paidAt?: string | null;
  amount: string;
  amountCents: number;
  currency: string;
  detectedBy?: 'polling' | 'webhook' | null;
  webhookReceived?: boolean;
  webhookReceivedAt?: string | null;
  pollingDetectedAt?: string | null;
  webhookLagMs?: number | null;
  lastPolledAt?: string | null;
  amountMismatch?: Record<string, unknown> | null;
}

export interface ProviderLimits {
  provider?: string;
  currency?: string;
  perTx?: string | null;
  daily?: string | null;
  refundDaily?: string | null;
  window?: Record<string, unknown> | null;
  minor?: Record<string, unknown>;
  day?: string;
  timezone?: string;
  createdToday?: string;
  refundedToday?: string;
  createdTodayMinor?: number;
  refundedTodayMinor?: number;
}

export interface LimitsUsage {
  currency: string;
  /** Limit per charge, e.g. `"100.00"`. */
  perTx: string;
  weeklyLimit: string;
  weeklyUsed: string;
  weeklyRemaining: string;
  /** The same values in cents. */
  cents?: Record<string, unknown>;
  windowDays?: number;
  demoEndsAt?: string | null;
  /** Merchant status (`active`, `paused`, `expired`…). */
  status?: string;
  byProvider?: ProviderLimits[];
}

export interface SettlementTransaction {
  transactionId?: number;
  txnCode?: string;
  txnDate?: string;
  txnStatus?: string;
  currency?: string;
  amountCents?: number | null;
  amount?: string | null;
  commissionCents?: number | null;
  commission?: string | null;
  commissionType?: string | null;
  /** `false` on `*_BATCH` rows: the commission belongs to the batch, do not add it per row. */
  summable?: boolean;
}

export interface Settlement {
  dispersionId: number;
  calcDate?: string;
  periodStart?: string;
  periodEnd?: string;
  state?: 'calculated' | 'detailed' | 'confirmed' | 'rejected' | 'closed' | 'notified';
  /** `open` means it is still in progress. */
  outcome: 'open' | 'unknown' | 'confirmed' | 'rejected' | 'closed';
  confirmed?: boolean;
  rejected?: boolean;
  providerStatus?: string;
  settlementStatus?: string | null;
  currency?: string;
  grossAmountCents?: number | null;
  grossAmount?: string | null;
  commissionCents?: number | null;
  commission?: string | null;
  /** Amount credited to the merchant. */
  netAmountCents?: number | null;
  netAmount?: string | null;
  quantity?: number | null;
  commissionMode?: string | null;
  transactionsCount?: number | null;
  accountMasked?: string | null;
  settlementConfirmedTime?: string | null;
  confirmedAt?: string | null;
  rejectedAt?: string | null;
  closedAt?: string | null;
  notifiedAt?: string | null;
  lastSyncedAt?: string;
  transactions?: SettlementTransaction[];
}

export interface LatestSettlement {
  /** `null` while there are no settlements yet. */
  settlement: Settlement | null;
  note?: string;
}

/** Events a webhook can subscribe to. */
export type WebhookEventType =
  | 'charge.created'
  | 'charge.paid'
  | 'charge.cancelled'
  | 'charge.expired'
  | 'charge.failed'
  | 'merchant.status_changed'
  | 'settlement.confirmed'
  | 'settlement.rejected';

export interface WebhookConfig {
  url: string;
  events: WebhookEventType[];
  status: 'active' | 'disabled';
  createdAt?: string | null;
  lastSuccessAt?: string | null;
  lastFailureAt?: string | null;
  failureStreakSince?: string | null;
  disabledAt?: string | null;
  disabledReason?: string | null;
  secretRotatedAt?: string | null;
  previousSecretValidUntil?: string | null;
  apiVersion?: string;
}

export interface WebhookInfo {
  /** `null` when no webhook is configured. Never includes the secret. */
  webhook: WebhookConfig | null;
  availableEvents: WebhookEventType[];
  defaultEvents: WebhookEventType[];
}

export interface ConfigureWebhookInput {
  /** Public https URL (max 500). */
  url: string;
  /** Omit to keep the current events, or to get the defaults on a new webhook. */
  events?: WebhookEventType[];
}

export interface ConfiguredWebhook extends WebhookConfig {
  /** `whsec_…`, shown once. `null` when the same `Idempotency-Key` is replayed. */
  secret: string | null;
  signatureHeader?: string;
  note?: string;
}

export interface DeletedWebhook {
  deleted: true;
  cancelledDeliveries: number;
}

export interface RotatedWebhookSecret {
  /** `whsec_…`, shown once. `null` when the same `Idempotency-Key` is replayed. */
  secret: string | null;
  /** Until then deliveries carry two `v1=` signatures: new secret and previous one. */
  graceUntil: string;
  signatureHeader?: string;
  note?: string;
}

export type WebhookDeliveryStatus = 'pending' | 'delivered' | 'failed';

export interface WebhookDelivery {
  deliveryId: string;
  /** Same as `deliveryId`. */
  id: string;
  eventId: string;
  eventType: string;
  /** Same as `eventType`. */
  type: string;
  url: string;
  status: WebhookDeliveryStatus;
  attempts: number;
  lastStatusCode?: number | null;
  lastError?: string | null;
  nextAttemptAt?: string | null;
  deliveredAt?: string | null;
  createdAt: string;
  redeliveryOf?: string | null;
}

export interface ListWebhookDeliveriesQuery {
  status?: WebhookDeliveryStatus;
  /** 1–100, default 20. */
  limit?: number;
  cursor?: string;
}

/** Sandbox only. */
export interface SandboxPaymentInput {
  /** Defaults to the charge amount. A different value leaves the charge unpaid (mismatch). */
  amountCents?: number;
  /** Made-up payer name (max 100). */
  payerName?: string;
  /** Made-up payer document (max 20). */
  payerDocument?: string;
}

/** Sandbox only. */
export interface SandboxPaymentResult {
  chargeId: string;
  status: ChargeStatus;
  payment?: Record<string, unknown>;
  webhook?: Record<string, unknown>;
}

/** Sandbox only. */
export interface SandboxFailureInput {
  /** How the simulated provider closes the QR. */
  as: 'rejected' | 'blocked';
}

/** Sandbox only. */
export interface SandboxFailureResult {
  chargeId: string;
  providerState: 'rejected' | 'blocked';
  /** Ends as `expired`. */
  charge: Charge;
}

export interface ChargeEventData extends Charge {
  /** Only on `charge.paid`: the payment arrived after the QR expired. */
  late?: boolean;
}

export interface SettlementEventData {
  dispersionId: number;
  outcome: 'confirmed' | 'rejected';
  settlementStatus?: string | null;
  calcDate?: string;
  currency?: string;
  /** Net amount credited. */
  amountCents?: number | null;
  grossAmountCents?: number | null;
  commissionCents?: number | null;
  quantity?: number | null;
  accountMasked?: string | null;
  periodStart?: string | null;
  periodEnd?: string | null;
}

export interface MerchantStatusEventData {
  merchantId: string;
  from: string;
  to: string;
  demoEndsAt?: string | null;
}

export interface WebhookTestEventData {
  merchantId?: string;
  message?: string;
}

interface WebhookEventBase<Type extends string, Data> {
  /** `evt_…`, stable across retries. Use it to deduplicate. */
  id: string;
  type: Type;
  /** Changes only if a field is ever removed or renamed. */
  apiVersion: string;
  createdAt: string;
  merchantId: string;
  /** One-line summary in Spanish. */
  summary: string;
  data: Data;
}

/** Body of every webhook delivery. Narrow it with `switch (event.type)`. */
export type WebhookEvent =
  | WebhookEventBase<
      'charge.created' | 'charge.paid' | 'charge.cancelled' | 'charge.expired' | 'charge.failed',
      ChargeEventData
    >
  | WebhookEventBase<'settlement.confirmed' | 'settlement.rejected', SettlementEventData>
  | WebhookEventBase<'merchant.status_changed', MerchantStatusEventData>
  | WebhookEventBase<'webhook.test', WebhookTestEventData>;
