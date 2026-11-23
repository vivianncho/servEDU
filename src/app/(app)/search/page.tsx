import { PageTitle } from "@/components/PageTitle";
import { SchoolPicker } from "@/components/SchoolPicker";
import { SearchClient } from "@/components/SearchClient";
import { getCurrentUser } from "@/server/auth/guards";
import { getBrowsingCampus, listCampuses } from "@/server/campus/service";
import { campusListings } from "@/server/listings/queries";

export default async function SearchPage() {
  const user = await getCurrentUser();
  const campus = await getBrowsingCampus(user);
  return (
    <main className="view">
      {campus ? (
        <>
          <PageTitle title="Find your campus thing." sub="Student skills. Right around you." />
          <SearchClient listings={await campusListings(campus, user)} campusName={campus.name} />
        </>
      ) : (
        <SchoolPicker campuses={await listCampuses()} />
      )}
    </main>
  );
}
