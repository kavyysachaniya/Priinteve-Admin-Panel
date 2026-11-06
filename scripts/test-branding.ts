// Branding rules that need no database: what counts as an image, and colours staying readable.
import assert from "node:assert";
import { brandThemeCss, contrastRatio, normalizeBrandColor, readableBrandColors, sniffImageType, validateBrandAsset, validateLetterheadMargins, BRAND_ASSET_MAX_BYTES } from "../lib/branding";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);

assert.strictEqual(sniffImageType(PNG), "image/png");
assert.strictEqual(sniffImageType(JPEG), "image/jpeg");
for (const [name, bytes] of Object.entries({
  svg: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'),
  html: Buffer.from("<html><script>alert(1)</script></html>"),
  gif: Buffer.from("GIF89a"),
  empty: Buffer.alloc(0),
  short: Buffer.from([0x89, 0x50]),
})) {
  assert.strictEqual(sniffImageType(bytes), null, `${name} isn't accepted`);
  assert.notStrictEqual(validateBrandAsset(bytes), null, `${name} gets an error message`);
}
assert.strictEqual(validateBrandAsset(PNG), null);
assert.notStrictEqual(validateBrandAsset(Buffer.concat([PNG, Buffer.alloc(BRAND_ASSET_MAX_BYTES)])), null, "oversized files are refused");

assert.strictEqual(validateLetterheadMargins(45, 25), null);
assert.strictEqual(validateLetterheadMargins(0, 0), null);
for (const [top, bottom] of [[-1, 25], [45, 121], [1.5, 25], [120, 120], [NaN, 25]]) {
  assert.notStrictEqual(validateLetterheadMargins(top, bottom), null, `${top}/${bottom} is refused`);
}

assert.strictEqual(normalizeBrandColor("#0D3B33"), "#0d3b33");
assert.strictEqual(normalizeBrandColor(" #abcdef "), "#abcdef");
for (const bad of ["", "red", "#12", "#gggggg", "#123456;}body{display:none}", "url(x)"]) {
  assert.strictEqual(normalizeBrandColor(bad), null, `${bad} is refused`);
}

for (const color of ["#ffffff", "#ffff00", "#f5f5f5", "#000000", "#0a0a0a", "#0d3b33", "#2563eb", "#ff0000", "#808080"]) {
  const { light, dark } = readableBrandColors(color);
  assert(contrastRatio(light.color, "#ffffff") >= 3, `${color} is visible on the light theme, got ${light.color}`);
  assert(contrastRatio(dark.color, "#1c1b19") >= 3, `${color} is visible on the dark theme, got ${dark.color}`);
  assert(contrastRatio(light.color, light.foreground) >= 4.5, `text on ${color} is readable (light)`);
  assert(contrastRatio(dark.color, dark.foreground) >= 4.5, `text on ${color} is readable (dark)`);
}

const css = brandThemeCss("#2563eb");
assert(css?.includes("--primary:"), "sets the main colour");
assert(css?.includes("--sidebar-primary:"), "sets the sidebar colour");
assert(css?.includes("html.dark"), "covers the dark theme");
assert.strictEqual(brandThemeCss(null), null);
assert.strictEqual(brandThemeCss("#123456;}body{display:none}"), null, "bad stored values produce no CSS");

console.log("PASS: test-branding");
