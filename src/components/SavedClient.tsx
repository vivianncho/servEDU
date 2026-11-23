"use client";

import { useState } from "react";
import type { ListingCard } from "@/lib/types";
import { TileGrid } from "./TileGrid";

export function SavedClient({ listings }: { listings: ListingCard[] }) {
  const [open, setOpen] = useState(false);
  const shown = open ? listings.filter((l) => /today|this week/.test(l.availability)) : listings;
  return (
    <>
      <div className="chips" role="group" aria-label="Filter" style={{ marginBottom: 14 }}>
        <button className="chip" aria-pressed={!open} onClick={() => setOpen(false)}>All saved</button>
        <button className="chip" aria-pressed={open} onClick={() => setOpen(true)}>Open this week</button>
      </div>
      {shown.length ? <TileGrid listings={shown} removeOnUnsave /> : <div className="empty"><h2>Nothing open this week</h2><p>Your other saved services are under All saved.</p></div>}
    </>
  );
}
