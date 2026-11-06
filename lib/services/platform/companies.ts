import { clearCompanyCache, runWithCompany } from "@/lib/company-context";
import { isValidCompanySlug } from "@/lib/company-host";
import { prisma, TX_OPTIONS } from "@/lib/prisma";
import { unscopedPrisma } from "@/lib/prisma-unscoped";
import { sendInviteEmail } from "@/lib/services/account-tokens";
import type { CompanyStatus } from "@prisma/client";

// Managing companies, for the platform owner. This is the one service that works across companies.
// It reads only a company's name, address, status and first admin, never its business data.
// Callers must check requirePlatformOwner().

const STARTER_EXPENSE_CATEGORIES = ["Rent", "Salaries", "Utilities", "Software", "Travel", "Marketing", "Office Supplies", "Other"];

export interface NewCompany {
  name: string;
  slug: string;
  adminName: string;
  adminEmail: string;
}

/** Creates the company with no demo data, then invites its first admin. */
export async function createCompany(input: NewCompany) {
  const slug = input.slug.trim().toLowerCase();
  if (!isValidCompanySlug(slug)) throw new Error("That web address isn't allowed. Use lowercase letters, numbers and hyphens.");
  if (await unscopedPrisma.company.findUnique({ where: { slug }, select: { id: true } })) {
    throw new Error("That web address is already taken.");
  }

  const company = await unscopedPrisma.company.create({ data: { slug, name: input.name.trim() } });
  clearCompanyCache();

  try {
    const admin = await runWithCompany(slug, () =>
      prisma.$transaction(async (tx) => {
        await tx.companySettings.create({ data: { name: company.name } });
        await tx.expenseCategory.createMany({ data: STARTER_EXPENSE_CATEGORIES.map((name) => ({ name, isSystem: true })) });
        return tx.user.create({
          data: { name: input.adminName.trim(), email: input.adminEmail.toLowerCase().trim(), role: "ADMIN", status: "ACTIVE" },
          select: { id: true, name: true, email: true },
        });
      }, TX_OPTIONS),
    );

    // The company exists even if email fails; the invite can be sent again from the Companies screen.
    let inviteSent = true;
    try {
      await runWithCompany(slug, () => sendInviteEmail(admin));
    } catch (err) {
      console.error("Error sending company invite:", err);
      inviteSent = false;
    }
    return { ...company, inviteSent };
  } catch (err) {
    await unscopedPrisma.company.delete({ where: { id: company.id } });
    clearCompanyCache();
    throw err;
  }
}

export async function listCompanies() {
  const [companies, admins] = await Promise.all([
    unscopedPrisma.company.findMany({ orderBy: { createdAt: "desc" } }),
    unscopedPrisma.user.findMany({
      where: { role: "ADMIN" },
      orderBy: { createdAt: "asc" },
      select: { companyId: true, name: true, email: true, passwordHash: true },
    }),
  ]);
  return companies.map((company) => {
    const first = admins.find((a) => a.companyId === company.id);
    return {
      ...company,
      firstAdmin: first ? { name: first.name, email: first.email, accepted: Boolean(first.passwordHash) } : null,
    };
  });
}

export type CompanyRow = Awaited<ReturnType<typeof listCompanies>>[number];

export async function setCompanyStatus(companyId: string, status: CompanyStatus) {
  const company = await unscopedPrisma.company.findUnique({ where: { id: companyId } });
  if (!company) throw new Error("That company could not be found.");
  if (company.isPlatformOwner && status !== "ACTIVE") throw new Error("You can't suspend your own company.");
  const updated = await unscopedPrisma.company.update({ where: { id: companyId }, data: { status } });
  clearCompanyCache();
  return updated;
}

export async function resendCompanyInvite(companyId: string) {
  const company = await unscopedPrisma.company.findUnique({ where: { id: companyId } });
  if (!company) throw new Error("That company could not be found.");
  if (company.status !== "ACTIVE") throw new Error("Reactivate this company before sending an invite.");
  const admin = await unscopedPrisma.user.findFirst({
    where: { companyId, role: "ADMIN", passwordHash: null },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, email: true },
  });
  if (!admin) throw new Error("This company's first admin has already accepted their invite.");
  await runWithCompany(company.slug, () => sendInviteEmail(admin));
  return { company, admin };
}
