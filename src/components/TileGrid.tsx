"use client";

import Link from "next/link";
import type { ListingCard } from "@/lib/types";
import { Toast } from "./Toast";
import { Icon, Price, Thumb, VerifiedBadge } from "./ui";
import { useSave } from "./useSave";

/** Two-column service tiles (Saved, Search) with optimistic hearts. */
export function TileGrid({ listings, removeOnUnsave = false }: { listings: ListingCard[]; removeOnUnsave?: boolean }) {
  const { saved, toggle, toast } = useSave(Object.fromEntries(listings.map((l) => [l.id, l.saved])));
  const shown = removeOnUnsave ? listings.filter((l) => saved[l.id] !== false) : listings;
  return (
    <>
      <div className="card-grid">
        {shown.map((l) => {
          const on = !!saved[l.id];
          return (
            <div key={l.id} className="tile-card">
              <button className="tile-heart" aria-pressed={on} aria-label={on ? `Remove ${l.title} from saved` : `Save ${l.title}`} onClick={() => toggle(l.id, l.title)}>
                <Icon name="heart" fill={on} />
              </button>
              <Link href={`/listing/${l.id}`} className="tile-media" aria-hidden="true" tabIndex={-1}>
                <Thumb media={l.media[0]} hue={l.hue} category={l.category} />
              </Link>
              <Link href={`/listing/${l.id}`} className="tile-body" style={{ textDecoration: "none" }}>
                <h3>{l.title}</h3>
                <Price pricing={l.pricing} cents={l.priceCents} />
                <span className="tile-who">{l.provider.firstName} · {l.rating ? `${l.rating.avg.toFixed(1)}★ (${l.rating.count})` : "New provider"}</span>
                <VerifiedBadge method={l.provider.studentVerificationMethod} text />
              </Link>
            </div>
          );
        })}
      </div>
      <Toast toast={toast} />
    </>
  );
}
