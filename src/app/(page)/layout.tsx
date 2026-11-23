import { GuestSignIn } from "@/components/GuestSignIn";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth/guards";

/** Full-screen pages (detail, request, provider, booking) — no tab bar, like the prototype's sheets. */
export default async function PageLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (user && !user.onboardedAt) redirect("/welcome/campus");
  return (
    <>
      <div className="app" style={{ paddingBottom: 0 }}>{children}</div>
      {!user && <GuestSignIn />}
    </>
  );
}
