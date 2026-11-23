// Booking state machine (pure). Every status change goes through `nextStatus`.
//
//   REQUESTED ──accept (+price)──▶ ACCEPTED ──customer pays (held)──┐
//                                    └──confirm_met (customer: "I met them")──▶ COMPLETED ──▶ review
//                                       (releases the held payment to the provider)
//       │  └──propose──▶ RESCHEDULE_PROPOSED ──accept_time (customer)──▶ ACCEPTED
//       │                     ▲   └──cancel (customer) / decline (provider)──▶ CANCELLED / DECLINED
//       │                     └──propose (provider, before start)── ACCEPTED
//       ├──decline──▶ DECLINED
//       └──cancel───▶ CANCELLED ◀──cancel (either, before start)── ACCEPTED

export type BookingStatus = "REQUESTED" | "RESCHEDULE_PROPOSED" | "ACCEPTED" | "DECLINED" | "CANCELLED" | "COMPLETED";
export type BookingAction = "accept" | "decline" | "propose" | "accept_time" | "cancel" | "confirm_met";
export type Role = "customer" | "provider";

export const BOOKING_ACTIONS: readonly BookingAction[] = ["accept", "accept_time", "propose", "decline", "cancel", "confirm_met"];

/** "I met them" unlocks this long before the start time (people arrive early). */
export const MET_WINDOW_MS = 30 * 60_000;
export const canConfirmMet = (startsAt: Date, now = new Date()) => now.getTime() >= startsAt.getTime() - MET_WINDOW_MS;
/** Statuses where the booking is still "live" (messaging allowed, shows as active). */
export const OPEN_STATUSES = ["REQUESTED", "RESCHEDULE_PROPOSED", "ACCEPTED"] as const;

export type Transition = { ok: true; status: BookingStatus } | { ok: false; error: string };

export function nextStatus(
  status: string,
  action: BookingAction,
  role: Role,
  startsAt: Date,
  now: Date = new Date(),
): Transition {
  const no = (error: string): Transition => ({ ok: false, error });
  const yes = (s: BookingStatus): Transition => ({ ok: true, status: s });
  switch (action) {
    case "accept":
      if (role !== "provider") return no("Only the provider can do that.");
      if (status !== "REQUESTED") return no("This request was already answered.");
      return yes("ACCEPTED");
    case "decline":
      if (role !== "provider") return no("Only the provider can do that.");
      if (status !== "REQUESTED" && status !== "RESCHEDULE_PROPOSED") return no("This request was already answered.");
      return yes("DECLINED");
    case "propose":
      if (role !== "provider") return no("Only the provider can propose a new time.");
      if (status === "REQUESTED" || status === "RESCHEDULE_PROPOSED") return yes("RESCHEDULE_PROPOSED");
      if (status === "ACCEPTED") return now < startsAt ? yes("RESCHEDULE_PROPOSED") : no("This booking has already started.");
      return no("You can't change the time of this booking.");
    case "accept_time":
      if (role !== "customer") return no("Only the customer can accept a new time.");
      if (status !== "RESCHEDULE_PROPOSED") return no("There's no new time to accept.");
      return yes("ACCEPTED");
    case "cancel":
      if (status === "REQUESTED" || status === "RESCHEDULE_PROPOSED") return role === "customer" ? yes("CANCELLED") : no("Decline the request instead.");
      if (status === "ACCEPTED") return now < startsAt ? yes("CANCELLED") : no("This booking has already started.");
      return no("This booking can't be cancelled.");
    case "confirm_met":
      if (role !== "customer") return no("Only the customer confirms the meetup.");
      if (status !== "ACCEPTED") return no("Only confirmed bookings can be completed.");
      if (!canConfirmMet(startsAt, now)) return no("You can confirm once it's almost time (from 30 minutes before).");
      return yes("COMPLETED");
  }
}

/** Which actions a participant can take. Mirrors `nextStatus`. */
export function allowedActions(status: string, role: Role, startsAt: Date, now: Date = new Date()): BookingAction[] {
  return BOOKING_ACTIONS.filter((a) => nextStatus(status, a, role, startsAt, now).ok);
}
