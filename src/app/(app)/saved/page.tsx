import Link from "next/link";
import { PageTitle } from "@/components/PageTitle";
import { SavedClient } from "@/components/SavedClient";
import { Icon } from "@/components/ui";
import { getCurrentUser } from "@/server/auth/guards";
import { getBrowsingCampus } from "@/server/campus/service";
import { savedListings } from "@/server/listings/queries";

export default async function SavedPage() {
  const user = await getCurrentUser();
  const campus = await getBrowsingCampus(user);
  const items = user && campus ? await savedListings(user, campus) : [];
  return (
    <main className="view">
      <PageTitle title="Good finds, kept." sub="Your saved campus services." />
      {!user ? (
        <div className="empty">
          <Icon name="heart" />
          <h2>Sign in to save services</h2>
          <p>Your saved list follows you across devices. Nobody is notified when you save.</p>
          <Link className="btn" href="/welcome?next=/saved">Sign in with school email</Link>
        </div>
      ) : items.length ? (
        <SavedClient listings={items} />
      ) : (
        <div className="empty">
          <Icon name="heart" />
          <h2>Nothing saved yet</h2>
          <p>Tap the heart in Discover, or double-tap a service, to keep it here.</p>
          <Link className="btn" href="/discover">Go to Discover</Link>
        </div>
      )}
    </main>
  );
}
