import { Onboard } from "@/components/Onboard";
import { CampusStep } from "@/components/forms/Onboarding";
import { requireUser, safeNext } from "@/server/auth/guards";
import { emailDomain } from "@/server/campus/domains";
import { listCampuses } from "@/server/campus/service";

/** Step 3: "Find your people. Pick your campus." */
export default async function CampusPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next) ?? undefined;
  const user = await requireUser("/welcome/campus");
  const campuses = await listCampuses();
  const email = user.schoolEmail ?? user.email;
  return (
    <Onboard step={3}>
      <h1>Find your people.<br />Pick your campus.</h1>
      <p className="sub">Your marketplace stays within your school.</p>
      <CampusStep
        campuses={campuses.map((c, i) => ({ id: c.id, name: c.name, shortName: c.shortName, city: c.city, image: c.imageKey ? `/media/${c.imageKey}` : null, domains: c.domains.map((d) => d.domain), hue: 200 + i * 47, colorPrimary: c.colorPrimary, colorAccent: c.colorAccent }))}
        current={user.campusId}
        lockedId={user.verifiedCampusId}
        emailDomain={emailDomain(email)}
        next={next}
      />
    </Onboard>
  );
}
