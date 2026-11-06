import { AsyncLocalStorage } from "node:async_hooks";
import { headers } from "next/headers";
import type { Company } from "@prisma/client";
import { COMPANY_HEADER } from "@/lib/company-host";
import { unscopedPrisma } from "@/lib/prisma-unscoped";

// Which company the current work belongs to. Web requests: the address, via proxy.ts. Scripts:
// runWithCompany(), or CLI_COMPANY_SLUG. If none applies, nothing runs: there's no default company
// for the database to fall back on. Details: docs/COMPANIES.md.

/** No such company, or it's suspended. Pages show a notice; nothing can read or write. */
export class CompanyUnavailableError extends Error {
  constructor() {
    super("This company isn't available.");
    this.name = "CompanyUnavailableError";
  }
}

const CACHE_MS = 30_000;
const cache = new Map<string, { at: number; company: Company | null }>();

export function clearCompanyCache() {
  cache.clear();
}

async function companyBySlug(slug: string): Promise<Company | null> {
  const hit = cache.get(slug);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.company;
  const company = await unscopedPrisma.company.findUnique({ where: { slug } });
  // Random addresses each add an entry, so keep this bounded.
  if (cache.size > 2000) cache.clear();
  cache.set(slug, { at: Date.now(), company });
  return company;
}

const scriptCompany = new AsyncLocalStorage<string>();

/** Runs `fn` as a company, for scripts and for setting up a new company. */
export function runWithCompany<T>(slug: string, fn: () => Promise<T>): Promise<T> {
  return scriptCompany.run(slug, fn);
}

async function currentSlug(): Promise<string | null> {
  const explicit = scriptCompany.getStore();
  if (explicit) return explicit;
  try {
    return (await headers()).get(COMPANY_HEADER);
  } catch {
    // Not in a web request, so this is a script.
    return process.env.CLI_COMPANY_SLUG || null;
  }
}

export async function currentCompany(): Promise<Company> {
  const slug = await currentSlug();
  const company = slug ? await companyBySlug(slug) : null;
  if (!company || company.status !== "ACTIVE") throw new CompanyUnavailableError();
  return company;
}

/** Null instead of an error, for the page layout that shows the notice. */
export async function currentCompanyOrNull(): Promise<Company | null> {
  try {
    return await currentCompany();
  } catch (err) {
    if (err instanceof CompanyUnavailableError) return null;
    throw err;
  }
}
