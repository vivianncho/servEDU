import { verifyStripeSignature } from "@/server/payments/money";
import { recordCheckout, refreshPayoutsByAccount } from "@/server/payments/service";

export const runtime = "nodejs";

/** Stripe webhook. Configure in the Stripe dashboard for: checkout.session.completed, account.updated. */
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET ?? "";
  const raw = await req.text();
  if (!verifyStripeSignature(raw, req.headers.get("stripe-signature"), secret)) return new Response("Bad signature", { status: 400 });
  const event = JSON.parse(raw) as { type: string; data: { object: { id: string } } };
  try {
    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      await recordCheckout(event.data.object.id, "stripe");
    } else if (event.type === "account.updated") {
      await refreshPayoutsByAccount(event.data.object.id);
    }
  } catch (e) {
    console.error("[webhook]", e);
    return new Response("Retry later", { status: 500 }); // Stripe retries
  }
  return Response.json({ received: true });
}
