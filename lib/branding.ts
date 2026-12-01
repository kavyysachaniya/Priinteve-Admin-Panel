// Branding rules with no database access, so client code can use them and they're tested offline
// (scripts/test-branding.ts).

export const BRAND_ASSET_KINDS = ["logo", "favicon", "signature", "stamp", "letterhead", "invoiceLetterhead"] as const;
export type BrandAssetKind = (typeof BRAND_ASSET_KINDS)[number];

/** The login page needs these before anyone signs in. Signature, stamp and letterheads need a staff session. */
export const PUBLIC_BRAND_ASSETS: readonly BrandAssetKind[] = ["logo", "favicon"];

export const BRAND_ASSET_MAX_BYTES = 2 * 1024 * 1024;

export const BRAND_ASSET_LABELS: Record<BrandAssetKind, string> = {
  logo: "Logo",
  favicon: "Browser tab icon",
  signature: "Signature",
  stamp: "Stamp",
  letterhead: "Letterhead",
  invoiceLetterhead: "Invoice letterhead",
};

export const LETTERHEAD_KINDS = ["letterhead", "invoiceLetterhead"] as const;
export type LetterheadKind = (typeof LETTERHEAD_KINDS)[number];

/** A letterhead's clear space, in mm. What's left of the 297 mm page must still hold the document. */
export const LETTERHEAD_MARGIN_MAX_MM = 120;
export const LETTERHEAD_CONTENT_MIN_MM = 120;

/** An error message for the user, or null if the margins are fine. */
export function validateLetterheadMargins(topMm: number, bottomMm: number): string | null {
  const inRange = (mm: number) => Number.isInteger(mm) && mm >= 0 && mm <= LETTERHEAD_MARGIN_MAX_MM;
  if (!inRange(topMm) || !inRange(bottomMm)) return `Margins must be whole numbers from 0 to ${LETTERHEAD_MARGIN_MAX_MM} mm.`;
  if (297 - topMm - bottomMm < LETTERHEAD_CONTENT_MIN_MM) return "These margins leave too little room for the document. Make them smaller.";
  return null;
}

/** Reads the file's actual type from its first bytes. A file's name and stated type can't be trusted. */
export function sniffImageType(bytes: Uint8Array): "image/png" | "image/jpeg" | null {
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= png.length && png.every((b, i) => bytes[i] === b)) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  return null;
}

/** An error message for the user, or null if the file is fine. */
export function validateBrandAsset(bytes: Uint8Array): string | null {
  if (bytes.length > BRAND_ASSET_MAX_BYTES) return "Images must be 2 MB or smaller.";
  if (!sniffImageType(bytes)) return "Only PNG and JPG images can be used.";
  return null;
}

export function normalizeBrandColor(value: string | null | undefined): string | null {
  const color = value?.trim().toLowerCase() ?? "";
  return /^#[0-9a-f]{6}$/.test(color) ? color : null;
}

type Rgb = [number, number, number];

const toRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const toHex = (rgb: Rgb) => `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;
const mix = (rgb: Rgb, target: number, amount: number) => rgb.map((c) => c + (target - c) * amount) as Rgb;

function luminance(hex: string) {
  const [r, g, b] = toRgb(hex).map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Moves a colour toward black or white until it stands out against the background. */
function visibleOn(hex: string, background: string, target: number) {
  const rgb = toRgb(hex);
  for (let amount = 0; amount <= 1; amount += 0.05) {
    const candidate = toHex(mix(rgb, target, amount));
    if (contrastRatio(candidate, background) >= 4.5) return candidate;
  }
  return toHex([target, target, target]);
}

const textOn = (hex: string) => (contrastRatio(hex, "#ffffff") >= contrastRatio(hex, "#111111") ? "#ffffff" : "#111111");

/** Any colour a company picks stays usable: buttons, links and sidebar stay readable in both themes. */
export function readableBrandColors(brandColor: string) {
  const light = visibleOn(brandColor, "#ffffff", 0);
  const dark = visibleOn(brandColor, "#1c1b19", 255);
  return {
    light: { color: light, foreground: textOn(light) },
    dark: { color: dark, foreground: textOn(dark) },
  };
}

/** Overrides the theme's main colour. Only a validated colour reaches the CSS, so nothing can be injected. */
export function brandThemeCss(brandColor: string | null | undefined): string | null {
  const color = normalizeBrandColor(brandColor);
  if (!color) return null;
  const { light, dark } = readableBrandColors(color);
  const vars = (c: { color: string; foreground: string }) =>
    `--primary:${c.color};--primary-foreground:${c.foreground};--sidebar-primary:${c.color};--sidebar-primary-foreground:${c.foreground};--ring:${c.color};`;
  return `html:root{${vars(light)}}html.dark{${vars(dark)}}`;
}
