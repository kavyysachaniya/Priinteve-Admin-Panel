import { prisma } from "@/lib/prisma";
import { currentCompany } from "@/lib/company-context";

// Failed sign-ins per company and email, kept in the database so a lockout holds across server
// instances. Only a correct password clears it.

const MAX_FAILED_ATTEMPTS = 5;
const BLOCK_DURATION_MS = 5 * 60 * 1000;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

export async function isLoginBlocked(email: string, now = new Date()) {
  const attempt = await prisma.loginAttempt.findFirst({ where: { email }, select: { blockedUntil: true } });
  return Boolean(attempt?.blockedUntil && attempt.blockedUntil > now);
}

export async function recordFailedLogin(email: string, now = new Date()) {
  // Only real accounts are counted, so made-up emails can't fill the database.
  if (!(await prisma.user.findFirst({ where: { email }, select: { id: true } }))) return;
  const { id: companyId } = await currentCompany();
  const existing = await prisma.loginAttempt.findFirst({ where: { email } });
  const inWindow = existing && now.getTime() - existing.lastAttempt.getTime() <= ATTEMPT_WINDOW_MS;
  const count = inWindow ? existing.count + 1 : 1;
  const data = {
    count,
    lastAttempt: now,
    blockedUntil: count >= MAX_FAILED_ATTEMPTS ? new Date(now.getTime() + BLOCK_DURATION_MS) : null,
  };
  await prisma.loginAttempt.upsert({
    where: { companyId_email: { companyId, email } },
    create: { email, ...data },
    update: data,
  });
}

export async function clearFailedLogin(email: string) {
  await prisma.loginAttempt.deleteMany({ where: { email } });
}
