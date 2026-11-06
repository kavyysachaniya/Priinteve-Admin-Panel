import { createHash, randomBytes } from "node:crypto";
import { hashPassword } from "@/lib/auth/password";
import { companyUrl } from "@/lib/company-host";
import { currentCompany } from "@/lib/company-context";
import { prisma, TX_OPTIONS } from "@/lib/prisma";
import { revokeAllDevices } from "@/lib/services/companion/devices";
import { sendEmail } from "@/lib/services/email";
import { getCompanySettings } from "@/lib/services/settings";
import type { AccountTokenPurpose } from "@prisma/client";

// Invite and password-reset links. Only a hash of each token is stored, so reading the database
// doesn't give anyone a working link. A token works once, only on its company's address.

const INVITE_MS = 7 * 24 * 60 * 60 * 1000;
const RESET_MS = 60 * 60 * 1000;
const RESET_REQUEST_GAP_MS = 2 * 60 * 1000;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

async function issueToken(userId: string, purpose: AccountTokenPurpose) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + (purpose === "INVITE" ? INVITE_MS : RESET_MS));
  // A new link replaces any earlier unused one.
  await prisma.accountToken.deleteMany({ where: { userId, purpose, usedAt: null } });
  await prisma.accountToken.create({ data: { userId, purpose, tokenHash: hashToken(token), expiresAt } });
  return token;
}

export async function sendInviteEmail(user: { id: string; name: string; email: string }) {
  const [token, company, settings] = await Promise.all([issueToken(user.id, "INVITE"), currentCompany(), getCompanySettings()]);
  await sendEmail({
    to: user.email,
    subject: `You're invited to ${settings.name}`,
    paragraphs: [
      `Hi ${user.name},`,
      `You've been invited to ${settings.name}. Set your password to get started:`,
      `${companyUrl(company.slug)}/invite/${token}`,
      "This link works once and expires in 7 days.",
    ],
  });
}

/** Does nothing for an unknown email or one just sent, and never says which, so emails can't be probed. */
export async function requestPasswordReset(email: string) {
  const user = await prisma.user.findFirst({
    where: { email: email.toLowerCase().trim(), status: "ACTIVE" },
    select: { id: true, name: true, email: true },
  });
  if (!user) return;
  const recent = await prisma.accountToken.findFirst({
    where: { userId: user.id, purpose: "PASSWORD_RESET", createdAt: { gt: new Date(Date.now() - RESET_REQUEST_GAP_MS) } },
    select: { id: true },
  });
  if (recent) return;

  const [token, company] = await Promise.all([issueToken(user.id, "PASSWORD_RESET"), currentCompany()]);
  await sendEmail({
    to: user.email,
    subject: "Reset your password",
    paragraphs: [
      `Hi ${user.name},`,
      "Use this link to choose a new password:",
      `${companyUrl(company.slug)}/reset-password/${token}`,
      "It works once and expires in 1 hour. If you didn't ask for this, you can ignore this email.",
    ],
  });
}

const usableTokenWhere = (token: string) => ({ tokenHash: hashToken(token), usedAt: null, expiresAt: { gt: new Date() } });

export async function isAccountTokenUsable(token: string) {
  return Boolean(await prisma.accountToken.findFirst({ where: { ...usableTokenWhere(token), user: { status: "ACTIVE" } }, select: { id: true } }));
}

/** False if the link is wrong, used or expired. */
export async function setPasswordWithToken(token: string, password: string): Promise<boolean> {
  const row = await prisma.accountToken.findFirst({
    where: { ...usableTokenWhere(token), user: { status: "ACTIVE" } },
    include: { user: { select: { email: true } } },
  });
  if (!row) return false;
  const passwordHash = await hashPassword(password);
  const claimed = await prisma.$transaction(async (tx) => {
    // Claiming the link first means two requests at once can't both use it.
    const claimed = await tx.accountToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
    if (claimed.count !== 1) return false;
    await tx.user.update({ where: { id: row.userId }, data: { passwordHash, passwordChangedAt: new Date() } });
    await tx.accountToken.deleteMany({ where: { userId: row.userId, usedAt: null } });
    await tx.loginAttempt.deleteMany({ where: { email: row.user.email } });
    return true;
  }, TX_OPTIONS);
  if (claimed) await revokeAllDevices(row.userId);
  return claimed;
}
