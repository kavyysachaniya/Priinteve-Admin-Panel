// Run ONCE on a database from before companies existed, BEFORE `npm run db:push`:
//   npx prisma generate && npx tsx scripts/migrate-to-companies.ts <slug> "<Company name>"
// Makes all existing data the first company, which owns the platform. Safe to re-run if it stops
// part-way: every step checks whether it's already done, and existing rows are only filled if empty.
import { Prisma } from "@prisma/client";
import { isValidCompanySlug } from "../lib/company-host";
import { unscopedPrisma as db } from "../lib/prisma-unscoped";

const COMPANY = `current_setting('app.company_id'::text, true)`;

async function run() {
  const [slug, name] = process.argv.slice(2);
  if (!slug || !name) throw new Error('Usage: migrate-to-companies.ts <slug> "<Company name>"');
  if (!isValidCompanySlug(slug)) throw new Error("The slug must use lowercase letters, numbers and hyphens.");
  const owner = await db.$queryRawUnsafe<Array<{ slug: string }>>(`SELECT "slug" FROM "Company" WHERE "isPlatformOwner" = true`).catch(() => []);
  if (owner.length > 0 && owner[0].slug !== slug) throw new Error(`The platform owner is already "${owner[0].slug}".`);

  await db.$executeRawUnsafe(`DO $$ BEGIN CREATE TYPE "CompanyStatus" AS ENUM ('ACTIVE', 'SUSPENDED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$`);
  await db.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "Company" (
    "id" TEXT PRIMARY KEY,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" "CompanyStatus" NOT NULL DEFAULT 'ACTIVE',
    "isPlatformOwner" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  await db.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "Company_slug_key" ON "Company"("slug")`);
  const id = `co_${slug}`;
  await db.$executeRaw`INSERT INTO "Company" ("id", "slug", "name", "isPlatformOwner") VALUES (${id}, ${slug}, ${name}, true) ON CONFLICT ("slug") DO NOTHING`;
  const [company] = await db.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "Company" WHERE "slug" = ${slug}`;

  for (const model of Prisma.dmmf.datamodel.models) {
    const table = model.dbName ?? model.name;
    if (table === "Company") continue;
    const exists = await db.$queryRaw<unknown[]>`SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = ${table}`;
    if (exists.length === 0) continue; // A new table: db push creates it.
    const t = `"${table}"`;
    await db.$executeRawUnsafe(`ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS "companyId" TEXT`);
    await db.$executeRawUnsafe(`UPDATE ${t} SET "companyId" = '${company.id}' WHERE "companyId" IS NULL`);
    await db.$executeRawUnsafe(`ALTER TABLE ${t} ALTER COLUMN "companyId" SET NOT NULL`);
    await db.$executeRawUnsafe(`ALTER TABLE ${t} ALTER COLUMN "companyId" SET DEFAULT ${COMPANY}`);
    await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "${table}_companyId_idx" ON ${t}("companyId")`);

    // Unique within a company rather than across all of them.
    for (const fields of model.uniqueFields) {
      if (fields[0] !== "companyId") continue;
      const columns = fields.slice(1);
      await db.$executeRawUnsafe(`DROP INDEX IF EXISTS "${table}_${columns.join("_")}_key"`);
      await db.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "${table}_${fields.join("_")}_key" ON ${t}(${fields.map((f) => `"${f}"`).join(", ")})`);
    }
  }

  // The team policy's single row is now named after its company.
  await db.$executeRaw`UPDATE "CompanionTeamPolicy" SET "id" = ${company.id} WHERE "id" = 'default'`;

  const rows = await db.$queryRawUnsafe<Array<{ c: bigint }>>(`SELECT count(*) c FROM "User" WHERE "companyId" = '${company.id}'`);
  console.log(`Company "${name}" (${slug}) now owns the existing data, including ${Number(rows[0].c)} users.`);
}

run()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
