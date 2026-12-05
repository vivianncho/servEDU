import Link from "next/link";
import { pickCampusAction } from "@/app/actions/account";
import { schoolSwatch } from "@/lib/theme";
import type { CampusOption } from "@/server/campus/service";
import { SubmitButton } from "./client";
import { Icon } from "./ui";

/** First visit (guests): pick a school to browse. No account needed. */
export function SchoolPicker({ campuses }: { campuses: CampusOption[] }) {
  return (
    <div className="picker">
      <div className="title-block" style={{ margin: 0 }}>
        <div className="logo" style={{ fontFamily: "var(--font-display)", fontWeight: 800, fontSize: 24, color: "var(--ink)" }}>ServEDU</div>
        <h1 style={{ marginTop: 18 }}>Find your people.<br />Pick your campus.</h1>
        <p className="sub">Your marketplace stays within your school. Browse first, no account needed.</p>
      </div>
      <div className="school-list">
        {campuses.map((c) => (
          <form key={c.id} action={pickCampusAction}>
            <input type="hidden" name="campusId" value={c.id} />
            <SubmitButton className="school" pendingText={`Opening ${c.shortName}…`}>
              <span className="mono" aria-hidden="true" style={{ "--school": schoolSwatch(c.colorPrimary) } as React.CSSProperties}>{c.shortName[0]}</span>
              <span style={{ flex: 1 }}>
                <b>{c.name}</b>
                <small>{[c.city, c.domains.map((d) => "@" + d.domain).join(" · ")].filter(Boolean).join(" · ")}</small>
              </span>
              <Icon name="next" />
            </SubmitButton>
          </form>
        ))}
      </div>
      <Link className="btn outline block" href="/welcome"><Icon name="mail" />I have a school email, sign in</Link>
      <p className="tagline">Don&apos;t see your school? ServEDU opens campus by campus.</p>
    </div>
  );
}
