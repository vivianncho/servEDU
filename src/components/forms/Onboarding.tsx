"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import {
  confirmLoginAction,
  onboardCampusAction,
  onboardInterestsAction,
  onboardIntentAction,
  onboardNameAction,
  resendLoginCodeAction,
  sendLoginCodeAction,
  type FormState,
} from "@/app/actions/account";
import { CATEGORIES, CATEGORY_KEYS } from "@/lib/catalog";
import { campusThemeCss, schoolSwatch } from "@/lib/theme";
import { SubmitButton } from "../client";
import { Alert, Art, Avatar, Icon } from "../ui";

const Next = ({ next }: { next?: string }) => (next ? <input type="hidden" name="next" value={next} /> : null);

/** Step 1 (also the guest sign-in sheet): email → code. */
export function EmailStart({ next, autoFocus }: { next?: string; autoFocus?: boolean }) {
  const [state, act] = useActionState<FormState, FormData>(sendLoginCodeAction, null);
  return (
    <form action={act} className="form">
      <Next next={next} />
      <label className="field">
        <span>School email</span>
        <input type="email" name="email" placeholder="you@school.edu" autoComplete="email" inputMode="email" required autoFocus={autoFocus} />
      </label>
      <div className="shield-note"><Icon name="shieldcheck" />We&apos;ll send a 6-digit code. No password needed.</div>
      <p className="sub" style={{ fontSize: 12 }}>
        No school email yet? Use any email. You can browse now and ask for a student review later. By continuing, you agree to our Terms and Privacy Policy.
      </p>
      <Alert state={state} />
      <SubmitButton className="btn block" pendingText="Sending code…">Continue</SubmitButton>
    </form>
  );
}

/** Step 2: six boxes over one real input (paste + SMS/email autofill work). Submits when complete. */
export function CodeStep({ email, next, devCode }: { email: string; next?: string; devCode?: string }) {
  const [state, act] = useActionState<FormState, FormData>(confirmLoginAction, null);
  const [resend, doResend] = useActionState<FormState, FormData>(resendLoginCodeAction, null);
  const [code, setCode] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const shownDev = resend?.devCode ?? devCode;

  useEffect(() => {
    if (code.length === 6) form.current?.requestSubmit();
  }, [code]);
  useEffect(() => {
    if (state?.error) setCode("");
  }, [state]);

  return (
    <>
      <form ref={form} action={act} className="form" style={{ gap: 6 }}>
        <Next next={next} />
        <label className="code-boxes" onClick={() => input.current?.focus()}>
          <span className="sr">6-digit code</span>
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} className={i === Math.min(code.length, 5) ? "cur" : ""} aria-hidden="true">{code[i] ?? ""}</span>
          ))}
          <input
            ref={input} name="code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required autoFocus aria-label="6-digit code"
          />
        </label>
        <Alert state={state} />
        {shownDev && <p className="alert dev">Dev mode, no email is sent. Your code is <b>{shownDev}</b>.</p>}
        <div className="row-line" style={{ justifyContent: "flex-start", gap: 6, marginTop: 6 }}>
          <span className="sub" style={{ color: "var(--ink)", fontWeight: 600 }}>Didn&apos;t get it?</span>
          <button type="submit" form="resend" className="text-link" style={{ background: "none", border: 0, padding: 0 }}>Resend code</button>
        </div>
        {resend?.message && <p className="ok-text">{resend.message}</p>}
        {resend?.error && <Alert state={resend} />}
        <SubmitButton className="btn block" pendingText="Checking…" disabled={code.length < 6}>Continue</SubmitButton>
      </form>
      <form id="resend" action={doResend} hidden>
        <input type="hidden" name="email" value={email} />
      </form>
    </>
  );
}

type Campus = { id: string; name: string; shortName: string; city: string; image: string | null; domains: string[]; hue: number; colorPrimary: string; colorAccent: string };

/** Step 3: pick (or confirm) the campus. A verified student's campus is fixed by their email. */
export function CampusStep({ campuses, current, lockedId, emailDomain, next }: { campuses: Campus[]; current: string | null; lockedId: string | null; emailDomain: string | null; next?: string }) {
  const [state, act] = useActionState<FormState, FormData>(onboardCampusAction, null);
  const [q, setQ] = useState(lockedId ? campuses.find((c) => c.id === lockedId)?.name ?? "" : "");
  const [picked, setPicked] = useState(lockedId ?? current ?? "");
  // Preview the picked school's colors across the whole app right away.
  useEffect(() => {
    const c = campuses.find((x) => x.id === picked);
    if (!c) return;
    const el = document.createElement("style");
    el.id = "campus-preview";
    el.textContent = campusThemeCss(c.colorPrimary, c.colorAccent);
    document.head.appendChild(el);
    return () => el.remove();
  }, [picked, campuses]);
  const shown = useMemo(() => {
    if (lockedId) return campuses.filter((c) => c.id === lockedId);
    const n = q.trim().toLowerCase();
    return n ? campuses.filter((c) => `${c.name} ${c.shortName} ${c.city} ${c.domains.join(" ")}`.toLowerCase().includes(n)) : campuses;
  }, [campuses, q, lockedId]);
  return (
    <form action={act} className="form">
      <Next next={next} />
      <label className="field">
        <span>Find your school</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Start typing your school" readOnly={!!lockedId} />
      </label>
      <div className="campus-list" role="radiogroup" aria-label="Schools">
        {shown.map((c) => (
          <label key={c.id} className={`campus-card ${picked === c.id ? "on" : ""}`}>
            <input type="radio" name="campusId" value={c.id} checked={picked === c.id} onChange={() => setPicked(c.id)} required />
            {(picked === c.id || shown.length === 1) && (
              // eslint-disable-next-line @next/next/no-img-element
              <div className="campus-img">{c.image ? <img src={c.image} alt="" /> : <Art hue={c.hue} category="photography" />}</div>
            )}
            <b><span className="campus-dot" style={{ background: schoolSwatch(c.colorPrimary), boxShadow: `inset 0 0 0 3px ${c.colorAccent}` }} aria-hidden="true" />{c.name} {picked === c.id && <Icon name="check" />}</b>
            {c.city && <small>{c.city}</small>}
            {emailDomain && c.domains.includes(emailDomain) && <span className="ok-text">Matches your @{emailDomain} email</span>}
          </label>
        ))}
        {!shown.length && <p className="note">No school matches. ServEDU opens campus by campus.</p>}
      </div>
      <p className="sub">Need a different campus? Contact support.</p>
      <Alert state={state} />
      <SubmitButton className="btn block" pendingText="Saving…" disabled={!picked}>Continue</SubmitButton>
    </form>
  );
}

/** Profile photo with "Choose photo" (uploads immediately). */
export function PhotoPicker({ name, avatar }: { name: string; avatar: { avatarKey: string | null; avatarHue: number } }) {
  const [key, setKey] = useState(avatar.avatarKey);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const router = useRouter();

  async function upload(f: File) {
    setBusy(true);
    setErr(null);
    try {
      const fd = new FormData();
      fd.append("file", await downscale(f), "avatar.jpg");
      const res = await fetch("/api/me/avatar", { method: "POST", body: fd });
      const body = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !body.url) throw new Error(body.error ?? "Upload failed.");
      setKey(body.url.replace(/^\/media\//, ""));
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
      <div className="photo-pick">
        <Avatar p={{ firstName: name || "?", avatarHue: avatar.avatarHue, avatarKey: key }} size="xl" />
        <button type="button" onClick={() => file.current?.click()} disabled={busy}><Icon name="camera" />{busy ? "Uploading…" : key ? "Change photo" : "Choose photo"}</button>
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
        {err && <p className="alert error">{err}</p>}
      </div>
  );
}

/** Step 4: first name + optional photo (uploads right away). */
export function YouStep({ firstName, avatar, next, verifiedLine }: { firstName: string; avatar: { avatarKey: string | null; avatarHue: number }; next?: string; verifiedLine: React.ReactNode }) {
  const [state, act] = useActionState<FormState, FormData>(onboardNameAction, null);
  const [name, setName] = useState(firstName);
  return (
    <form action={act} className="form">
      <Next next={next} />
      <PhotoPicker name={name} avatar={avatar} />
      <label className="field">
        <span>First name</span>
        <input type="text" name="firstName" value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" maxLength={40} required />
      </label>
      {verifiedLine}
      <Alert state={state} />
      <SubmitButton className="btn block" pendingText="Saving…">Continue</SubmitButton>
    </form>
  );
}

/** Square-crop and shrink a photo before upload (fast on phones). */
async function downscale(f: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(f);
    const side = Math.min(bmp.width, bmp.height);
    const size = Math.min(640, side);
    const c = document.createElement("canvas");
    c.width = c.height = size;
    c.getContext("2d")!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size);
    bmp.close();
    return await new Promise<Blob>((res) => c.toBlob((b) => res(b ?? f), "image/jpeg", 0.88));
  } catch {
    return f;
  }
}

/** Step 5: interests. */
export function InterestsStep({ selected, next }: { selected: string[]; next?: string }) {
  const [state, act] = useActionState<FormState, FormData>(onboardInterestsAction, null);
  const [on, setOn] = useState(new Set(selected));
  const toggle = (k: string) => setOn((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const count = on.size;
  return (
    <form action={act} className="form">
      <Next next={next} />
      <div className="interest-grid" role="group" aria-label="Interests">
        {[...CATEGORY_KEYS.filter((k) => !("extra" in CATEGORIES[k]) || on.has(k)), "new" as const].map((k) => (
          <label key={k}>
            <input type="checkbox" name="interests" value={k} checked={on.has(k)} onChange={() => toggle(k)} />
            {k === "new" ? "Something new" : CATEGORIES[k].label}
          </label>
        ))}
      </div>
      <p className="ok-text" aria-live="polite">{count ? `${count} interest${count === 1 ? "" : "s"} selected${count >= 3 ? " · a good place to start" : ""}` : "Pick a few, or skip for now"}</p>
      <Alert state={state} />
      <SubmitButton className="btn block" pendingText="Saving…">Continue</SubmitButton>
    </form>
  );
}

/** Step 6: how they'll use ServEDU. */
export function IntentStep({ initial, next }: { initial: "BROWSE" | "OFFER" | "BOTH"; next?: string }) {
  const [state, act] = useActionState<FormState, FormData>(onboardIntentAction, null);
  const opts = [
    ["BROWSE", "Browse", "Find and book student services.", "search"],
    ["OFFER", "Offer", "Share a skill and take bookings.", "briefcase"],
    ["BOTH", "Both", "A little help. A little hustle.", "sparkle"],
  ] as const;
  return (
    <form action={act} className="form">
      <Next next={next} />
      <div className="list" role="radiogroup" aria-label="How will you use ServEDU">
        {opts.map(([v, t, d, icon]) => (
          <label key={v} className="choice">
            <span className="ico"><Icon name={icon} /></span>
            <span><b>{t}</b><small>{d}</small></span>
            <input type="radio" name="intent" value={v} defaultChecked={v === initial} required />
          </label>
        ))}
      </div>
      <p className="sub">One account. Turn Provider mode on whenever you like.</p>
      <Alert state={state} />
      <SubmitButton className="btn block" pendingText="Setting up…">Let&apos;s go</SubmitButton>
    </form>
  );
}
