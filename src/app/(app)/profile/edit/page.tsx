import { BackButton } from "@/components/client";
import { PhotoPicker } from "@/components/forms/Onboarding";
import { ProfileForm } from "@/components/forms/ProfileForms";
import { splitList } from "@/lib/catalog";
import { requireUser } from "@/server/auth/guards";

export default async function EditProfilePage() {
  const user = await requireUser("/profile/edit");
  return (
    <main className="view">
      <div className="row-line" style={{ marginBottom: 8 }}><BackButton fallback="/profile" /><span /></div>
      <h1 className="page-h">Edit profile</h1>
      <PhotoPicker name={user.firstName} avatar={{ avatarKey: user.avatarKey, avatarHue: user.avatarHue }} />
      <ProfileForm p={{ firstName: user.firstName, lastInitial: user.lastInitial, year: user.year, major: user.major, bio: user.bio, interests: splitList(user.interests, ",") }} />
    </main>
  );
}
