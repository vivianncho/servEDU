// School themes: a campus's two colors (primary + accent) become the app's palette.
// Pure functions, safe on server and client. Text colors are adjusted until they
// meet WCAG contrast, so any school color stays readable in light and dark mode.

export const DEFAULT_COLORS = { primary: "#173e78", accent: "#f5bb38" };

type RGB = [number, number, number];
const HEX = /^#[0-9a-f]{6}$/i;

export const isHexColor = (s: unknown): s is string => typeof s === "string" && HEX.test(s);

const toRgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
const toHex = (c: RGB) => "#" + c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("");
/** Mix `a` toward `b` by t (0 = a, 1 = b). */
const mix = (a: string, b: string, t: number) => {
  const [x, y] = [toRgb(a), toRgb(b)];
  return toHex(x.map((v, i) => v + (y[i] - v) * t) as RGB);
};
const lum = (hex: string) => {
  const [r, g, b] = toRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
/** Step `color` toward `toward` until it reaches `ratio` contrast against `bg`. */
const ensure = (color: string, bg: string, ratio: number, toward: string) => {
  let c = color;
  for (let t = 0.1; contrast(c, bg) < ratio && t <= 1; t += 0.1) c = mix(color, toward, t);
  return c;
};

const WHITE = "#ffffff";
const BLACK = "#000000";
const DARK_BG_BASE = "#070a12";

export type Palette = Record<string, string>;

export function campusPalettes(primaryIn: string, accentIn: string): { light: Palette; dark: Palette } {
  const primary = isHexColor(primaryIn) ? primaryIn.toLowerCase() : DEFAULT_COLORS.primary;
  const accent = isHexColor(accentIn) ? accentIn.toLowerCase() : DEFAULT_COLORS.accent;

  // Light: the school color on white buttons/links (≥4.5:1), tinted page and cards.
  const bg = mix(primary, WHITE, 0.96);
  const brand = ensure(primary, WHITE, 4.5, BLACK);
  const light: Palette = {
    "--brand": brand,
    "--brand-ink": WHITE,
    "--brand-deep": brand,
    "--brand-soft": mix(primary, WHITE, 0.88),
    "--soft": mix(primary, WHITE, 0.91),
    "--soft-2": mix(primary, WHITE, 0.94),
    "--bg": bg,
    "--line": mix(primary, WHITE, 0.84),
    "--ink": ensure(mix(primary, BLACK, 0.35), WHITE, 9, BLACK),
    "--hero": ensure(mix(primary, BLACK, 0.55), WHITE, 12, BLACK),
    "--accent": accent,
    "--theme-color": ensure(mix(primary, BLACK, 0.55), WHITE, 12, BLACK),
  };

  // Dark: deep school-tinted surfaces, a light version of the color for buttons/links.
  const dbg = mix(primary, DARK_BG_BASE, 0.88);
  const dbrand = ensure(mix(primary, WHITE, 0.55), dbg, 7, WHITE);
  const dark: Palette = {
    "--bg": dbg,
    "--surface": mix(primary, DARK_BG_BASE, 0.8),
    "--soft": mix(primary, DARK_BG_BASE, 0.7),
    "--soft-2": mix(primary, DARK_BG_BASE, 0.75),
    "--line": mix(primary, DARK_BG_BASE, 0.62),
    "--brand": dbrand,
    "--brand-ink": ensure(mix(primary, BLACK, 0.6), dbrand, 7, BLACK),
    "--brand-soft": mix(primary, DARK_BG_BASE, 0.7),
    "--brand-deep": ensure(primary, WHITE, 4.5, BLACK),
    "--hero": mix(primary, DARK_BG_BASE, 0.82),
    "--accent": ensure(accent, dbg, 3, WHITE),
    "--theme-color": mix(primary, DARK_BG_BASE, 0.82),
  };
  return { light, dark };
}

const decls = (p: Palette) => Object.entries(p).map(([k, v]) => `${k}:${v}`).join(";");

/**
 * CSS that applies a school's palette. Selectors are one step more specific than the
 * defaults in globals.css, so they win regardless of stylesheet order.
 */
export function campusThemeCss(primary: string, accent: string): string {
  const { light, dark } = campusPalettes(primary, accent);
  return [
    `html:root{${decls(light)}}`,
    `@media (prefers-color-scheme: dark){html:root:not([data-theme="light"]){${decls(dark)}}}`,
    `html:root[data-theme="dark"]{${decls(dark)}}`,
  ].join("\n");
}

/** The school color as a solid tile/button background that carries white text. */
export const schoolSwatch = (primary: string) => campusPalettes(primary, DEFAULT_COLORS.accent).light["--brand"];
