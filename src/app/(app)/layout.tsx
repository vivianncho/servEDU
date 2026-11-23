import { GuestSignIn } from "@/components/GuestSignIn";
import { TabBar } from "@/components/TabBar";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { TRIED_COOKIE } from "@/lib/guest";
import { db } from "@/lib/db";
import { getCurrentUser, isVerifiedStudent } from "@/server/auth/guards";

/** Tabbed shell: Discover · Search · Saved · Bookings · Profile. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (user && !user.onboardedAt) redirect("/welcome/campus"); // finish the 6-step setup first
  if (!user && !(await cookies()).has(TRIED_COOKIE)) redirect("/welcome"); // first visit: onboarding first (X skips it)
  const [pending, saved] = user
    ? await Promise.all([
        db.booking.count({ where: { OR: [{ providerId: user.id, status: "REQUESTED" }, { customerId: user.id, status: "RESCHEDULE_PROPOSED" }, { customerId: user.id, status: "ACCEPTED", payment: { status: "AWAITING_PAYMENT" } }] } }),
        db.savedListing.count({ where: { userId: user.id, listing: { status: "ACTIVE" } } }),
      ])
    : [0, 0];
  return (
    <>
      <div className="app">{children}</div>
      <TabBar pending={pending} saved={saved} needsVerify={!!user && !isVerifiedStudent(user)} />
      {!user && <GuestSignIn />}
    </>
  );
}
