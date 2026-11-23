import { redirect } from "next/navigation";

/** The (app) layout sends first-time guests to /welcome; everyone else lands on Discover. */
export default function Home() {
  redirect("/discover");
}
