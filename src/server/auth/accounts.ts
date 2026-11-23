import { z } from "zod";
import { db } from "@/lib/db";
import { CATEGORY_KEYS } from "@/lib/catalog";
import { err, ok, type Result } from "@/lib/result";
import type { CurrentUser } from "./guards";

const profileInput = z.object({
  firstName: z.string().trim().min(1, "Enter your first name.").max(40),
  lastInitial: z.string().trim().max(1).transform((s) => s.toUpperCase()),
  year: z.string().trim().max(30),
  major: z.string().trim().max(60),
  bio: z.string().trim().max(400),
  interests: z.array(z.enum(CATEGORY_KEYS as [string, ...string[]])).default([]),
});

export async function updateProfile(user: CurrentUser, input: unknown): Promise<Result> {
  const parsed = profileInput.safeParse(input);
  if (!parsed.success) return err(parsed.error.issues[0]?.message ?? "Check the form.");
  const { interests, ...rest } = parsed.data;
  await db.user.update({ where: { id: user.id }, data: { ...rest, interests: interests.join(",") } });
  return ok();
}
