// View models passed from server components to client components (plain JSON).

export type ProviderMini = {
  id: string;
  firstName: string;
  lastInitial: string;
  avatarHue: number;
  avatarKey?: string | null;
  /** SCHOOL_EMAIL | MANUAL_REVIEW — decides the badge copy. */
  studentVerificationMethod?: string | null;
};

export type ListingCard = {
  id: string;
  title: string;
  category: string;
  short: string;
  pricing: string;
  priceCents: number | null;
  hue: number;
  provider: ProviderMini;
  /** Gallery in display order; the first item is the cover. Empty = generated art. */
  media: MediaView[];
  /** Computed from visible reviews only. null = "New provider" (never a default 5.0). */
  rating: { avg: number; count: number } | null;
  completed: number;
  saved: boolean;
  availability: string;
  interestMatch: boolean;
  createdAt: string;
};

export type MediaView = { id: string; kind: "IMAGE" | "VIDEO"; url: string; poster: string | null; width: number | null; height: number | null };
