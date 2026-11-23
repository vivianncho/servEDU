import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth/guards";
import { setupPayouts } from "@/server/payments/service";

export const runtime = "nodejs";

/** (Re)start payout onboarding. Also Stripe's refresh_url when an onboarding link expires. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) redirect("/profile");
  const r = await setupPayouts(user);
  redirect(r.ok ? r.url : `/profile?payouts=error#payouts`);
}
