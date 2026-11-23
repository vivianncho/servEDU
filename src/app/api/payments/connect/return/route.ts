import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth/guards";
import { refreshPayouts } from "@/server/payments/service";

export const runtime = "nodejs";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) redirect("/profile");
  const enabled = await refreshPayouts(user.id);
  redirect(`/profile?payouts=${enabled ? "ready" : "pending"}#payouts`);
}
