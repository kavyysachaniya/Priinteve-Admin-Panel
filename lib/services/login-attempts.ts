import { prisma } from "@/lib/prisma";
import { currentCompany } from "@/lib/company-context";

// Sign-in attempts per company and email, kept in the database so a lockout holds across server
// instances. An attempt is counted before the password is checked, so guesses made in parallel can't
// all get through before the first failure is recorded. A correct password clears the count.
// Only real accounts are counted (see auth.ts), so made-up emails can't fill the database.

const MAX_ATTEMPTS = 5;
const BLOCK_DURATION_MS = 5 * 60 * 1000;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

export async function isLoginBlocked(email: string, now = new Date()) {
  const attempt = await prisma.loginAttempt.findFirst({ where: { email }, select: { blockedUntil: true } });
  return Boolean(attempt?.blockedUntil && attempt.blockedUntil > now);
}

/** Counts an attempt. False means this one must be refused without checking the password. */
export async function reserveLoginAttempt(email: string, now = new Date()): Promise<boolean> {
  const { id: companyId } = await currentCompany();
  const existing = await prisma.loginAttempt.findFirst({ where: { email } });
  if (existing?.blockedUntil && existing.blockedUntil > now) return false;

  // A finished lockout or an old count starts again.
  if (existing && (existing.blockedUntil || now.getTime() - existing.lastAttempt.getTime() > ATTEMPT_WINDOW_MS)) {
    await prisma.loginAttempt.deleteMany({ where: { email, lastAttempt: existing.lastAttempt } });
  }

  const where = { companyId_email: { companyId, email } };
  const upsert = () =>
    prisma.loginAttempt.upsert({
      where,
      create: { email, count: 1, lastAttempt: now },
      update: { count: { increment: 1 }, lastAttempt: now },
    });
  // Two first attempts at once can collide on creating the row; the retry then increments it.
  const attempt = await upsert().catch(upsert);

  if (attempt.count >= MAX_ATTEMPTS) {
    await prisma.loginAttempt.update({ where, data: { blockedUntil: new Date(now.getTime() + BLOCK_DURATION_MS) } });
  }
  return attempt.count <= MAX_ATTEMPTS;
}

export async function clearFailedLogin(email: string) {
  await prisma.loginAttempt.deleteMany({ where: { email } });
}
