// lib/auth/safe-redirect.ts
const ORIGIN = "http://internal.invalid";

/** Only same-site relative paths are allowed, so a crafted login link can't send users elsewhere. */
export function safeCallbackUrl(raw: string | null | undefined, fallback = "/dashboard"): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return fallback;
  try {
    const url = new URL(raw, ORIGIN);
    // Check the normalised path too: "/.//evil.com" normalises to "//evil.com".
    if (url.origin !== ORIGIN || url.pathname.startsWith("//")) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
