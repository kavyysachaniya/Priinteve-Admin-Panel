// Which company a request belongs to, from its web address. No database access, so proxy.ts can use
// it and it's tested offline (scripts/test-company-host.ts).

/** Set by proxy.ts on every request. proxy.ts always overwrites it, so a browser can't choose it. */
export const COMPANY_HEADER = "x-company-slug";

/** Addresses that can never be a company's. */
export const RESERVED_SLUGS = new Set(["www", "admin", "app", "api", "mail", "static", "assets"]);

export const isValidCompanySlug = (slug: string) =>
  /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/.test(slug) && !RESERVED_SLUGS.has(slug);

/**
 * `acme.example.com` is company `acme` when the root domain is `example.com`. Any other address
 * (the root domain itself, localhost, a vercel.app address) is the default company, if one is set.
 */
export function companySlugFromHost(
  host: string | null | undefined,
  rootDomain: string | null | undefined,
  defaultSlug: string | null | undefined,
): string | null {
  const name = (host ?? "").split(":")[0].trim().toLowerCase();
  const root = rootDomain?.trim().toLowerCase();
  if (root && name.endsWith(`.${root}`)) {
    const sub = name.slice(0, -(root.length + 1));
    return isValidCompanySlug(sub) ? sub : null;
  }
  return defaultSlug?.trim().toLowerCase() || null;
}
