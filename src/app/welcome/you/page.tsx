import { Onboard } from "@/components/Onboard";
import { YouStep } from "@/components/forms/Onboarding";
import { Icon, VerifiedBadge } from "@/components/ui";
import { isVerifiedStudent, requireUser, safeNext } from "@/server/auth/guards";

/** Step 4: "Let campus meet you." */
export default async function YouPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next) ?? undefined;
  const user = await requireUser("/welcome/you");
  const q = next ? `?next=${encodeURIComponent(next)}` : "";
  const verified = isVerifiedStudent(user);
  return (
    <Onboard step={4} back={`/welcome/campus${q}`}>
      <h1>Let campus<br />meet you.</h1>
      <p className="sub">A real first name and a friendly photo go a long way.</p>
      <YouStep
        firstName={user.firstName}
        avatar={{ avatarKey: user.avatarKey, avatarHue: user.avatarHue }}
        next={next}
        verifiedLine={
          <div className="shield-note" style={{ alignItems: "flex-start", marginTop: 8 }}>
            <Icon name="shieldcheck" />
            <div style={{ display: "grid", gap: 4 }}>
              {verified ? <VerifiedBadge method={user.studentVerificationMethod} /> : <span className="badge warn">Not verified yet</span>}
              <span>{user.campus?.name}{!verified && " · verify a school email or ask for a review in Profile to request services"}</span>
            </div>
          </div>
        }
      />
    </Onboard>
  );
}
