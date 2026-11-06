// Creates the first admin of the platform-owner company, who is the superadmin. Safe to re-run: it
// does nothing if that email already exists. Creates the platform-owner company if there isn't one.
//
//   npx tsx scripts/seed-superadmin.ts [email] [name]
//
// The password is generated and written to .superadmin-password (not tracked by git). Sign in, change
// it under My account, then delete that file.
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { hashPassword } from "../lib/auth/password";
import { unscopedPrisma as db } from "../lib/prisma-unscoped";

const PASSWORD_FILE = ".superadmin-password";

async function run() {
  const email = (process.argv[2] ?? "superadmin@priinteve.com").toLowerCase().trim();
  const name = process.argv[3] ?? "Super Admin";
  const slug = process.env.DEFAULT_COMPANY_SLUG || "priinteve";

  const company =
    (await db.company.findFirst({ where: { isPlatformOwner: true } })) ??
    (await db.company.create({ data: { id: `co_${slug}`, slug, name: "My Company", isPlatformOwner: true } }));

  if (await db.user.findFirst({ where: { companyId: company.id, email }, select: { id: true } })) {
    console.log(`${email} already exists in "${company.slug}". Nothing changed.`);
    return;
  }

  const password = randomBytes(12).toString("base64url");
  await db.user.create({
    data: {
      companyId: company.id,
      name,
      email,
      role: "ADMIN",
      status: "ACTIVE",
      passwordHash: await hashPassword(password),
      passwordChangedAt: new Date(),
    },
  });
  writeFileSync(PASSWORD_FILE, `${email}\n${password}\n`);
  console.log(`Created ${name} <${email}> in "${company.slug}". The password is in ${PASSWORD_FILE}.`);
}

run()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
