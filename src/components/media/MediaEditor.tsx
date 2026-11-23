"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { moveMediaAction, removeMediaAction } from "@/app/actions/marketplace";
import { MEDIA_ACCEPT, MEDIA_LIMITS } from "@/lib/media";
import type { MediaView } from "@/lib/types";
import { Icon } from "../ui";
import { prepare, upload, type Prepared } from "./upload";

type Status = "ready" | "preparing" | "queued" | "uploading" | "error";
type Item = {
  key: string;
  kind: "IMAGE" | "VIDEO";
  /** Image URL for the tile (photo, poster frame, or a local blob preview). */
  preview: string | null;
  /** Local video blob, when there's no poster frame yet. */
  videoPreview?: string;
  view?: MediaView;
  prepared?: Prepared;
  status: Status;
  progress?: number;
  error?: string;
};

export type MediaEditorHandle = {
  /** Upload everything queued to this listing. Resolves when done. */
  uploadAll(listingId: string): Promise<{ failed: number }>;
  queued(): number;
};

const fromView = (v: MediaView): Item => ({ key: v.id, kind: v.kind, preview: v.kind === "IMAGE" ? v.url : v.poster, videoPreview: v.kind === "VIDEO" && !v.poster ? v.url + "#t=0.1" : undefined, view: v, status: "ready" });
let seq = 0;

/**
 * Photo & video manager. With `listingId` (edit page) files upload as soon as
 * they're picked; without it (new listing) they queue until `uploadAll(id)`.
 */
export const MediaEditor = forwardRef<MediaEditorHandle, { listingId?: string; initial?: MediaView[] }>(function MediaEditor({ listingId, initial = [] }, ref) {
  const [items, setItems] = useState<Item[]>(() => initial.map(fromView));
  const [target, setTarget] = useState<string | null>(listingId ?? null);
  const [msg, setMsg] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const waiter = useRef<((r: { failed: number }) => void) | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const live = !!listingId;

  const patch = (key: string, p: Partial<Item>) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...p } : x)));

  useImperativeHandle(ref, () => ({
    uploadAll(id) {
      setTarget(id);
      return new Promise((resolve) => (waiter.current = resolve));
    },
    queued: () => items.filter((i) => i.status === "queued" || i.status === "preparing").length,
  }), [items]);

  // Sequential upload queue: one file at a time keeps phones responsive.
  useEffect(() => {
    if (!target || items.some((i) => i.status === "uploading")) return;
    const next = items.find((i) => i.status === "queued");
    if (!next) {
      if (waiter.current && !items.some((i) => i.status === "preparing")) {
        const w = waiter.current;
        waiter.current = null;
        w({ failed: items.filter((i) => i.status === "error").length });
      }
      return;
    }
    patch(next.key, { status: "uploading", progress: 0 });
    upload(target, next.prepared!, (p) => patch(next.key, { progress: p }))
      .then((view) => {
        [next.preview, next.videoPreview].forEach((u) => u?.startsWith("blob:") && URL.revokeObjectURL(u));
        setItems((xs) => xs.map((x) => (x.key === next.key ? fromView(view) : x)));
      })
      .catch((e: Error) => patch(next.key, { status: "error", error: e.message }));
  }, [items, target]);

  // Revoke local previews on unmount.
  const itemsRef = useRef(items);
  itemsRef.current = items;
  useEffect(() => () => itemsRef.current.forEach((i) => [i.preview, i.videoPreview].forEach((u) => u?.startsWith("blob:") && URL.revokeObjectURL(u))), []);

  async function addFiles(list: FileList | File[]) {
    setMsg(null);
    const files = Array.from(list);
    const room = MEDIA_LIMITS.perListing - items.filter((i) => i.status !== "error").length;
    if (files.length > room) setMsg(room > 0 ? `Only ${room} more can be added (max ${MEDIA_LIMITS.perListing}).` : `You've reached ${MEDIA_LIMITS.perListing} photos and videos.`);
    const take = files.slice(0, Math.max(0, room));
    const fresh: Item[] = take.map((f) => {
      const isVideo = f.type.startsWith("video/") || /\.(mov|mp4|m4v|webm)$/i.test(f.name);
      return { key: `local-${++seq}`, kind: isVideo ? "VIDEO" : "IMAGE", preview: isVideo ? null : URL.createObjectURL(f), videoPreview: isVideo ? URL.createObjectURL(f) : undefined, status: "preparing" };
    });
    setItems((xs) => [...xs, ...fresh]);
    await Promise.all(
      take.map(async (f, k) => {
        const it = fresh[k];
        const p = await prepare(f);
        if (typeof p === "string") return patch(it.key, { status: "error", error: p });
        patch(it.key, { status: "queued", prepared: p, ...(p.poster && { preview: URL.createObjectURL(p.poster) }) });
      }),
    );
  }

  async function remove(it: Item) {
    setMsg(null);
    const before = items;
    setItems((xs) => xs.filter((x) => x.key !== it.key));
    [it.preview, it.videoPreview].forEach((u) => u?.startsWith("blob:") && URL.revokeObjectURL(u));
    if (it.view && live) {
      const r = await removeMediaAction(it.view.id);
      if (!r.ok) {
        setItems(before);
        setMsg(r.error ?? "Couldn't remove it.");
      }
    }
  }

  async function move(idx: number, dir: -1 | 1) {
    const j = idx + dir;
    if (j < 0 || j >= items.length) return;
    const before = items;
    const next = [...items];
    [next[idx], next[j]] = [next[j], next[idx]];
    setItems(next);
    const it = items[idx];
    if (it.view && live) {
      const r = await moveMediaAction(it.view.id, dir === -1 ? "up" : "down");
      if (!r.ok) {
        setItems(before);
        setMsg(r.error ?? "Couldn't reorder.");
      }
    }
  }

  const busy = items.some((i) => i.status === "uploading" || i.status === "preparing");
  const canEdit = (i: Item) => (live ? i.status === "ready" : i.status === "queued" || i.status === "ready");
  const count = items.filter((i) => i.status !== "error").length;

  return (
    <div className="media-editor">
      <div
        className={`media-grid ${drag ? "drag" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files); }}
      >
        {items.map((it, idx) => (
          <div key={it.key} className={`media-tile ${it.status}`}>
            {it.preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={it.preview} alt="" />
            ) : it.videoPreview ? (
              <video src={it.videoPreview} muted playsInline preload="metadata" />
            ) : (
              <div className="tile-blank"><Icon name={it.kind === "VIDEO" ? "play" : "image"} /></div>
            )}
            {idx === 0 && it.status !== "error" && <span className="cover-chip">Cover</span>}
            {it.kind === "VIDEO" && <span className="play-chip" aria-label="Video"><Icon name="play" fill /></span>}
            {it.status === "preparing" && <span className="tile-state">Preparing…</span>}
            {it.status === "uploading" && (
              <span className="tile-state">
                <span className="bar" role="progressbar" aria-valuenow={Math.round((it.progress ?? 0) * 100)} aria-valuemin={0} aria-valuemax={100}>
                  <i style={{ width: `${Math.round((it.progress ?? 0) * 100)}%` }} />
                </span>
                {Math.round((it.progress ?? 0) * 100)}%
              </span>
            )}
            {it.status === "queued" && live && <span className="tile-state">Waiting…</span>}
            {it.status === "error" && <span className="tile-state err">{it.error}</span>}
            <div className="tile-tools">
              <button type="button" aria-label="Move earlier" onClick={() => move(idx, -1)} disabled={idx === 0 || !canEdit(it) || busy}><Icon name="up" /></button>
              <button type="button" aria-label="Move later" onClick={() => move(idx, 1)} disabled={idx === items.length - 1 || !canEdit(it) || busy}><Icon name="down" /></button>
              <button type="button" aria-label="Remove" onClick={() => remove(it)} disabled={it.status === "uploading"}><Icon name="trash" /></button>
            </div>
          </div>
        ))}
        {count < MEDIA_LIMITS.perListing && (
          <button type="button" className="media-add" onClick={() => input.current?.click()}>
            <Icon name="plus" />
            <b>{count ? "Add more" : "Add photos or videos"}</b>
            <small>{MEDIA_LIMITS.perListing - count} left</small>
          </button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept={MEDIA_ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files?.length) addFiles(e.target.files);
          e.target.value = "";
        }}
      />
      {msg && <p className="alert error" role="alert">{msg}</p>}
      <small className="sub">
        Up to {MEDIA_LIMITS.perListing}. The first one is the cover in Discover; several play as a slideshow. Videos up to {MEDIA_LIMITS.videoSeconds}s.
        {!live && count > 0 && " They upload when you publish."}
      </small>
    </div>
  );
});
