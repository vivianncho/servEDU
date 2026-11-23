import Link from "next/link";
import { listingModerationAction } from "@/app/actions/admin";
import { ActionForm, SubmitButton } from "@/components/client";
import { MediaCarousel } from "@/components/media/MediaCarousel";
import { priceLabel } from "@/lib/catalog";
import { toMediaView } from "@/lib/media";
import { listingQueue } from "@/server/admin/service";
import { autoApproveListings } from "@/server/listings/moderation";

export default async function ListingsModerationPage() {
  const listings = await listingQueue();
  return (
    <>
      <h1 className="page-h">Listing moderation</h1>
      <p className="sub">
        {autoApproveListings()
          ? "LISTING_AUTO_APPROVE is on: new and edited listings go live immediately. You can still hide any listing from a report."
          : "New and edited listings (including new photos and videos) wait here until approved."}
      </p>
      {!listings.length && <div className="empty"><h2>Nothing to review</h2></div>}
      <div className="admin-grid">
        {listings.map((l) => (
          <div key={l.id} className="panel">
            <MediaCarousel media={l.media.map(toMediaView)} hue={l.hue} category={l.category} title={l.title} />
            <div className="row-line">
              <Link href={`/listing/${l.id}`}><b>{l.title}</b></Link>
              <span className={`pill ${l.moderation === "PENDING" ? "REQUESTED" : "DECLINED"}`}>{l.moderation.toLowerCase()}</span>
            </div>
            <div className="sub">{l.provider.firstName} ({l.provider.email}) · {l.campus.shortName} · {priceLabel(l.pricing, l.priceCents)} · {l.media.length} media</div>
            <p className="prose">{l.short}</p>
            {l.moderationNote && <div className="sub">Last note: {l.moderationNote}</div>}
            <ActionForm action={listingModerationAction} className="form admin-decide">
              <input type="hidden" name="listingId" value={l.id} />
              <input type="text" name="note" placeholder="Reason (required to hide; the provider sees it)" maxLength={300} />
              <div className="btn-row">
                <SubmitButton className="btn sm" name="decision" value="APPROVED" pendingText="…">Approve</SubmitButton>
                {l.moderation === "PENDING" && <SubmitButton className="btn sm danger" name="decision" value="REJECTED" pendingText="…">Hide</SubmitButton>}
              </div>
            </ActionForm>
          </div>
        ))}
      </div>
    </>
  );
}
