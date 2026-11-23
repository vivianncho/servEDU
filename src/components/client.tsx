"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/app/actions/account";
import { Alert, Icon } from "./ui";

type SubmitProps = { children: React.ReactNode; className?: string; pendingText?: string; name?: string; value?: string; disabled?: boolean };

/** Submit with a pending state. With name/value, only the clicked button shows "pending". */
export function SubmitButton({ children, className = "btn", pendingText, name, value, disabled }: SubmitProps) {
  const { pending, data } = useFormStatus();
  const mine = pending && (!name || data?.get(name) === value);
  return (
    <button className={className} disabled={pending || disabled} aria-busy={mine} name={name} value={value}>
      {mine ? (pendingText ?? "Working…") : children}
    </button>
  );
}

/** Generic form bound to a (FormState) server action, with an inline result message. */
export function ActionForm({
  action,
  children,
  className = "form",
  resetOnSuccess,
}: {
  action: (s: FormState, fd: FormData) => Promise<FormState>;
  children: React.ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const [state, act] = useActionState<FormState, FormData>(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (resetOnSuccess && state?.message) ref.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <form ref={ref} action={act} className={className}>
      {children}
      <Alert state={state} />
    </form>
  );
}

/** Re-fetch server data while the tab is visible (message threads, booking status). */
export function AutoRefresh({ everyMs = 10_000 }: { everyMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && router.refresh(), everyMs);
    return () => clearInterval(t);
  }, [router, everyMs]);
  return null;
}

/** Back to wherever the user came from; falls back to a sensible page on a direct visit. */
export function BackButton({ fallback = "/discover" }: { fallback?: string }) {
  const router = useRouter();
  return (
    <button
      className="icon-btn"
      aria-label="Back"
      onClick={() => (window.history.length > 1 ? router.back() : router.push(fallback))}
    >
      <Icon name="back" />
    </button>
  );
}
