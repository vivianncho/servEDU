"use client";

import { useActionState, useState } from "react";
import {
  chooseCampusAction,
  confirmAccountCodeAction,
  confirmCodeAction,
  manualReviewAction,
  sendAccountCodeAction,
  sendCodeAction,
  type FormState,
} from "@/app/actions/account";
import { SubmitButton } from "../client";
import { Alert, Icon } from "../ui";

type Campus = { id: string; name: string };

/** School select. Warns when switching away from a verified school. */
export function SchoolForm({ campuses, currentId, verifiedId }: { campuses: Campus[]; currentId: string | null; verifiedId: string | null }) {
  const [state, action] = useActionState<FormState, FormData>(chooseCampusAction, null);
  const [picked, setPicked] = useState(currentId ?? "");
  const losing = !!verifiedId && picked !== verifiedId;
  return (
    <form action={action} className="form" style={{ gap: 8 }}>
      <div className="inline-form">
        <label className="sr" htmlFor="campusId">School</label>
        <select id="campusId" name="campusId" value={picked} onChange={(e) => setPicked(e.target.value)} required>
          <option value="" disabled>Choose your school…</option>
          {campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <SubmitButton className="btn sm" pendingText="Saving…">{currentId ? "Change" : "Save"}</SubmitButton>
      </div>
      {losing && <p className="alert error">Switching schools removes your verification. You&apos;ll need to verify with your new school&apos;s email before you can request or offer services.</p>}
      <Alert state={state} />
    </form>
  );
}

/** Steps 2–3: school email → 6-digit code. */
export function VerifyEmail({ campusShort, domains, pendingEmail, next }: { campusShort: string; domains: string[]; pendingEmail: string | null; next?: string }) {
  const [sendState, send] = useActionState<FormState, FormData>(sendCodeAction, null);
  const [codeState, confirm] = useActionState<FormState, FormData>(confirmCodeAction, null);
  const [lastSent, setLastSent] = useState<FormState>(null);
  const [view, setView] = useState<"email" | "code">(pendingEmail ? "code" : "email");
  // Switch to the code step each time a new code is sent successfully.
  if (sendState !== lastSent) {
    setLastSent(sendState);
    if (sendState?.email) setView("code");
  }
  const sentTo = sendState?.email ?? pendingEmail;
  const example = domains[0] ? `you@${domains[0]}` : "you@school.edu";

  if (view === "email" || !sentTo) {
    return (
      <form action={send} className="form" style={{ gap: 8 }}>
        <label className="field">
          <span>Your {campusShort} email</span>
          <input type="email" name="schoolEmail" placeholder={example} autoComplete="email" required />
          <small>Must end in {domains.map((d) => "@" + d).join(" or ")}. We email you a 6-digit code.</small>
        </label>
        <Alert state={sendState?.error ? sendState : null} />
        <SubmitButton className="btn" pendingText="Sending code…"><Icon name="mail" />Send code</SubmitButton>
        {sentTo && <button type="button" className="link" onClick={() => setView("code")}>I already have a code for {sentTo}</button>}
      </form>
    );
  }
  return (
    <div className="form" style={{ gap: 8 }}>
      <Alert state={sendState?.message ? sendState : { message: `Code sent to ${sentTo}.` }} />
      {sendState?.devCode && (
        <p className="alert dev">Dev mode, no email is sent. Your code is <b>{sendState.devCode}</b> (also printed in the server console).</p>
      )}
      <form action={confirm} className="form" style={{ gap: 8 }}>
        {next && <input type="hidden" name="next" value={next} />}
        <label className="field">
          <span>6-digit code</span>
          <input className="code-input" type="text" name="code" inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" required autoFocus />
          <small>Expires in 15 minutes. 5 tries.</small>
        </label>
        <Alert state={codeState} />
        <SubmitButton className="btn" pendingText="Checking…">Verify</SubmitButton>
      </form>
      <button type="button" className="link" onClick={() => setView("email")}>Use a different email or resend</button>
    </div>
  );
}

type ManualRequest = { status: string; note: string; decisionNote: string; createdAt: string } | null;

/**
 * Fallback for students without an approved school email: confirm the sign-in
 * email, then send a short note for an admin to review. No documents.
 */
export function ManualReview({ campusName, accountEmail, emailVerified, request }: { campusName: string; accountEmail: string; emailVerified: boolean; request: ManualRequest }) {
  const [open, setOpen] = useState(!!request);
  const [sendState, send] = useActionState<FormState, FormData>(sendAccountCodeAction, null);
  const [codeState, confirm] = useActionState<FormState, FormData>(confirmAccountCodeAction, null);
  const [noteState, submit] = useActionState<FormState, FormData>(manualReviewAction, null);
  const confirmed = emailVerified || !!codeState?.message;

  if (request?.status === "PENDING" || noteState?.message) {
    return (
      <div className="panel">
        <b><Icon name="clock" /> Student review pending</b>
        <span className="sub">
          We&apos;re reviewing your request for {campusName}{request ? ` (sent ${new Date(request.createdAt).toLocaleDateString()})` : ""}. We&apos;ll email {accountEmail} when it&apos;s done, usually within a day.
          If you get a school email in the meantime, verify it above and you&apos;re in right away.
        </span>
      </div>
    );
  }
  if (!open) {
    return <button type="button" className="link" onClick={() => setOpen(true)}>Don&apos;t have a {campusName} email yet?</button>;
  }
  return (
    <div className="panel" style={{ gap: 10 }}>
      <b>Ask for a manual review</b>
      <span className="sub">For new or transfer students whose school email isn&apos;t set up yet. An admin checks your request. Don&apos;t send ID photos or documents. We never ask for them.</span>
      {request?.status === "REJECTED" && (
        <p className="alert error" style={{ margin: 0 }}>Your last request wasn&apos;t approved: {request.decisionNote}. You can send a new one.</p>
      )}
      {!confirmed ? (
        <div className="form" style={{ gap: 8 }}>
          <div className="field-label">1. Confirm your sign-in email ({accountEmail})</div>
          {!sendState?.email ? (
            <form action={send}>
              <Alert state={sendState} />
              <SubmitButton className="btn sm" pendingText="Sending…"><Icon name="mail" />Email me a code</SubmitButton>
            </form>
          ) : (
            <form action={confirm} className="form" style={{ gap: 8 }}>
              {sendState.devCode && <p className="alert dev">Dev mode, no email is sent. Your code is <b>{sendState.devCode}</b>.</p>}
              <label className="field">
                <span>6-digit code</span>
                <input className="code-input" type="text" name="code" inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" required />
              </label>
              <Alert state={codeState} />
              <SubmitButton className="btn sm" pendingText="Checking…">Confirm email</SubmitButton>
            </form>
          )}
        </div>
      ) : (
        <form action={submit} className="form" style={{ gap: 8 }}>
          <label className="field">
            <span>{emailVerified ? "" : "2. "}Tell us about your enrollment</span>
            <textarea name="note" rows={3} minLength={20} maxLength={500} required placeholder="e.g. I'm a transfer student starting this term; my school email activates on the 25th. I'm in the Class of 2028." />
            <small>At least 20 characters. Only admins see this.</small>
          </label>
          <Alert state={noteState} />
          <SubmitButton className="btn sm" pendingText="Sending…">Send for review</SubmitButton>
        </form>
      )}
    </div>
  );
}
