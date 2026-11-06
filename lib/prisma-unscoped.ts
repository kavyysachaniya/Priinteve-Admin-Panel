import { PrismaClient } from "@prisma/client";

// The raw database client, which sees every company. Only lib/prisma.ts, lib/company-context.ts,
// lib/services/platform/* and one-off scripts may import it (scripts/check-company-isolation.ts
// enforces this). Everything else uses `prisma` from lib/prisma.ts.

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

// Neon closes pooled connections that sit idle (and suspends compute after ~5 min). Prisma's
// engine logs each one as "Error in PostgreSQL connection ... Closed / ConnectionReset (10054)",
// but it transparently reconnects on the next query, so nothing actually fails. Drop just that
// message; every other engine/query error is still printed.
const IDLE_DISCONNECT = /^Error in PostgreSQL connection: Error \{ kind: (Closed|Io, cause: Some\(Os \{ code: (10054|104|10053)\b)/;

function createClient() {
  const client = new PrismaClient({
    log: [
      { emit: "event", level: "error" },
      ...(process.env.NODE_ENV === "development" ? [{ emit: "stdout" as const, level: "warn" as const }] : []),
    ],
  });
  client.$on("error", (e) => {
    if (IDLE_DISCONNECT.test(e.message)) return;
    console.error("prisma:error", e.message);
  });
  return client;
}

export const unscopedPrisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = unscopedPrisma;
