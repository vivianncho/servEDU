"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { CATEGORIES, CATEGORY_KEYS } from "@/lib/catalog";
import type { ListingCard } from "@/lib/types";
import { TileGrid } from "./TileGrid";
import { Icon } from "./ui";

/** Campus listings are already scoped server-side; filtering here is instant. */
export function SearchClient({ listings, campusName }: { listings: ListingCard[]; campusName: string }) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("all");
  const [sort, setSort] = useState("match");
  const dq = useDeferredValue(q);
  const filtering = !!dq.trim() || cat !== "all";
  // The design's 11 categories always show; extra ones (e.g. Fitness) only where someone offers them.
  const cats = useMemo(() => CATEGORY_KEYS.filter((k) => !("extra" in CATEGORIES[k]) || listings.some((l) => l.category === k)), [listings]);

  const results = useMemo(() => {
    const needle = dq.trim().toLowerCase();
    let r = listings.filter(
      (l) => (cat === "all" || l.category === cat) && (!needle || `${l.title} ${l.short} ${CATEGORIES[l.category as keyof typeof CATEGORIES]?.label ?? ""} ${l.provider.firstName}`.toLowerCase().includes(needle)),
    );
    if (!filtering) r = r.filter((l) => /today|this week/.test(l.availability)); // "Open this week"
    r = [...r];
    if (sort === "price") r.sort((a, b) => (a.priceCents ?? 1e9) - (b.priceCents ?? 1e9));
    if (sort === "rating") r.sort((a, b) => (b.rating?.avg ?? 0) - (a.rating?.avg ?? 0));
    return r;
  }, [listings, dq, cat, sort, filtering]);

  return (
    <>
      <label className="searchbar">
        <Icon name="search" />
        <span className="sr">Search services</span>
        <input type="search" placeholder="Try “braids” or “calculus”" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
      </label>
      <div className="block-h" style={{ marginTop: 22 }}>Explore categories</div>
      <div className="cat-grid" role="group" aria-label="Category">
        {cats.map((k) => (
          <button key={k} aria-pressed={cat === k} onClick={() => setCat(cat === k ? "all" : k)}>{CATEGORIES[k].label}</button>
        ))}
        <button aria-pressed={cat === "all"} onClick={() => setCat("all")}>All services</button>
      </div>
      <div className="section-h">
        <h2>{filtering ? `${results.length} result${results.length === 1 ? "" : "s"}` : "Open this week"}</h2>
        <label className="sort">
          <Icon name="sort" />
          <span className="sr">Sort</span>
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="match">Recommended</option>
            <option value="price">Lowest price</option>
            <option value="rating">Top rated</option>
          </select>
        </label>
      </div>
      {results.length ? <TileGrid listings={results} /> : (
        <div className="empty"><h2>No matches</h2><p>{filtering ? "Try a different word or category." : "Nobody has openings this week yet. Try a category above."}</p></div>
      )}
      <p className="foot-note">Your campus only · {campusName}</p>
    </>
  );
}
