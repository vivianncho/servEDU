"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { TRIED_COOKIE } from "@/lib/guest";
import { updateProfile } from "@/server/auth/accounts";
import { getCurrentUser, requireUser, safeNext } from "@/server/auth/guards";
import { confirmEmailLogin, startEmailLogin } from "@/server/auth/login";
import { confirmCampus, finishOnboarding, saveInterests, saveName, setProviderMode } from "@/server/auth/onboarding";
import { destroySession } from "@/server/auth/session";
import { chooseCampus } from "@/server/campus/service";
import {
  confirmAccountEmailCode,
  confirmSchoolEmailCode,
  requestManualReview,
  startAccountEmailVerification,
  startSchoolEmailVerification,
} from "@/server/verification/service";

export type FormState = { error?: string; message?: string; devCode?: string; email?: string; id?: string } | null;

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const withNext = (path: string, next: string | null) => (next ? `${path}${path.includes("?") ? "&" : "?"}next=${encodeURIComponent(next)}` : path);

async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
}

// ---------------------------------------------------------------- sign in (email code)

/** Step 1: email → code. Then the "check your inbox" step. */
export async function sendLoginCodeAction(_: FormState, fd: FormData): Promise<FormState> {
  const r = await startEmailLogin(str(fd, "email"), await clientIp());
  if (!r.ok) return { error: r.error };
  const next = safeNext(fd.get("next"));
  // The dev code rides along in the URL only outside production (console mailer).
  redirect(withNext(`/welcome/code${r.devCode ? `?dev=${r.devCode}` : ""}`, next));
}

export async function resendLoginCodeAction(_: FormState, fd: FormData): Promise<FormState> {
  const r = await startEmailLogin(str(fd, "email"), await clientIp());
  if (!r.ok) return { error: r.error };
  return { message: `New code sent to ${r.email}.`, devCode: r.devCode };
}

/** Step 2: confirm code → signed in. New students continue onboarding; returning ones go on. */
export async function confirmLoginAction(_: FormState, fd: FormData): Promise<FormState> {
  const r = await confirmEmailLogin(str(fd, "code"));
  if (!r.ok) return { error: r.error };
  revalidatePath("/", "layout");
  const next = safeNext(fd.get("next"));
  redirect(r.needsOnboarding ? withNext("/welcome/campus", next) : (next ?? "/discover"));
}

export async function signOutAction() {
  await destroySession();
  redirect("/discover");
}

// ---------------------------------------------------------------- onboarding steps 3–6

export async function onboardCampusAction(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("/welcome");
  const r = await confirmCampus(user, str(fd, "campusId"));
  if (!r.ok) return { error: r.error };
  redirect(withNext("/welcome/you", safeNext(fd.get("next"))));
}

export async function onboardNameAction(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("/welcome");
  const r = await saveName(user, str(fd, "firstName"));
  if (!r.ok) return { error: r.error };
  redirect(withNext("/welcome/interests", safeNext(fd.get("next"))));
}

export async function onboardInterestsAction(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("/welcome");
  const r = await saveInterests(user, fd.getAll("interests").map(String));
  if (!r.ok) return { error: r.error };
  redirect(withNext("/welcome/intent", safeNext(fd.get("next"))));
}

export async function onboardIntentAction(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("/welcome");
  const r = await finishOnboarding(user, str(fd, "intent"));
  if (!r.ok) return { error: r.error };
  revalidatePath("/", "layout");
  redirect(safeNext(fd.get("next")) ?? (str(fd, "intent") === "BROWSE" ? "/discover" : "/profile"));
}

// ---------------------------------------------------------------- profile & settings

export async function providerModeAction(fd: FormData) {
  const user = await requireUser();
  await setProviderMode(user, str(fd, "on") === "1");
  revalidatePath("/profile");
}

export async function setThemeAction(fd: FormData) {
  const t = str(fd, "theme");
  const jar = await cookies();
  if (t === "light" || t === "dark") jar.set("servedu_theme", t, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  else jar.delete("servedu_theme");
  revalidatePath("/", "layout");
}

/** Works for guests (cookie) and signed-in users (profile). */
export async function chooseCampusAction(_: FormState, fd: FormData): Promise<FormState> {
  const r = await chooseCampus(await getCurrentUser(), str(fd, "campusId"));
  if (!r.ok) return { error: r.error };
  revalidatePath("/", "layout");
  return { message: r.clearedVerification ? "School changed. Verify your new school email to request services." : "School updated." };
}

/** Plain form action for the first-run school picker. */
export async function pickCampusAction(fd: FormData) {
  await chooseCampus(await getCurrentUser(), str(fd, "campusId"));
  revalidatePath("/", "layout");
}

/** For students who signed in with a personal email and verify a school email later. */
export async function sendCodeAction(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const r = await startSchoolEmailVerification(user, str(fd, "schoolEmail"));
  if (!r.ok) return { error: r.error };
  revalidatePath("/profile");
  return { message: `We sent a 6-digit code to ${r.email}.`, devCode: r.devCode, email: r.email };
}

export async function confirmCodeAction(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const r = await confirmSchoolEmailCode(user, str(fd, "code"));
  if (!r.ok) return { error: r.error };
  revalidatePath("/", "layout");
  redirect(safeNext(fd.get("next")) ?? "/profile?verified=1");
}

export async function updateProfileAction(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const r = await updateProfile(user, {
    firstName: str(fd, "firstName"),
    lastInitial: str(fd, "lastInitial"),
    year: str(fd, "year"),
    major: str(fd, "major"),
    bio: str(fd, "bio"),
    interests: fd.getAll("interests").map(String),
  });
  if (!r.ok) return { error: r.error };
  revalidatePath("/", "layout");
  return { message: "Profile saved." };
}

export async function sendAccountCodeAction(): Promise<FormState> {
  const user = await requireUser();
  const r = await startAccountEmailVerification(user);
  if (!r.ok) return { error: r.error };
  return { message: `We sent a 6-digit code to ${r.email}.`, devCode: r.devCode, email: r.email };
}

export async function confirmAccountCodeAction(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const r = await confirmAccountEmailCode(user, str(fd, "code"));
  if (!r.ok) return { error: r.error };
  revalidatePath("/profile");
  return { message: "Email confirmed." };
}

export async function manualReviewAction(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const r = await requestManualReview(user, str(fd, "note"));
  if (!r.ok) return { error: r.error };
  revalidatePath("/profile");
  return { message: "Sent. We'll email you when it's reviewed." };
}

// ---------------------------------------------------------------- guest "try it out"

/** X on the welcome screen: remember the choice (so onboarding doesn't show again) and go browse. */
export async function tryItOutAction(fd: FormData) {
  (await cookies()).set(TRIED_COOKIE, "1", { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true });
  redirect(safeNext(fd.get("next")) ?? "/discover");
}
