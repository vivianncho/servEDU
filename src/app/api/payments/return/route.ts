import { redirect } from "next/navigation";
import { recordCheckout } from "@/server/payments/service";

export const runtime = "nodejs";

/** Stripe sends the customer here after paying. Record it now (the webhook may arrive later). */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const booking = url.searchParams.get("booking") ?? "";
  const session = url.searchParams.get("session_id") ?? "";
  if (session) {
    try {
      await recordCheckout(session);
    } catch (e) {
      console.error("[payments] return sync failed (webhook will retry):", e);
    }
  }
  redirect(/^[a-z0-9]+$/.test(booking) ? `/bookings/${booking}?paid=1` : "/bookings");
}
