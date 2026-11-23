"use client";

import { Toast } from "./Toast";
import { Icon } from "./ui";
import { useSave } from "./useSave";

export function HeartButton({ id, title, initial }: { id: string; title: string; initial: boolean }) {
  const { saved, toggle, toast } = useSave({ [id]: initial });
  const on = !!saved[id];
  return (
    <>
      <button className="icon-btn" aria-pressed={on} aria-label={on ? "Remove from saved" : "Save"} style={{ color: "var(--gold)" }} onClick={() => toggle(id, title)}>
        <Icon name="heart" fill={on} />
      </button>
      <Toast toast={toast} />
    </>
  );
}
