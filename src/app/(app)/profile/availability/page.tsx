import { BackButton } from "@/components/client";
import { AvailabilityForm } from "@/components/forms/ProfileForms";
import { db } from "@/lib/db";
import { requireVerifiedStudent } from "@/server/auth/guards";

export default async function AvailabilityPage() {
  const user = await requireVerifiedStudent("/profile/availability");
  const windows = await db.availabilityWindow.findMany({ where: { providerId: user.id }, orderBy: { weekday: "asc" } });
  return (
    <main className="view">
      <div className="row-line" style={{ marginBottom: 8 }}><BackButton fallback="/profile" /><span /></div>
      <h1 className="page-h">Availability</h1>
      <p className="sub" style={{ marginBottom: 16 }}>When customers can book you each week.</p>
      <div className="panel"><AvailabilityForm windows={windows} tzLabel={user.verifiedCampus.timezone} /></div>
    </main>
  );
}
