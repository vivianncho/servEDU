import Link from "next/link";
import { cookies } from "next/headers";
import { setThemeAction, signOutAction } from "@/app/actions/account";
import { BackButton } from "@/components/client";
import { ManualReview, SchoolForm, VerifyEmail } from "@/components/forms/AccountForms";
import { BlockButton } from "@/components/forms/SafetyForms";
import { Avatar, Icon, VerifiedBadge } from "@/components/ui";
import { isVerifiedStudent, requireUser, safeNext } from "@/server/auth/guards";
import { maskEmail } from "@/server/campus/domains";
import { listCampuses } from "@/server/campus/service";
import { blockedUsers } from "@/server/safety/blocks";
import { latestManualReview, pendingVerification } from "@/server/verification/service";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ next?: string; verify?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next) ?? undefined;
  const user = await requireUser("/profile/settings");
  const verified = isVerifiedStudent(user);
  const [campuses, blocks] = await Promise.all([listCampuses(), blockedUsers(user)]);
  const chosen = user.campusId ? campuses.find((c) => c.id === user.campusId) : undefined;
  const [pending, manual] = await Promise.all([
    !verified && chosen ? pendingVerification(user.id) : null,
    !verified && chosen ? latestManualReview(user.id, chosen.id) : null,
  ]);
  const theme = (await cookies()).get("servedu_theme")?.value ?? "system";

  return (
    <main className="view">
      <div className="row-line" style={{ marginBottom: 8 }}><BackButton fallback="/profile" /><span /></div>
      <h1 className="page-h">Settings</h1>

      {sp.verify && !verified && (
        <p className="alert ok" role="status" style={{ marginTop: 8 }}>
          <b>Verify you&apos;re a student to continue.</b> Only verified students can request or offer services.
        </p>
      )}

      <div className="block-h" id="verify">Student verification</div>
      {verified ? (
        <section className="verify done">
          <div className="gate">
            <VerifiedBadge method={user.studentVerificationMethod} />
            <span className="sub">
              {user.studentVerificationMethod === "MANUAL_REVIEW" ? "Reviewed by the ServEDU team" : maskEmail(user.schoolEmail ?? "")} · {user.verifiedCampus.name}
            </span>
          </div>
          <p className="sub">A verified school email means someone can access that inbox. It isn&apos;t an identity or background check.</p>
        </section>
      ) : chosen ? (
        <section className="verify">
          <div className="gate">
            <b>Confirm your {chosen.shortName} email</b>
            <span className="sub">Browsing is open to everyone. Requesting or offering a service needs a verified school email.</span>
          </div>
          <VerifyEmail campusShort={chosen.shortName} domains={chosen.domains.map((d) => d.domain)} pendingEmail={pending?.email ?? null} next={next} />
          <ManualReview
            campusName={chosen.shortName}
            accountEmail={user.email}
            emailVerified={!!user.emailVerifiedAt}
            request={manual ? { status: manual.status, note: manual.note, decisionNote: manual.decisionNote, createdAt: manual.createdAt.toISOString() } : null}
          />
        </section>
      ) : (
        <p className="note">Pick your school below first.</p>
      )}

      <div className="block-h" id="school">School</div>
      <SchoolForm campuses={campuses} currentId={user.campusId} verifiedId={user.verifiedCampusId} />
      <p className="sub" style={{ marginTop: 6 }}>Discover and Search only show services from verified students at this school.</p>

      <div className="block-h">Profile</div>
      <div className="set-list">
        <Link className="set-row" href="/profile/edit"><Icon name="user" /><span>Edit profile &amp; interests</span><span /><Icon name="next" /></Link>
        <Link className="set-row" href="/profile/availability"><Icon name="calendar" /><span>Availability</span><span /><Icon name="next" /></Link>
        <form action={setThemeAction} className="set-row">
          <Icon name="moon" /><span>Appearance</span>
          <span className="theme-switch">
            <button name="theme" value="light" aria-pressed={theme === "light"}>Light</button>/
            <button name="theme" value="dark" aria-pressed={theme === "dark"}>Dark</button>/
            <button name="theme" value="system" aria-pressed={theme === "system"}>Device</button>
          </span>
          <span />
        </form>
      </div>

      {blocks.length > 0 && (
        <>
          <div className="block-h">Blocked</div>
          <div className="list">
            {blocks.map(({ blocked: b }) => (
              <div key={b.id} className="panel row-line">
                <span style={{ display: "flex", gap: 10, alignItems: "center", color: "var(--ink)" }}><Avatar p={b} size="sm" />{b.firstName} {b.lastInitial && `${b.lastInitial}.`}</span>
                <BlockButton userId={b.id} name={b.firstName} blocked />
              </div>
            ))}
          </div>
        </>
      )}

      <div className="block-h">Account</div>
      <div className="set-list">
        <div className="set-row"><Icon name="mail" /><span>Sign-in email</span><span className="v">{user.email}</span><span /></div>
        {user.isAdmin && <Link className="set-row" href="/admin"><Icon name="shield" /><span>Admin console</span><span /><Icon name="next" /></Link>}
      </div>
      <form action={signOutAction} style={{ marginTop: 18 }}><button className="link danger">Sign out</button></form>
    </main>
  );
}
