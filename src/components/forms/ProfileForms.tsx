"use client";

import { useActionState } from "react";
import { updateProfileAction, type FormState } from "@/app/actions/account";
import { availabilityAction } from "@/app/actions/marketplace";
import { CATEGORIES, CATEGORY_KEYS } from "@/lib/catalog";
import { SubmitButton } from "../client";
import { Alert, Icon } from "../ui";

type Profile = { firstName: string; lastInitial: string; year: string; major: string; bio: string; interests: string[] };

export function ProfileForm({ p }: { p: Profile }) {
  const [state, action] = useActionState<FormState, FormData>(updateProfileAction, null);
  return (
    <form action={action} className="form">
      <div className="two">
        <label className="field"><span>First name</span><input type="text" name="firstName" defaultValue={p.firstName} required maxLength={40} /></label>
        <label className="field"><span>Last initial</span><input type="text" name="lastInitial" defaultValue={p.lastInitial} maxLength={1} /></label>
      </div>
      <div className="two">
        <label className="field">
          <span>Year</span>
          <select name="year" defaultValue={p.year}>
            <option value="">—</option>
            {["Freshman", "Sophomore", "Junior", "Senior", "Graduate"].map((y) => <option key={y}>{y}</option>)}
          </select>
        </label>
        <label className="field"><span>Major</span><input type="text" name="major" defaultValue={p.major} maxLength={60} /></label>
      </div>
      <label className="field"><span>Bio</span><textarea name="bio" rows={3} defaultValue={p.bio} maxLength={400} placeholder="What you're into, what you offer…" /></label>
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="field-label" style={{ marginBottom: 6 }}>Interests</legend>
        <div className="check-grid">
          {CATEGORY_KEYS.map((k) => (
            <label key={k}>
              <input type="checkbox" name="interests" value={k} defaultChecked={p.interests.includes(k)} />
              <Icon name={CATEGORIES[k].icon} />
              {CATEGORIES[k].label}
            </label>
          ))}
        </div>
        <small>Interests move matching services to the front of Discover.</small>
      </fieldset>
      <Alert state={state} />
      <SubmitButton className="btn" pendingText="Saving…">Save profile</SubmitButton>
    </form>
  );
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export function AvailabilityForm({ windows, tzLabel }: { windows: { weekday: number; startMinute: number; endMinute: number }[]; tzLabel: string }) {
  const [state, action] = useActionState<FormState, FormData>(availabilityAction, null);
  const days = new Set(windows.map((w) => w.weekday));
  const first = windows[0];
  return (
    <form action={action} className="form" style={{ gap: 10 }}>
      <div className="check-grid" role="group" aria-label="Days">
        {DAYS.map((d, i) => (
          <label key={d}><input type="checkbox" name="days" value={i} defaultChecked={days.has(i)} />{d}</label>
        ))}
      </div>
      <div className="two">
        <label className="field"><span>From</span><input type="time" name="start" defaultValue={first ? hhmm(first.startMinute) : "14:00"} required /></label>
        <label className="field"><span>To</span><input type="time" name="end" defaultValue={first ? hhmm(first.endMinute) : "18:00"} required /></label>
      </div>
      <small className="sub">Times are in campus time ({tzLabel}). Customers can only request times inside these hours that don&apos;t overlap a confirmed booking.</small>
      <Alert state={state} />
      <SubmitButton className="btn sm ghost" pendingText="Saving…">Save availability</SubmitButton>
    </form>
  );
}
