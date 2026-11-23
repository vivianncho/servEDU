import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/server/auth/guards";
import { addListingMedia } from "@/server/media/service";

export const runtime = "nodejs";

/**
 * Upload one photo or video to the signed-in provider's listing (multipart:
 * file, optional poster, width, height). A route handler rather than a server
 * action so large videos aren't limited by the action body size and the client
 * can show upload progress.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  // Same-origin only (the session cookie is SameSite=Lax; this is defense in depth).
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return Response.json({ error: "Bad origin." }, { status: 403 });

  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Sign in again to upload." }, { status: 401 });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ error: "Upload failed. Try again." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) return Response.json({ error: "Choose a file." }, { status: 400 });
  const poster = form.get("poster");

  const { id } = await params;
  const r = await addListingMedia(user, id, {
    file,
    poster: poster instanceof File ? poster : null,
    width: form.get("width"),
    height: form.get("height"),
  });
  if (!r.ok) return Response.json({ error: r.error }, { status: 400 });
  revalidatePath("/", "layout");
  return Response.json({ media: r.media });
}
