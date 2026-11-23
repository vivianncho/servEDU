"use client";

import { useActionState, useState } from "react";
import { blockAction, reportAction } from "@/app/actions/marketplace";
import type { FormState } from "@/app/actions/account";
import { SubmitButton } from "../client";
import { Alert, Icon } from "../ui";

// Mirrors REPORT_REASONS in src/server/safety/reports.ts (validated there).
const REASONS: [string, string][] = [
  ["SAFETY", "Safety concern"],
  ["HARASSMENT", "Harassment or hate"],
  ["SCAM", "Scam, spam or off-platform payment pressure"],
  ["INAPPROPRIATE", "Inappropriate photos or content"],
  ["NOT_STUDENT", "Not a student / fake profile"],
  ["OTHER", "Something else"],
];

export function ReportButton({ targetType, targetId, label = "Report", compact }: { targetType: "USER" | "LISTING" | "MESSAGE" | "REVIEW"; targetId: string; label?: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, act] = useActionState<FormState, FormData>(reportAction, null);
  if (state?.message) return <p className="alert ok" role="status">{state.message}</p>;
  return (
    <>
      <button type="button" className={compact ? "link sm" : "btn sm ghost"} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon name="flag" />{label}
      </button>
      {open && (
        <form action={act} className="panel report-form">
          <input type="hidden" name="targetType" value={targetType} />
          <input type="hidden" name="targetId" value={targetId} />
          <b>What&apos;s wrong?</b>
          <div className="radio-list">
            {REASONS.map(([k, t], i) => (
              <label key={k}><input type="radio" name="reason" value={k} defaultChecked={i === 0} required /> {t}</label>
            ))}
          </div>
          <textarea name="details" rows={2} maxLength={1000} placeholder="Details (optional). Only our team sees this." />
          <p className="sub" style={{ margin: 0 }}>The person isn&apos;t told who reported them. In an emergency call 911 or campus safety.</p>
          <Alert state={state} />
          <div className="btn-row">
            <SubmitButton className="btn sm danger" pendingText="Sending…">Send report</SubmitButton>
            <button type="button" className="btn sm ghost" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </form>
      )}
    </>
  );
}

/** Block / unblock with an inline confirmation step (no browser dialogs). */
export function BlockButton({ userId, name, blocked }: { userId: string; name: string; blocked: boolean }) {
  const [confirming, setConfirming] = useState(false);
  if (blocked) {
    return (
      <form action={blockAction}>
        <input type="hidden" name="userId" value={userId} />
        <input type="hidden" name="op" value="unblock" />
        <SubmitButton className="btn sm ghost" pendingText="…">Unblock {name}</SubmitButton>
      </form>
    );
  }
  if (!confirming) {
    return <button type="button" className="btn sm ghost" onClick={() => setConfirming(true)}><Icon name="ban" />Block</button>;
  }
  return (
    <form action={blockAction} className="panel">
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="op" value="block" />
      <b>Block {name}?</b>
      <span className="sub">You won&apos;t see each other&apos;s services, and neither of you can book or message the other. They aren&apos;t notified.</span>
      <div className="btn-row">
        <SubmitButton className="btn sm danger" pendingText="Blocking…">Block</SubmitButton>
        <button type="button" className="btn sm ghost" onClick={() => setConfirming(false)}>Cancel</button>
      </div>
    </form>
  );
}
