"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { createListingAction, updateListingAction } from "@/app/actions/marketplace";
import type { FormState } from "@/app/actions/account";
import { CATEGORIES, CATEGORY_KEYS, LOCATIONS, LOCATION_KEYS, splitList } from "@/lib/catalog";
import type { MediaView } from "@/lib/types";
import { SubmitButton } from "../client";
import { MediaEditor, type MediaEditorHandle } from "../media/MediaEditor";
import { Alert } from "../ui";

export type ListingDefaults = {
  id: string;
  title: string;
  tagline: string;
  category: string;
  short: string;
  includes: string;
  provides: string;
  pricing: string;
  priceCents: number | null;
  durationMins: number;
  durationNote: string;
  locations: string;
  policy: string;
  media: MediaView[];
};

/** Create (no `listing`) or edit. On create, chosen photos/videos upload right after the listing is saved. */
export function ListingForm({ listing }: { listing?: ListingDefaults }) {
  const editing = !!listing;
  const [state, act] = useActionState<FormState, FormData>(editing ? updateListingAction : createListingAction, null);
  const [pricing, setPricing] = useState(listing?.pricing ?? "FIXED");
  const [uploading, setUploading] = useState<string | null>(null);
  const media = useRef<MediaEditorHandle>(null);
  const router = useRouter();
  const handled = useRef<string | null>(null);
  const locs = listing ? splitList(listing.locations, ",") : ["campus"];

  // After create: upload the queue, then open the new listing.
  useEffect(() => {
    if (editing || !state?.id || handled.current === state.id) return;
    const id = state.id;
    handled.current = id;
    const pending = state.message === "pending";
    (async () => {
      const n = media.current?.queued() ?? 0;
      let failed = 0;
      if (n) {
        setUploading(`Uploading ${n} file${n === 1 ? "" : "s"}…`);
        failed = (await media.current!.uploadAll(id)).failed;
      }
      if (failed) {
        setUploading(null);
        router.push(`/profile/listings/${id}/edit?created=1&failed=${failed}`);
        return;
      }
      router.push(`/listing/${id}${pending ? "?pending=1" : ""}`);
    })();
  }, [state, editing, router]);

  return (
    <form action={act} className="form">
      {editing && <input type="hidden" name="listingId" value={listing.id} />}
      {!editing && (
        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="field-label" style={{ marginBottom: 6 }}>Photos &amp; videos</legend>
          <MediaEditor ref={media} />
        </fieldset>
      )}
      <label className="field"><span>Title</span><input type="text" name="title" required minLength={3} maxLength={60} defaultValue={listing?.title} placeholder="e.g. Calc I & II Tutoring" /></label>
      <label className="field"><span>Headline (optional)</span><input type="text" name="tagline" maxLength={40} defaultValue={listing?.tagline} placeholder="e.g. A little hair magic" /><small>Shown above your description.</small></label>
      <label className="field">
        <span>Category</span>
        <select name="category" required defaultValue={listing?.category ?? ""}>
          <option value="" disabled>Choose…</option>
          {CATEGORY_KEYS.map((k) => <option key={k} value={k}>{CATEGORIES[k].label}</option>)}
        </select>
      </label>
      <label className="field"><span>Short description</span><textarea name="short" rows={3} required minLength={10} maxLength={240} defaultValue={listing?.short} placeholder="What you do, in a sentence or two." /></label>
      <div className="two">
        <label className="field">
          <span>Pricing</span>
          <select name="pricing" value={pricing} onChange={(e) => setPricing(e.target.value)}>
            <option value="FIXED">Fixed price</option>
            <option value="STARTING_AT">Starting at</option>
            <option value="HOURLY">Hourly</option>
            <option value="QUOTE">Quote</option>
          </select>
        </label>
        <label className="field">
          <span>Price ($)</span>
          <input
            type="number" name="price" min={1} max={5000} step="0.01"
            defaultValue={listing?.priceCents ? listing.priceCents / 100 : undefined}
            disabled={pricing === "QUOTE"} required={pricing !== "QUOTE"} placeholder={pricing === "QUOTE" ? "Set by quote" : "25"}
          />
        </label>
      </div>
      <div className="two">
        <label className="field">
          <span>Session length</span>
          <select name="durationMins" defaultValue={String(listing?.durationMins ?? 60)}>
            {[30, 45, 60, 90, 120, 180, 240, 300, 360].map((m) => <option key={m} value={m}>{m < 60 ? `${m} min` : `${m / 60} hr`}</option>)}
          </select>
        </label>
        <label className="field"><span>Duration note</span><input type="text" name="durationNote" maxLength={40} defaultValue={listing?.durationNote} placeholder="Optional, e.g. 4–6 hours" /></label>
      </div>
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="field-label" style={{ marginBottom: 6 }}>Where</legend>
        <div className="check-grid">
          {LOCATION_KEYS.map((k) => <label key={k}><input type="checkbox" name="locations" value={k} defaultChecked={locs.includes(k)} />{LOCATIONS[k]}</label>)}
        </div>
      </fieldset>
      <label className="field"><span>What&apos;s included</span><textarea name="includes" rows={3} maxLength={600} defaultValue={listing?.includes} placeholder="One per line" /></label>
      <label className="field"><span>Customer provides</span><textarea name="provides" rows={2} maxLength={600} defaultValue={listing?.provides} placeholder="One per line (optional)" /></label>
      <label className="field"><span>Cancellation policy</span><input type="text" name="policy" maxLength={200} defaultValue={listing?.policy} placeholder="Free cancellation up to 12 hours before." /></label>
      <Alert state={state?.error || editing ? state : null} />
      {uploading ? (
        <button className="btn block" disabled aria-busy>{uploading}</button>
      ) : (
        <SubmitButton className="btn block" pendingText={editing ? "Saving…" : "Publishing…"}>{editing ? "Save changes" : "Publish service"}</SubmitButton>
      )}
    </form>
  );
}
