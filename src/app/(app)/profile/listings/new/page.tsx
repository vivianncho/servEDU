import { BackButton } from "@/components/client";
import { ListingForm } from "@/components/forms/ListingForm";
import { requireVerifiedStudent } from "@/server/auth/guards";

export default async function NewListingPage() {
  const user = await requireVerifiedStudent("/profile/listings/new");
  return (
    <main className="view page rise">
      <div className="sheet-bar" style={{ padding: "10px 0" }}><BackButton fallback="/profile" /></div>
      <h1 className="page-h">Offer a service</h1>
      <p className="sub" style={{ marginBottom: 14 }}>Visible only to verified students at {user.verifiedCampus.name}. Add photos or a short video of your work: services with photos get far more requests. Customers pay through ServEDU, and you&apos;re paid once they confirm you met.</p>
      <ListingForm />
    </main>
  );
}
