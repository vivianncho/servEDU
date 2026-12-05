import { describe, expect, it, vi } from "vitest";
import { campusPalettes, contrast } from "../src/lib/theme";
import { hashCode } from "../src/server/verification/codes";

describe("school themes stay readable", () => {
  // Navy, crimson, teal, plus the hard cases: bright yellow, near-white, pure black.
  for (const color of ["#173e78", "#9b1b30", "#0f6b5c", "#ffd200", "#f4f4f4", "#000000"]) {
    it(color, () => {
      const { light, dark } = campusPalettes(color, "#f5bb38");
      expect(contrast(light["--brand"], "#ffffff")).toBeGreaterThanOrEqual(4.5); // button text
      expect(contrast(light["--ink"], "#ffffff")).toBeGreaterThanOrEqual(7); // headings
      expect(contrast(light["--hero"], "#ffffff")).toBeGreaterThanOrEqual(7); // Discover header
      expect(contrast(dark["--brand"], dark["--bg"])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(dark["--brand-ink"], dark["--brand"])).toBeGreaterThanOrEqual(4.5);
    });
  }
  it("falls back to the default palette for bad input", () => {
    expect(campusPalettes("red; } body { display:none", "#fff").light["--brand"]).toBe("#173e78");
  });
});

describe("code hashes are keyed with AUTH_SECRET", () => {
  it("a different secret gives a different hash (a leaked DB alone can't be brute-forced)", () => {
    const a = hashCode("a@demo.edu", "123456");
    vi.stubEnv("AUTH_SECRET", "x".repeat(40));
    const b = hashCode("a@demo.edu", "123456");
    vi.unstubAllEnvs();
    expect(a).not.toBe(b);
  });
});
