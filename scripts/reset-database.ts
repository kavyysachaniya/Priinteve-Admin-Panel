// PERMANENTLY deletes all data in the database in .env. There is no undo. The database, its tables
// and the list of companies stay, so the app still opens.
//
//   npx tsx scripts/reset-database.ts
//
// It shows which database it will empty and asks you to type its name, and won't run without an
// interactive terminal, so nothing can trigger it unattended.
//
// Every user is deleted too, so nobody can sign in afterwards. To create the demo admin:
//   CLI_COMPANY_SLUG=priinteve npx tsx prisma/seed.ts
import { createInterface } from "node:readline/promises";
import { Prisma } from "@prisma/client";
import { unscopedPrisma as db } from "../lib/prisma-unscoped";

async function run() {
  if (!process.stdin.isTTY) throw new Error("Run this yourself in a terminal: it needs you to type a confirmation.");

  const [{ database }] = await db.$queryRaw<Array<{ database: string }>>`SELECT current_database() AS database`;
  const host = new URL(process.env.DATABASE_URL as string).hostname;
  const tables = Prisma.dmmf.datamodel.models.map((m) => m.dbName ?? m.name).filter((t) => t !== "Company");
  const [{ users }] = await db.$queryRaw<Array<{ users: bigint }>>`SELECT count(*) AS users FROM "User"`;

  console.log(`\nThis PERMANENTLY deletes all data in database "${database}" on ${host}:`);
  console.log(`${tables.length} tables, including ${Number(users)} users. There is no undo.\n`);

  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const typed = await prompt.question(`Type the database name (${database}) to confirm: `);
  prompt.close();
  if (typed.trim() !== database) {
    console.log("Names don't match. Nothing was deleted.");
    return;
  }

  await db.$executeRawUnsafe(`TRUNCATE TABLE ${tables.map((t) => `"${t}"`).join(", ")} CASCADE`);
  console.log("All data deleted. The database, its tables and the list of companies remain.");
}

run()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
