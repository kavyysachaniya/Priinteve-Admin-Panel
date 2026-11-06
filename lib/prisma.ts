import type { Prisma, PrismaClient } from "@prisma/client";
import { currentCompany } from "@/lib/company-context";
import { unscopedPrisma } from "@/lib/prisma-unscoped";

// The database client for all app code. Each query runs in a short transaction that names the
// current company and switches to a restricted role, so PostgreSQL itself applies the company
// separation: reads see only that company, new rows get its id, and anything else is refused
// (Row-Level Security, see scripts/apply-rls.ts). Services never filter by company.

/** One statement, so setting up costs one round trip. Both settings end with the transaction. */
function scopeStatement(client: Pick<Prisma.TransactionClient, "$executeRaw">, companyId: string) {
  return client.$executeRaw`SELECT set_config('app.company_id', ${companyId}, TRUE), set_config('role', 'company_tenant', TRUE)`;
}

type AnyDelegate = Record<string, (args?: unknown) => Prisma.PrismaPromise<unknown>>;

function scopedModel(modelName: string) {
  const model = (unscopedPrisma as unknown as Record<string, AnyDelegate>)[modelName];
  return new Proxy(model, {
    get(_target, operation: string) {
      return async (args?: unknown) => {
        const { id } = await currentCompany();
        const [, result] = await unscopedPrisma.$transaction([scopeStatement(unscopedPrisma, id), model[operation](args)]);
        return result;
      };
    },
  });
}

async function scopedTransaction(
  work: unknown,
  options?: { maxWait?: number; timeout?: number; isolationLevel?: Prisma.TransactionIsolationLevel },
) {
  if (typeof work !== "function") {
    throw new Error("Use the callback form of prisma.$transaction, so the company applies to every step.");
  }
  const { id } = await currentCompany();
  return unscopedPrisma.$transaction(async (tx) => {
    await scopeStatement(tx, id);
    return work(tx);
  }, options);
}

const LIFECYCLE = new Set(["$connect", "$disconnect", "$on"]);
const models = new Map<string, unknown>();

export const prisma = new Proxy(unscopedPrisma, {
  get(target, property: string | symbol) {
    if (typeof property === "symbol") return Reflect.get(target, property);
    if (property === "$transaction") return scopedTransaction;
    if (LIFECYCLE.has(property)) return (target as unknown as Record<string, () => unknown>)[property].bind(target);
    if (property.startsWith("$") || property.startsWith("_")) {
      throw new Error(`prisma.${property} isn't available: it would run outside the company's scope.`);
    }
    if (!models.has(property)) models.set(property, scopedModel(property));
    return models.get(property);
  },
}) as PrismaClient;

/** Standard transaction configuration for Neon serverless auto-wake resilience */
export const TX_OPTIONS = {
  maxWait: 15000, // 15s wait for connection (handles Neon compute node cold-starts)
  timeout: 30000, // 30s execution timeout
};
