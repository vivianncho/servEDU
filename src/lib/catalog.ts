// Shared, pure catalog helpers. Safe to import from client and server code.

export const CATEGORIES = {
  hair: { label: "Hair", group: "Hair & beauty", icon: "scissors" },
  nails: { label: "Nails", group: "Hair & beauty", icon: "sparkle" },
  makeup: { label: "Makeup", group: "Hair & beauty", icon: "brush" },
  food: { label: "Food & cakes", group: "Food", icon: "cake" },
  mealprep: { label: "Meal prep", group: "Food", icon: "cake" },
  photography: { label: "Photos", group: "Photos", icon: "camera" },
  tutoring: { label: "Tutoring", group: "Tutoring", icon: "book" },
  career: { label: "Career", group: "Career", icon: "doc" },
  moving: { label: "Moving", group: "Moving", icon: "box" },
  tech: { label: "Tech help", group: "Tech help", icon: "laptop" },
  alterations: { label: "Alterations", group: "Alterations", icon: "needle" },
  fitness: { label: "Fitness", group: "Fitness", icon: "dumbbell", extra: true },
} as const;
export type CategoryKey = keyof typeof CATEGORIES;
export const CATEGORY_KEYS = Object.keys(CATEGORIES) as CategoryKey[];
export const isCategory = (k: string): k is CategoryKey => k in CATEGORIES;
export const categoryLabel = (k: string) => (isCategory(k) ? CATEGORIES[k].label : k);
export const categoryIcon = (k: string) => (isCategory(k) ? CATEGORIES[k].icon : "sparkle");
/** Chip label on cards, e.g. "HAIR & BEAUTY". */
export const categoryGroup = (k: string) => (isCategory(k) ? CATEGORIES[k].group : categoryLabel(k));

export const LOCATIONS = {
  provider: "Provider's residence hall",
  customer: "Your place",
  campus: "Agreed campus spot",
  remote: "Online",
} as const;
export type LocationKey = keyof typeof LOCATIONS;
export const LOCATION_KEYS = Object.keys(LOCATIONS) as LocationKey[];
export const isLocation = (k: string): k is LocationKey => k in LOCATIONS;

export const PRICING_TYPES = ["FIXED", "STARTING_AT", "HOURLY", "QUOTE"] as const;
export type PricingType = (typeof PRICING_TYPES)[number];

export const money = (cents: number) => "$" + (cents / 100).toFixed(cents % 100 ? 2 : 0);

/** Card / button price. Quote services are never shown with a number. */
export function priceLabel(pricing: string, cents: number | null): string {
  switch (pricing) {
    case "FIXED":
      return money(cents ?? 0);
    case "STARTING_AT":
      return "From " + money(cents ?? 0);
    case "HOURLY":
      return money(cents ?? 0) + "/hr";
    default:
      return "Request a quote";
  }
}

export function priceNote(pricing: string): string {
  switch (pricing) {
    case "FIXED":
      return "Fixed price";
    case "STARTING_AT":
      return "Starting price. Final price depends on options.";
    case "HOURLY":
      return "Billed per hour";
    default:
      return "Price set by quote after you share details";
  }
}

export const splitList = (s: string, sep: string | RegExp = "\n") =>
  s.split(sep).map((x) => x.trim()).filter(Boolean);

export function durationLabel(mins: number, note: string) {
  if (note) return note;
  if (mins < 60) return `${mins} minutes`;
  const h = mins / 60;
  return Number.isInteger(h) ? `${h} hour${h === 1 ? "" : "s"}` : `${h.toFixed(1)} hours`;
}

export const BOOKING_STATUS_TEXT: Record<string, string> = {
  REQUESTED: "Requested",
  RESCHEDULE_PROPOSED: "New time proposed",
  ACCEPTED: "Confirmed",
  COMPLETED: "Completed",
  DECLINED: "Declined",
  CANCELLED: "Cancelled",
};

/** Format an instant in the campus timezone. */
export function fmtInZone(d: Date | string, tz: string) {
  const date = typeof d === "string" ? new Date(d) : d;
  return {
    day: date.toLocaleDateString("en-US", { timeZone: tz, weekday: "short", month: "numeric", day: "numeric" }),
    time: date.toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }),
  };
}
