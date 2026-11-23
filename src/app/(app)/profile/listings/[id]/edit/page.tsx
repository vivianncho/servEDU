import Link from "next/link";
import { notFound } from "next/navigation";
import { BackButton } from "@/components/client";
import { ListingForm } from "@/components/forms/ListingForm";
import { MediaEditor } from "@/components/media/MediaEditor";
import { toMediaView } from "@/lib/media";
import { requireUser } from "@/server/auth/guards";
import { autoApproveListings } from "@/server/listings/moderation";
import { ownListing } from "@/server/listings/service";

export default async function EditListingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; failed?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser(`/profile/listings/${id}/edit`);
  const l = await ownListing(user, id);
  if (!l) notFound();
  const media = l.media.map(toMediaView);
  return (
    <main className="view page rise">
      <div className="sheet-bar" style={{ padding: "10px 0" }}>
        <BackButton fallback="/profile" />
        <Link className="btn sm ghost" href={`/listing/${l.id}`}>View listing</Link>
      </div>
      <h1 className="page-h">Edit service</h1>
      {sp.created && sp.failed && (
        <p className="alert error" role="alert">Your service was published, but {sp.failed} file{sp.failed === "1" ? "" : "s"} didn&apos;t upload. Try adding {sp.failed === "1" ? "it" : "them"} again below.</p>
      )}
      {l.moderation === "REJECTED" && <p className="alert error">Hidden by a moderator: {l.moderationNote}. Saving your edits sends it for review again.</p>}
      {l.moderation === "PENDING" && <p className="alert ok">Waiting for review. Students will see it once it&apos;s approved.</p>}

      <div className="block-h">Photos &amp; videos</div>
      <MediaEditor listingId={l.id} initial={media} />
      {!autoApproveListings() && <small className="sub">New photos and videos are reviewed before they show.</small>}

      <div className="block-h">Details</div>
      <ListingForm
        listing={{
          id: l.id, title: l.title, tagline: l.tagline, category: l.category, short: l.short, includes: l.includes, provides: l.provides, pricing: l.pricing,
          priceCents: l.priceCents, durationMins: l.durationMins, durationNote: l.durationNote, locations: l.locations, policy: l.policy, media,
        }}
      />
    </main>
  );
}
