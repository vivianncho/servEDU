// Client-safe media helpers.
import type { MediaView } from "./types";

export const mediaUrl = (key: string) => `/media/${key}`;

export function toMediaView(m: { id: string; kind: string; key: string; posterKey: string | null; width: number | null; height: number | null }): MediaView {
  return { id: m.id, kind: m.kind === "VIDEO" ? "VIDEO" : "IMAGE", url: mediaUrl(m.key), poster: m.posterKey ? mediaUrl(m.posterKey) : null, width: m.width, height: m.height };
}

/** Limits mirrored on the client for instant feedback (the server re-checks). */
export const MEDIA_LIMITS = { perListing: 8, imageMB: 10, videoMB: 75, videoSeconds: 90 } as const;
export const MEDIA_ACCEPT = "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm";
