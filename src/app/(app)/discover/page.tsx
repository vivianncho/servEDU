import { DiscoverHeader } from "@/components/DiscoverHeader";
import { Reels } from "@/components/Reels";
import { SchoolPicker } from "@/components/SchoolPicker";
import { getCurrentUser } from "@/server/auth/guards";
import { getBrowsingCampus, listCampuses } from "@/server/campus/service";
import { campusListings, followingListings } from "@/server/listings/queries";

export default async function DiscoverPage({ searchParams }: { searchParams: Promise<{ feed?: string }> }) {
  const following = (await searchParams).feed === "following";
  const user = await getCurrentUser();
  const campus = await getBrowsingCampus(user);
  if (!campus) {
    return (
      <main className="view">
        <SchoolPicker campuses={await listCampuses()} />
      </main>
    );
  }
  const listings = following ? (user ? await followingListings(campus, user) : []) : await campusListings(campus, user);
  return (
    <>
      <DiscoverHeader campusName={campus.name} tab={following ? "following" : "for-you"} />
      {/* key: remount (and reset scroll) when the school or feed changes */}
      <Reels key={campus.id + (following ? ":f" : "")} listings={listings} campusName={campus.name} following={following} />
    </>
  );
}
