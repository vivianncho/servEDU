// Pure time-slot generation from weekly availability windows (campus timezone).

export type Window = { weekday: number; startMinute: number; endMinute: number };
export type Interval = { startsAt: Date; endsAt: Date };

export const SLOT_STEP_MINS = 60;
export const LEAD_TIME_MS = 2 * 60 * 60 * 1000; // no bookings less than 2h out
export const HORIZON_DAYS = 10;

/** Wall-clock parts of an instant in a timezone. */
export function zonedParts(date: Date, tz: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
      weekday: "short",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday);
  return { y: +parts.year, mo: +parts.month - 1, d: +parts.day, h: +parts.hour, mi: +parts.minute, s: +parts.second, weekday };
}

/** UTC instant for a wall-clock time (date + minutes after midnight) in a timezone. */
export function zonedToUtc(y: number, mo: number, d: number, minutes: number, tz: string): Date {
  const guess = Date.UTC(y, mo, d, 0, minutes);
  const p = zonedParts(new Date(guess), tz);
  const offset = Date.UTC(p.y, p.mo, p.d, p.h, p.mi, p.s) - guess;
  return new Date(guess - offset);
}

const overlaps = (a: Interval, b: Interval) => a.startsAt < b.endsAt && b.startsAt < a.endsAt;

export function openSlots(opts: {
  windows: Window[];
  durationMins: number;
  busy: Interval[];
  tz: string;
  now?: Date;
  limit?: number;
}): Date[] {
  const { windows, durationMins, busy, tz, now = new Date(), limit = 12 } = opts;
  const earliest = now.getTime() + LEAD_TIME_MS;
  const dur = Math.max(15, durationMins) * 60_000;
  const out: Date[] = [];
  for (let day = 0; day < HORIZON_DAYS && out.length < limit; day++) {
    const p = zonedParts(new Date(now.getTime() + day * 86_400_000), tz);
    for (const w of windows.filter((x) => x.weekday === p.weekday).sort((a, b) => a.startMinute - b.startMinute)) {
      for (let m = w.startMinute; m * 60_000 + dur <= w.endMinute * 60_000; m += SLOT_STEP_MINS) {
        const startsAt = zonedToUtc(p.y, p.mo, p.d, m, tz);
        if (startsAt.getTime() < earliest) continue;
        const slot = { startsAt, endsAt: new Date(startsAt.getTime() + dur) };
        if (busy.some((b) => overlaps(slot, b))) continue;
        out.push(startsAt);
        if (out.length >= limit) return out;
      }
    }
  }
  return out;
}

/** "Available today" / "Available this week" / "Next opening Sat" / "No openings". */
export function availabilityLabel(first: Date | undefined, tz: string, now: Date = new Date()): string {
  if (!first) return "No openings this week";
  const a = zonedParts(first, tz);
  const b = zonedParts(now, tz);
  const days = Math.round((Date.UTC(a.y, a.mo, a.d) - Date.UTC(b.y, b.mo, b.d)) / 86_400_000);
  if (days === 0) return "Available today";
  if (days <= 6 - b.weekday) return "Available this week";
  return "Next opening " + first.toLocaleDateString("en-US", { timeZone: tz, weekday: "short" });
}
