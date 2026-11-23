"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { EmailStart } from "./forms/Onboarding";
import { Icon } from "./ui";

/** Active browsing time before the sign-in prompt appears. */
const PROMPT_AFTER_MS = 10 * 60_000;
/** After the X, don't prompt again for this long (asking to request still opens it). */
const SNOOZE_MS = 24 * 60 * 60_000;
/** Counts as "active" if the person scrolled/tapped/typed within this window. */
const IDLE_MS = 30_000;

const K_TIME = "servedu:guestBrowseMs";
const K_SNOOZE = "servedu:signinSnoozedUntil";
const EVENT = "servedu:signin";

const read = (s: Storage | undefined, k: string) => {
  try {
    return Number(s?.getItem(k) ?? 0) || 0;
  } catch {
    return 0;
  }
};
const write = (s: Storage | undefined, k: string, v: number) => {
  try {
    s?.setItem(k, String(v));
  } catch {}
};
const session = () => (typeof window === "undefined" ? undefined : window.sessionStorage);
const local = () => (typeof window === "undefined" ? undefined : window.localStorage);

/** Ask the guest prompt to open (e.g. "Sign in to request"). Returns false if no prompt is mounted. */
export function openSignIn(next?: string, reason?: string): boolean {
  const e = new CustomEvent(EVENT, { detail: { next, reason }, cancelable: true });
  window.dispatchEvent(e);
  return e.defaultPrevented;
}

/**
 * Guests browse freely. After 10 minutes of active browsing a dismissible
 * sign-in sheet slides up; X (or Esc / tapping outside) closes it for a day.
 * Requesting a service always needs an account, and opens the same sheet.
 */
export function GuestSignIn() {
  const path = usePathname();
  const [open, setOpen] = useState<{ next?: string; reason?: string } | null>(null);
  const lastActive = useRef(Date.now());
  const dialog = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  const suppressed = path.startsWith("/profile") || path.startsWith("/welcome");

  const show = useCallback((o: { next?: string; reason?: string }) => {
    opener.current = document.activeElement;
    setOpen(o);
  }, []);

  const close = useCallback(() => {
    setOpen((o) => {
      if (o && !o.reason) write(local(), K_SNOOZE, Date.now() + SNOOZE_MS); // only the timed prompt snoozes
      return null;
    });
    (opener.current as HTMLElement | null)?.focus?.();
  }, []);

  // Explicit requests (e.g. "Sign in to request").
  useEffect(() => {
    const on = (e: Event) => {
      e.preventDefault();
      show((e as CustomEvent).detail ?? {});
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, [show]);

  // Track active browsing time across pages in this visit.
  useEffect(() => {
    const mark = () => (lastActive.current = Date.now());
    const opts = { passive: true, capture: true } as const;
    ["scroll", "pointerdown", "keydown", "wheel", "touchmove"].forEach((t) => window.addEventListener(t, mark, opts));
    const tick = setInterval(() => {
      if (document.visibilityState !== "visible" || Date.now() - lastActive.current > IDLE_MS) return;
      const total = read(session(), K_TIME) + 1000;
      write(session(), K_TIME, total);
      if (total >= PROMPT_AFTER_MS && !suppressed && Date.now() > read(local(), K_SNOOZE)) {
        setOpen((o) => o ?? { next: window.location.pathname });
      }
    }, 1000);
    return () => {
      clearInterval(tick);
      ["scroll", "pointerdown", "keydown", "wheel", "touchmove"].forEach((t) => window.removeEventListener(t, mark, opts));
    };
  }, [suppressed]);

  // Dialog behavior: focus inside, Esc closes, keep Tab inside, lock page scroll.
  useEffect(() => {
    if (!open) return;
    const el = dialog.current;
    el?.querySelector<HTMLElement>("input, button")?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") return close();
      if (e.key !== "Tab" || !el) return;
      const f = [...el.querySelectorAll<HTMLElement>("button, input, a[href], select, textarea")].filter((x) => !x.hasAttribute("disabled"));
      if (!f.length) return;
      const [first, last] = [f[0], f[f.length - 1]];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", key);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", key);
      document.body.style.overflow = prev;
    };
  }, [open, close]);

  if (!open) return null;
  const forRequest = open.reason === "request";
  return (
    <div className="signin-scrim" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="signin-sheet" role="dialog" aria-modal="true" aria-labelledby="signin-title" ref={dialog}>
        <button className="icon-btn signin-x" aria-label="Close, keep browsing" onClick={close}><Icon name="x" /></button>
        <div className="signin-head">
          <h2 id="signin-title">{forRequest ? "Sign in to request" : "Campus talent. Student trusted."}</h2>
          <p className="sub">
            {forRequest
              ? "Requests are only between verified students. Enter your school email and we'll send you a code."
              : "Sign in with your school email to save services, message providers and book. Or keep browsing."}
          </p>
        </div>
        <EmailStart next={open.next} autoFocus />
        {!forRequest && <button type="button" className="link signin-later" onClick={close}>Not now, keep browsing</button>}
      </div>
    </div>
  );
}

/** "Sign in to request" for guests: opens the sheet; falls back to the Profile page link. */
export function SignInToRequest({ href, next, children }: { href: string; next: string; children: React.ReactNode }) {
  return (
    <a className="btn" href={href} onClick={(e) => { if (openSignIn(next, "request")) e.preventDefault(); }}>
      {children}
    </a>
  );
}
