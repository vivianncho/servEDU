import { addCampusAction, addDomainAction, campusActiveAction, campusColorsAction, removeDomainAction } from "@/app/actions/admin";
import { ActionForm, SubmitButton } from "@/components/client";
import { campusesWithDomains } from "@/server/admin/service";

const US_ZONES = ["America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu"];

export default async function SchoolsPage() {
  const campuses = await campusesWithDomains();
  return (
    <>
      <h1 className="page-h">Schools &amp; email domains</h1>
      <p className="sub">
        Each school&apos;s colors theme the app for everyone browsing it. A student is verified only when their email&apos;s domain exactly matches one listed here (subdomains don&apos;t count). Add every domain the
        school issues to students, e.g. both <code>school.edu</code> and <code>students.school.edu</code>. Removing a domain stops new
        verifications; already-verified students keep their status.
      </p>
      <div className="list">
        {campuses.map((c) => (
          <div key={c.id} className="panel">
            <div className="row-line">
              <b>{c.name} <span className="sub">({c.shortName} · {c.timezone})</span></b>
              <span className={`pill ${c.active ? "ACCEPTED" : "COMPLETED"}`}>{c.active ? "shown" : "hidden"}</span>
            </div>
            <div className="sub">{c._count.verified} verified students · {c._count.listings} listings</div>
            <div className="chips">
              {c.domains.map((d) => (
                <ActionForm key={d.id} action={removeDomainAction} className="domain-chip">
                  <input type="hidden" name="domainId" value={d.id} />
                  @{d.domain}
                  <SubmitButton className="link sm" pendingText="…">remove</SubmitButton>
                </ActionForm>
              ))}
            </div>
            <ActionForm action={addDomainAction} className="inline-form" resetOnSuccess>
              <input type="hidden" name="campusId" value={c.id} />
              <input type="text" name="domain" placeholder="Add domain, e.g. students.school.edu" required aria-label={`Add domain to ${c.shortName}`} />
              <SubmitButton className="btn sm" pendingText="…">Add</SubmitButton>
            </ActionForm>
            <ActionForm action={campusColorsAction} className="inline-form color-form">
              <input type="hidden" name="campusId" value={c.id} />
              <label className="color-field"><input type="color" name="colorPrimary" defaultValue={c.colorPrimary} /> Primary</label>
              <label className="color-field"><input type="color" name="colorAccent" defaultValue={c.colorAccent} /> Accent</label>
              <SubmitButton className="btn sm" pendingText="…">Save colors</SubmitButton>
            </ActionForm>
            <ActionForm action={campusActiveAction}>
              <input type="hidden" name="campusId" value={c.id} />
              <input type="hidden" name="active" value={c.active ? "0" : "1"} />
              <SubmitButton className="btn sm ghost" pendingText="…">{c.active ? "Hide from school picker" : "Show in school picker"}</SubmitButton>
            </ActionForm>
          </div>
        ))}
      </div>
      <div className="section-h"><h2>Add a school</h2></div>
      <ActionForm action={addCampusAction} className="form panel" resetOnSuccess>
        <label className="field"><span>Full name</span><input type="text" name="name" required maxLength={100} placeholder="Northfield University" /></label>
        <div className="two">
          <label className="field"><span>Short name</span><input type="text" name="shortName" required maxLength={30} placeholder="Northfield" /></label>
          <label className="field">
            <span>Timezone</span>
            <select name="timezone" defaultValue="America/New_York">{US_ZONES.map((z) => <option key={z}>{z}</option>)}</select>
          </label>
        </div>
        <div className="two">
          <label className="field color-field"><span>Primary color</span><input type="color" name="colorPrimary" defaultValue="#173e78" /></label>
          <label className="field color-field"><span>Accent color</span><input type="color" name="colorAccent" defaultValue="#f5bb38" /></label>
        </div>
        <label className="field"><span>Student email domain</span><input type="text" name="domain" required placeholder="northfield.edu" /><small>Add more domains after creating it.</small></label>
        <SubmitButton className="btn" pendingText="Adding…">Add school</SubmitButton>
      </ActionForm>
    </>
  );
}
