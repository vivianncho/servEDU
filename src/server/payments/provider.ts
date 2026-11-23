// Payments provider behind one interface.
//   PAYMENTS_PROVIDER=fake   (dev default) built-in test checkout, no real money, no keys
//   PAYMENTS_PROVIDER=stripe Stripe Checkout + Connect Express (STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET)
//
// Funds model ("separate charges and transfers"): the customer's payment lands in
// the platform account and is held there; a Transfer to the provider's connected
// account is created only when the customer confirms they met. A refund returns
// a held payment to the customer.
import { randomBytes } from "node:crypto";
import { appUrl } from "@/server/email/mailer";

export type CheckoutInput = { bookingId: string; amountCents: number; title: string; customerEmail: string };
export type CheckoutState = { paid: boolean; bookingId: string | null; amountCents: number; paymentIntentId: string | null };

export interface PaymentsProvider {
  readonly name: "fake" | "stripe";
  createCheckout(input: CheckoutInput): Promise<{ id: string; url: string }>;
  getCheckout(id: string): Promise<CheckoutState | null>;
  transfer(input: { bookingId: string; amountCents: number; destination: string; paymentIntentId: string }): Promise<{ id: string }>;
  refund(input: { bookingId: string; paymentIntentId: string; key?: string }): Promise<{ id: string }>;
  createPayoutAccount(user: { id: string; email: string }): Promise<string>;
  payoutOnboardingUrl(accountId: string): Promise<string>;
  payoutsEnabled(accountId: string): Promise<boolean>;
}

const rid = (p: string) => `${p}_${randomBytes(9).toString("base64url")}`;

// ---------------------------------------------------------------- fake (dev)

/** In-memory checkouts for the dev test-checkout page. Survives hot reload. */
const g = globalThis as unknown as { __servEduFakeCheckouts?: Map<string, CheckoutState> };
export const fakeCheckouts = (g.__servEduFakeCheckouts ??= new Map());

const fakeProvider: PaymentsProvider = {
  name: "fake",
  async createCheckout({ bookingId, amountCents }) {
    const id = rid("fake_cs");
    fakeCheckouts.set(id, { paid: false, bookingId, amountCents, paymentIntentId: null });
    return { id, url: `/pay/test?session=${id}` };
  },
  async getCheckout(id) {
    return fakeCheckouts.get(id) ?? null;
  },
  async transfer() {
    return { id: rid("fake_tr") };
  },
  async refund() {
    return { id: rid("fake_re") };
  },
  async createPayoutAccount() {
    return rid("fake_acct");
  },
  async payoutOnboardingUrl() {
    return "/api/payments/connect/return";
  },
  async payoutsEnabled() {
    return true;
  },
};

/** Dev only: complete a fake checkout as if the card was charged. */
export function completeFakeCheckout(id: string): CheckoutState | null {
  const c = fakeCheckouts.get(id);
  if (!c) return null;
  if (!c.paid) Object.assign(c, { paid: true, paymentIntentId: rid("fake_pi") });
  return c;
}

// ---------------------------------------------------------------- Stripe

function form(obj: Record<string, string | number | undefined>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) p.append(k, String(v));
  return p;
}

function stripeProvider(key: string): PaymentsProvider {
  async function call<T>(method: "GET" | "POST", path: string, body?: URLSearchParams, idempotencyKey?: string): Promise<T> {
    const res = await fetch(`https://api.stripe.com/v1${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        ...(body && { "Content-Type": "application/x-www-form-urlencoded" }),
        ...(idempotencyKey && { "Idempotency-Key": idempotencyKey }),
      },
      body,
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json()) as T & { error?: { message?: string } };
    if (!res.ok) throw new Error(`Stripe ${path}: ${json.error?.message ?? res.status}`);
    return json;
  }
  type Session = { id: string; url: string; payment_status: string; amount_total: number; payment_intent: string | null; metadata: { bookingId?: string } };

  return {
    name: "stripe",
    async createCheckout({ bookingId, amountCents, title, customerEmail }) {
      const s = await call<Session>(
        "POST",
        "/checkout/sessions",
        form({
          mode: "payment",
          "line_items[0][quantity]": 1,
          "line_items[0][price_data][currency]": "usd",
          "line_items[0][price_data][unit_amount]": amountCents,
          "line_items[0][price_data][product_data][name]": title.slice(0, 120),
          "line_items[0][price_data][product_data][description]": "Held by ServEDU until you confirm you met your provider.",
          customer_email: customerEmail,
          "metadata[bookingId]": bookingId,
          "payment_intent_data[metadata][bookingId]": bookingId,
          "payment_intent_data[transfer_group]": `booking_${bookingId}`,
          success_url: appUrl(`/api/payments/return?booking=${bookingId}&session_id={CHECKOUT_SESSION_ID}`),
          cancel_url: appUrl(`/bookings/${bookingId}?paycancel=1`),
        }),
      );
      return { id: s.id, url: s.url };
    },
    async getCheckout(id) {
      const s = await call<Session>("GET", `/checkout/sessions/${encodeURIComponent(id)}`);
      return { paid: s.payment_status === "paid", bookingId: s.metadata?.bookingId ?? null, amountCents: s.amount_total, paymentIntentId: s.payment_intent };
    },
    async transfer({ bookingId, amountCents, destination, paymentIntentId }) {
      // source_transaction ties the transfer to the charge, so it succeeds even
      // before the charge's funds are available in the platform balance.
      const pi = await call<{ latest_charge: string | null }>("GET", `/payment_intents/${encodeURIComponent(paymentIntentId)}`);
      const t = await call<{ id: string }>(
        "POST",
        "/transfers",
        form({ amount: amountCents, currency: "usd", destination, transfer_group: `booking_${bookingId}`, source_transaction: pi.latest_charge ?? undefined, "metadata[bookingId]": bookingId }),
        `release-${bookingId}`,
      );
      return { id: t.id };
    },
    async refund({ bookingId, paymentIntentId, key }) {
      const r = await call<{ id: string }>("POST", "/refunds", form({ payment_intent: paymentIntentId, "metadata[bookingId]": bookingId }), key ?? `refund-${bookingId}`);
      return { id: r.id };
    },
    async createPayoutAccount(user) {
      const a = await call<{ id: string }>(
        "POST",
        "/accounts",
        form({ type: "express", country: "US", email: user.email, "capabilities[transfers][requested]": "true", "business_type": "individual", "metadata[userId]": user.id }),
        `acct-${user.id}`,
      );
      return a.id;
    },
    async payoutOnboardingUrl(accountId) {
      const l = await call<{ url: string }>(
        "POST",
        "/account_links",
        form({ account: accountId, type: "account_onboarding", return_url: appUrl("/api/payments/connect/return"), refresh_url: appUrl("/api/payments/connect/start") }),
      );
      return l.url;
    },
    async payoutsEnabled(accountId) {
      const a = await call<{ capabilities?: { transfers?: string }; details_submitted?: boolean }>("GET", `/accounts/${encodeURIComponent(accountId)}`);
      return a.capabilities?.transfers === "active" && !!a.details_submitted;
    },
  };
}

export function paymentsProviderName(): "fake" | "stripe" {
  return process.env.PAYMENTS_PROVIDER === "stripe" ? "stripe" : "fake";
}

/** The adapter for new payments, or for an existing payment's recorded provider. */
export function getPayments(name: string = paymentsProviderName()): PaymentsProvider {
  if (name === "stripe") {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) throw new Error("PAYMENTS_PROVIDER=stripe needs STRIPE_SECRET_KEY.");
    return stripeProvider(key);
  }
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_FAKE_PAYMENTS !== "true") {
    throw new Error("Test payments are disabled in production. Set PAYMENTS_PROVIDER=stripe.");
  }
  return fakeProvider;
}
