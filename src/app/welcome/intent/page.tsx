import { Onboard } from "@/components/Onboard";
import { IntentStep } from "@/components/forms/Onboarding";
import { requireUser, safeNext } from "@/server/auth/guards";

/** Step 6: "How will you ServEDU?" */
export default async function IntentPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next) ?? undefined;
  const user = await requireUser("/welcome/intent");
  const q = next ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <Onboard step={6} back={`/welcome/interests${q}`}>
      <h1>How will you<br />ServEDU?</h1>
      <p className="sub">There&apos;s more than one way to be part of campus.</p>
      <IntentStep initial={user.providerMode ? "BOTH" : "BROWSE"} next={next} />
    </Onboard>
  );
}
