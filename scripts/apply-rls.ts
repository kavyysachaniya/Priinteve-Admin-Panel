// Applies company separation in the database: run after every `prisma db push` (npm run db:push
// does). Reads the model list from the schema, so a new model is protected automatically, and it's
// safe to re-run. `db push` doesn't manage these policies, which is why they're applied here.
// `--check` changes nothing and fails if any table is unprotected.
import { Prisma } from "@prisma/client";
import { unscopedPrisma as db } from "../lib/prisma-unscoped";

/** Tables shared by all companies. Everything else must have a companyId and a policy. */
export const SHARED_MODELS = new Set(["Company"]);
const ROLE = "company_tenant";
const COMPANY = `current_setting('app.company_id', true)`;

async function check(models: string[]) {
  const problems: string[] = [];
  for (const model of models) {
    const [row] = await db.$queryRaw<Array<{ rls: boolean; col: bigint; pol: bigint }>>`
      SELECT c.relrowsecurity AS rls,
             (SELECT count(*) FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'companyId' AND a.attnotnull) AS col,
             (SELECT count(*) FROM pg_policy p WHERE p.polrelid = c.oid AND p.polname = 'company_isolation') AS pol
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = ${model}`;
    if (!row) problems.push(`${model}: no table`);
    else if (!row.rls || Number(row.col) !== 1 || Number(row.pol) !== 1) problems.push(`${model}: unprotected`);
  }
  return problems;
}

async function run() {
  const models = Prisma.dmmf.datamodel.models.map((m) => m.dbName ?? m.name).filter((m) => !SHARED_MODELS.has(m));

  if (!process.argv.includes("--check")) {
    await db.$executeRawUnsafe(`DO $$ BEGIN CREATE ROLE ${ROLE} NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$`);
    await db.$executeRawUnsafe(`GRANT ${ROLE} TO CURRENT_USER`);
    await db.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO ${ROLE}`);
    for (const model of models) {
      const t = `"${model}"`;
      await db.$executeRawUnsafe(`GRANT SELECT, INSERT, UPDATE, DELETE ON ${t} TO ${ROLE}`);
      await db.$executeRawUnsafe(`ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY`);
      // Only ever added, never replaced: a table with RLS on and no policy briefly denies everything.
      const [{ count }] = await db.$queryRaw<Array<{ count: bigint }>>`
        SELECT count(*) AS count FROM pg_policies WHERE schemaname = 'public' AND tablename = ${model} AND policyname = 'company_isolation'`;
      if (Number(count) === 0) {
        await db.$executeRawUnsafe(`CREATE POLICY company_isolation ON ${t} USING ("companyId" = ${COMPANY}) WITH CHECK ("companyId" = ${COMPANY})`);
      }
    }
    for (const shared of SHARED_MODELS) await db.$executeRawUnsafe(`REVOKE ALL ON "${shared}" FROM ${ROLE}`);
    console.log(`Company separation applied to ${models.length} tables.`);
  }

  const problems = await check(models);
  if (problems.length > 0) {
    console.error(`Tables without company separation:\n${problems.join("\n")}`);
    process.exit(1);
  }
  console.log(`Checked ${models.length} tables: all protected.`);
}

run()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
