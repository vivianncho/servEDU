"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser, isVerifiedStudent, requireUser, requireVerifiedStudent } from "@/server/auth/guards";
import { leaveReview, requestBooking, sendMessage, transitionBooking } from "@/server/bookings/service";
import { BOOKING_ACTIONS, type BookingAction } from "@/server/bookings/state";
import { getBrowsingCampus } from "@/server/campus/service";
import { createListing, setAvailability, setListingStatus, setSaved, updateListing } from "@/server/listings/service";
import { moveListingMedia, removeListingMedia } from "@/server/media/service";
import { blockUser, unblockUser } from "@/server/safety/blocks";
import { createReport } from "@/server/safety/reports";
import { completeFakeCheckout, paymentsProviderName } from "@/server/payments/provider";
import { openDispute, recordCheckout, setupPayouts, startCheckout } from "@/server/payments/service";
import type { FormState } from "./account";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

/** Called directly from the heart buttons (optimistic UI on the client). */
export async function toggleSaveAction(listingId: string, saved: boolean): Promise<{ ok: boolean; error?: string; needsSignIn?: boolean }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, needsSignIn: true, error: "Sign in to save services." };
  const campus = await getBrowsingCampus(user);
  if (!campus) return { ok: false, error: "Choose your school first." };
  const r = await setSaved(user, campus.id, listingId, saved);
  revalidatePath("/saved");
  return r.ok ? { ok: true } : { ok: false, error: r.error };
}

/** The gate: only verified students can request a service. */
export async function requestBookingAction(_: FormState, fd: FormData): Promise<FormState> {
  const listingId = str(fd, "listingId");
  const user = await requireVerifiedStudent(`/listing/${listingId}/request`);
  const r = await requestBooking(user, { listingId, startsAt: str(fd, "startsAt"), location: str(fd, "location"), note: str(fd, "note") });
  if (!r.ok) return { error: r.error };
  revalidatePath("/bookings");
  redirect(`/bookings/${r.id}?sent=1`);
}

export async function bookingTransitionAction(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const action = str(fd, "action") as BookingAction;
  if (!BOOKING_ACTIONS.includes(action)) return { error: "Unknown action." };
  const id = str(fd, "bookingId");
  const r = await transitionBooking(user, id, action, { startsAt: str(fd, "startsAt") || undefined, amount: str(fd, "amount") || undefined });
  if (!r.ok) return { error: r.error };
  revalidatePath("/", "layout");
  return {
    message: {
      accept: "Accepted. They'll pay to lock it in.", decline: "Request declined.", cancel: "Cancelled.", confirm_met: "Thanks! Payment released.",
      propose: "New time sent. They'll confirm or cancel.", accept_time: "New time confirmed.",
    }[action],
  };
}

export async function sendMessageAction(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const id = str(fd, "bookingId");
  const r = await sendMessage(user, id, str(fd, "body"));
  if (!r.ok) return { error: r.error };
  revalidatePath(`/bookings/${id}`);
  return { message: "sent" };
}

export async function reviewAction(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const id = str(fd, "bookingId");
  const r = await leaveReview(user, id, Number(fd.get("rating")), str(fd, "body"));
  if (!r.ok) return { error: r.error };
  revalidatePath(`/bookings/${id}`);
  return { message: "Review posted. Thanks!" };
}

const listingFields = (fd: FormData) => ({
  title: str(fd, "title"),
  tagline: str(fd, "tagline"),
  category: str(fd, "category"),
  short: str(fd, "short"),
  includes: str(fd, "includes"),
  provides: str(fd, "provides"),
  pricing: str(fd, "pricing"),
  price: str(fd, "price"),
  durationMins: str(fd, "durationMins"),
  durationNote: str(fd, "durationNote"),
  locations: fd.getAll("locations").map(String),
  policy: str(fd, "policy"),
});

/** Returns the new id instead of redirecting, so the client can upload the chosen photos/videos first. */
export async function createListingAction(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireVerifiedStudent("/profile/listings/new");
  const r = await createListing(user, listingFields(fd));
  if (!r.ok) return { error: r.error };
  revalidatePath("/", "layout");
  return { id: r.id, message: r.moderation === "PENDING" ? "pending" : "live" };
}

export async function updateListingAction(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const id = str(fd, "listingId");
  const r = await updateListing(user, id, listingFields(fd));
  if (!r.ok) return { error: r.error };
  revalidatePath("/", "layout");
  return { message: r.moderation === "PENDING" ? "Saved. Changes show after a quick review." : "Saved." };
}

export async function removeMediaAction(mediaId: string): Promise<{ ok: boolean; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in again." };
  const r = await removeListingMedia(user, mediaId);
  revalidatePath("/", "layout");
  return r.ok ? { ok: true } : { ok: false, error: r.error };
}

export async function moveMediaAction(mediaId: string, to: "up" | "down" | "first"): Promise<{ ok: boolean; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in again." };
  const r = await moveListingMedia(user, mediaId, to);
  revalidatePath("/", "layout");
  return r.ok ? { ok: true } : { ok: false, error: r.error };
}

export async function blockAction(fd: FormData) {
  const user = await requireUser();
  const id = str(fd, "userId");
  if (str(fd, "op") === "unblock") await unblockUser(user, id);
  else await blockUser(user, id);
  revalidatePath("/", "layout");
}

export async function reportAction(_: FormState, fd: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Sign in to report." };
  const r = await createReport(user, { targetType: str(fd, "targetType"), targetId: str(fd, "targetId"), reason: str(fd, "reason"), details: str(fd, "details") });
  if (!r.ok) return { error: r.error };
  return { message: "Thanks. Our team reviews every report. If you're in danger, call campus safety or 911." };
}

export async function listingStatusAction(fd: FormData) {
  const user = await requireUser();
  await setListingStatus(user, str(fd, "listingId"), str(fd, "status") === "PAUSED" ? "PAUSED" : "ACTIVE");
  revalidatePath("/", "layout");
}

export async function availabilityAction(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!isVerifiedStudent(user)) return { error: "Verify your school email first." };
  const r = await setAvailability(user, { days: fd.getAll("days").map(String), start: str(fd, "start"), end: str(fd, "end") });
  if (!r.ok) return { error: r.error };
  revalidatePath("/", "layout");
  return { message: "Availability saved." };
}

/** Customer pays: redirect to checkout (Stripe, or the dev test checkout). */
export async function payAction(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const r = await startCheckout(user, str(fd, "bookingId"));
  if (!r.ok) return { error: r.error };
  redirect(r.url);
}

/** Dev test checkout "Pay" button. */
export async function devPayAction(fd: FormData) {
  if (process.env.NODE_ENV === "production" || paymentsProviderName() !== "fake") throw new Error("Test payments are disabled.");
  await requireUser();
  const session = str(fd, "session");
  const c = completeFakeCheckout(session);
  if (!c?.bookingId) redirect("/bookings");
  await recordCheckout(session, "fake");
  revalidatePath("/", "layout");
  redirect(`/bookings/${c.bookingId}?paid=1`);
}

export async function setupPayoutsAction() {
  const user = await requireUser();
  const r = await setupPayouts(user);
  redirect(r.ok ? r.url : "/profile?payouts=error#payouts");
}

export async function disputeAction(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const id = str(fd, "bookingId");
  const r = await openDispute(user, id, str(fd, "note"));
  if (!r.ok) return { error: r.error };
  revalidatePath(`/bookings/${id}`);
  return { message: "Sent. The payment stays on hold while ServEDU looks into it. We'll email you both." };
}
