import { notFound } from "next/navigation";
import { BackButton } from "@/components/client";
import { RequestForm } from "@/components/forms/BookingForms";
import { durationLabel, splitList } from "@/lib/catalog";
import { requireVerifiedStudent } from "@/server/auth/guards";
import { listingDetail, slotsForListing } from "@/server/listings/queries";

/** Gate: unverified users are redirected to verify, then sent back here. */
export default async function RequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireVerifiedStudent(`/listing/${id}/request`);
  const d = await listingDetail(id, user.verifiedCampus, user);
  if (!d || d.isOwn) notFound();
  const l = d.listing;
  const slots = await slotsForListing(l, l.campus.timezone, 12);
  return (
    <main className="page rise">
      <div className="sheet-bar">
        <BackButton fallback={`/listing/${id}`} />
        <span className="bar-title">{l.pricing === "QUOTE" ? "Request a quote" : "Request booking"}</span>
        <span />
      </div>
      <div className="pad">
        <RequestForm
          listingId={l.id}
          title={l.title}
          providerName={l.provider.firstName}
          verifiedLabel={l.provider.studentVerificationMethod === "MANUAL_REVIEW" ? "Student status reviewed" : "School email verified"}
          category={l.category}
          pricing={l.pricing}
          priceCents={l.priceCents}
          duration={durationLabel(l.durationMins, l.durationNote)}
          cover={d.card.media[0] ?? null}
          hue={l.hue}
          slots={slots.map((s) => s.toISOString())}
          locations={splitList(l.locations, ",")}
          tz={l.campus.timezone}
        />
      </div>
    </main>
  );
}
