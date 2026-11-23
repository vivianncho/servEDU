"use client";

import { useCallback, useRef, useState, useTransition } from "react";
import { toggleSaveAction } from "@/app/actions/marketplace";

export type Toast = { msg: string; href?: string; action?: string } | null;

/** Optimistic save/unsave with rollback on failure. */
export function useSave(initial: Record<string, boolean>) {
  const [saved, setSaved] = useState(initial);
  const [toast, setToastState] = useState<Toast>(null);
  const [, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const showToast = useCallback((t: Toast) => {
    setToastState(t);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToastState(null), 3200);
  }, []);

  const toggle = useCallback(
    (id: string, title: string, forceOn = false) => {
      const next = forceOn ? true : !saved[id];
      if (forceOn && saved[id]) return true;
      setSaved((s) => ({ ...s, [id]: next }));
      showToast(next ? { msg: `Saved ${title}`, href: "/saved", action: "View saved" } : { msg: `Removed ${title} from Saved` });
      start(async () => {
        const r = await toggleSaveAction(id, next);
        if (!r.ok) {
          setSaved((s) => ({ ...s, [id]: !next }));
          showToast(r.needsSignIn ? { msg: r.error ?? "Sign in to save.", href: "/profile", action: "Sign in" } : { msg: r.error ?? "Couldn't save." });
        }
      });
      return next;
    },
    [saved, showToast],
  );

  return { saved, toggle, toast, showToast };
}
