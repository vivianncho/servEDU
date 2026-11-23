import { redirect } from "next/navigation";
import { tryItOutAction } from "@/app/actions/account";
import { Onboard } from "@/components/Onboard";
import { EmailStart } from "@/components/forms/Onboarding";
import { Art, Thumb } from "@/components/ui";
import { db } from "@/lib/db";
import { toMediaView } from "@/lib/media";
import { getCurrentUser, safeNext } from "@/server/auth/guards";

/** Step 1: "Campus talent. Student trusted." + school email. */
export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next) ?? undefined;
  const user = await getCurrentUser();
  if (user) redirect(user.onboardedAt ? (next ?? "/discover") : `/welcome/campus${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  const photos = await db.listingMedia.findMany({ where: { kind: "IMAGE", position: 0 }, take: 3, orderBy: { createdAt: "asc" } });
  return (
    <Onboard step={1}>
      <h1>Campus talent.<br />Student trusted.</h1>
      <p className="sub">Discover trusted student services on your campus.</p>
      <div className="collage" aria-hidden="true">
        {[0, 1, 2].map((i) => (photos[i] ? <Thumb key={i} media={toMediaView(photos[i])} hue={0} category="hair" /> : <Art key={i} hue={200 + i * 40} category={["hair", "photography", "tutoring"][i]} />))}
      </div>
      <h2>Start with your school email</h2>
      <EmailStart next={next} />
      <form action={tryItOutAction} className="try-first">
        {next && <input type="hidden" name="next" value={next} />}
        <button className="btn ghost">Try it out first</button>
        <p className="sub">Browse services now. Sign in when you want to book.</p>
      </form>
    </Onboard>
  );
}
