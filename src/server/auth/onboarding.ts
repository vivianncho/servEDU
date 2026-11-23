// The 6-step onboarding after the first sign-in:
// 1 school email · 2 code · 3 campus · 4 name + photo · 5 interests · 6 intent.
import { z } from "zod";
import { db } from "@/lib/db";
import { CATEGORY_KEYS } from "@/lib/catalog";
import { err, ok, type Result } from "@/lib/result";
import { chooseCampus } from "@/server/campus/service";
import type { CurrentUser } from "./guards";

export const INTENTS = ["BROWSE", "OFFER", "BOTH"] as const;
export type Intent = (typeof INTENTS)[number];

/** Step 3. A verified student's campus is fixed by their school email. */
export async function confirmCampus(user: CurrentUser, campusId: string): Promise<Result> {
  if (user.verifiedCampusId && user.verifiedCampusId !== campusId) {
    return err(`Your school email is for ${user.verifiedCampus?.name}. To switch schools, change it later in Settings.`);
  }
  const r = await chooseCampus(user, campusId);
  return r.ok ? ok() : r;
}

/** Step 4. */
export async function saveName(user: CurrentUser, raw: string): Promise<Result> {
  const firstName = raw.trim();
  if (!firstName) return err("Enter your first name.");
  if (firstName.length > 40) return err("Keep it under 40 characters.");
  await db.user.update({ where: { id: user.id }, data: { firstName } });
  return ok();
}

/** Step 5. "Something new" (no category) is allowed. */
export async function saveInterests(user: CurrentUser, raw: string[]): Promise<Result> {
  const parsed = z.array(z.enum(CATEGORY_KEYS as [string, ...string[]])).max(20).safeParse(raw.filter((k) => k !== "new"));
  if (!parsed.success) return err("Pick from the list.");
  await db.user.update({ where: { id: user.id }, data: { interests: [...new Set(parsed.data)].join(",") } });
  return ok();
}

/** Step 6: Browse / Offer / Both. Offer or Both turns on Provider mode. */
export async function finishOnboarding(user: CurrentUser, intent: string): Promise<Result> {
  if (!INTENTS.includes(intent as Intent)) return err("Pick one.");
  if (!user.firstName) return err("Add your first name first.");
  await db.user.update({ where: { id: user.id }, data: { providerMode: intent !== "BROWSE", onboardedAt: user.onboardedAt ?? new Date() } });
  return ok();
}

export async function setProviderMode(user: CurrentUser, on: boolean): Promise<Result> {
  await db.user.update({ where: { id: user.id }, data: { providerMode: on } });
  return ok();
}
