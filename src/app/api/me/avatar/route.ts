import { revalidatePath } from "next/cache";
import { mediaUrl } from "@/lib/media";
import { getCurrentUser } from "@/server/auth/guards";
import { setAvatar } from "@/server/media/avatar";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return Response.json({ error: "Bad origin." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Sign in again." }, { status: 401 });
  const file = (await req.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "Choose a photo." }, { status: 400 });
  const r = await setAvatar(user, file);
  if (!r.ok) return Response.json({ error: r.error }, { status: 400 });
  revalidatePath("/", "layout");
  return Response.json({ url: mediaUrl(r.key) });
}
