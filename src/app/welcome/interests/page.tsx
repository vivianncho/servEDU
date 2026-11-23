import { Onboard } from "@/components/Onboard";
import { InterestsStep } from "@/components/forms/Onboarding";
import { splitList } from "@/lib/catalog";
import { requireUser, safeNext } from "@/server/auth/guards";

/** Step 5: "What's your campus thing?" */
export default async function InterestsPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next) ?? undefined;
  const user = await requireUser("/welcome/interests");
  const q = next ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <Onboard step={5} back={`/welcome/you${q}`}>
      <h1>What&apos;s your<br />campus thing?</h1>
      <p className="sub">Pick a few interests. We&apos;ll make your feed feel like you. You can change these any time.</p>
      <InterestsStep selected={splitList(user.interests, ",")} next={next} />
    </Onboard>
  );
}
