"use client";
// Browser-side preparation + upload. Photos are downscaled before upload (phone
// photos are often 4–12 MB; 2048px JPEGs are ~400 KB and look the same in the
// app). Videos get a poster frame captured here so lists and reels show a
// still without any server-side video processing.

import { MEDIA_LIMITS } from "@/lib/media";
import type { MediaView } from "@/lib/types";

const MAX_SIDE = 2048;

export type Prepared = { file: Blob; name: string; kind: "IMAGE" | "VIDEO"; poster?: Blob; width?: number; height?: number };

function canvasBlob(canvas: HTMLCanvasElement, type: string, q: number) {
  return new Promise<Blob | null>((res) => canvas.toBlob(res, type, q));
}

async function prepareImage(file: File): Promise<Prepared> {
  if (file.type === "image/gif") return { file, name: file.name, kind: "IMAGE" }; // keep animation
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const width = Math.round(bmp.width * scale), height = Math.round(bmp.height * scale);
    if (scale === 1 && file.size < 1.5 * 1024 * 1024) {
      bmp.close();
      return { file, name: file.name, kind: "IMAGE", width, height };
    }
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff"; // JPEG has no transparency
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bmp, 0, 0, width, height);
    bmp.close();
    const blob = await canvasBlob(canvas, "image/jpeg", 0.86);
    return blob ? { file: blob, name: file.name.replace(/\.\w+$/, "") + ".jpg", kind: "IMAGE", width, height } : { file, name: file.name, kind: "IMAGE" };
  } catch {
    return { file, name: file.name, kind: "IMAGE" }; // server validates; let it decide
  }
}

/** Read duration/size and grab a frame ~0.5s in. Never throws; poster is optional. */
function inspectVideo(file: File): Promise<{ duration: number; poster?: Blob; width?: number; height?: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    let settled = false;
    const finish = (r: { duration: number; poster?: Blob; width?: number; height?: number }) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      resolve(r);
    };
    const timer = setTimeout(() => finish({ duration: 0 }), 8000);
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.onloadedmetadata = () => {
      v.currentTime = Math.min(0.5, (v.duration || 1) / 3);
    };
    v.onseeked = async () => {
      const scale = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight, 1));
      const c = document.createElement("canvas");
      c.width = Math.round(v.videoWidth * scale);
      c.height = Math.round(v.videoHeight * scale);
      let poster: Blob | undefined;
      try {
        c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
        poster = (await canvasBlob(c, "image/jpeg", 0.8)) ?? undefined;
      } catch {}
      clearTimeout(timer);
      finish({ duration: v.duration, poster, width: v.videoWidth || undefined, height: v.videoHeight || undefined });
    };
    v.onerror = () => {
      clearTimeout(timer);
      finish({ duration: 0 });
    };
    v.src = url;
  });
}

/** Validate on the client for instant feedback, then prepare. Returns an error string or the prepared upload. */
export async function prepare(file: File): Promise<Prepared | string> {
  const isVideo = file.type.startsWith("video/") || /\.(mov|mp4|m4v|webm)$/i.test(file.name);
  const isImage = file.type.startsWith("image/") || /\.(jpe?g|png|webp|gif)$/i.test(file.name);
  if (/\.(heic|heif|avif)$/i.test(file.name) || /hei[cf]|avif/.test(file.type)) return "HEIC/AVIF isn't supported yet. Export the photo as JPEG.";
  if (!isVideo && !isImage) return `${file.name}: use a photo (JPEG, PNG, WebP, GIF) or a video (MP4, MOV, WebM).`;
  if (isVideo) {
    if (file.size > MEDIA_LIMITS.videoMB * 1024 * 1024) return `${file.name} is over ${MEDIA_LIMITS.videoMB} MB. Trim it or record a shorter clip.`;
    const info = await inspectVideo(file);
    if (info.duration > MEDIA_LIMITS.videoSeconds + 0.5) return `${file.name} is ${Math.round(info.duration)}s. Keep videos under ${MEDIA_LIMITS.videoSeconds} seconds.`;
    return { file, name: file.name, kind: "VIDEO", poster: info.poster, width: info.width, height: info.height };
  }
  const p = await prepareImage(file);
  if (p.file.size > MEDIA_LIMITS.imageMB * 1024 * 1024) return `${file.name} is over ${MEDIA_LIMITS.imageMB} MB.`;
  return p;
}

/** Upload with progress (fetch can't report upload progress, XHR can). */
export function upload(listingId: string, p: Prepared, onProgress: (fraction: number) => void): Promise<MediaView> {
  return new Promise((resolve, reject) => {
    const fd = new FormData();
    fd.append("file", p.file, p.name);
    if (p.poster) fd.append("poster", p.poster, "poster.jpg");
    if (p.width) fd.append("width", String(p.width));
    if (p.height) fd.append("height", String(p.height));
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/listings/${listingId}/media`);
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      const body = xhr.response as { media?: MediaView; error?: string } | null;
      if (xhr.status === 200 && body?.media) resolve(body.media);
      else reject(new Error(body?.error ?? "Upload failed. Try again."));
    };
    xhr.onerror = () => reject(new Error("Network error. Check your connection and try again."));
    xhr.send(fd);
  });
}
