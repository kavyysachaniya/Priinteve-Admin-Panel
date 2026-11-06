// Sessions, passwords, sign-in limits, desktop tokens and stored secrets. Writes to the database in
// .env and removes its data afterwards. Set ALLOW_TEST_WRITES=yes and CLI_COMPANY_SLUG=<slug>.
import assert from "node:assert";
import { prisma } from "../lib/prisma";
import { hashPassword } from "../lib/auth/password";
import { lastKnownAccessExpired, sessionExpired } from "../lib/auth/client-access";
import { decryptSecret, encryptSecret } from "../lib/crypto";
import { changeOwnPassword } from "../lib/services/account";
import { sendInviteEmail, setPasswordWithToken } from "../lib/services/account-tokens";
import { authenticateDevice, createDevice } from "../lib/services/companion/devices";
import { clearFailedLogin, isLoginBlocked, reserveLoginAttempt } from "../lib/services/login-attempts";
import { activateUser, deactivateUser, updateUser } from "../lib/services/users";
import { passwordSchema } from "../lib/validations/password";
import { existsSync, readFileSync, rmSync } from "node:fs";

if (process.env.ALLOW_TEST_WRITES !== "yes" || !process.env.EMAIL_OUTBOX_FILE) {
  console.error("Refusing to run: set ALLOW_TEST_WRITES=yes and EMAIL_OUTBOX_FILE.");
  process.exit(1);
}
const OUTBOX = process.env.EMAIL_OUTBOX_FILE;

const ts = Date.now();
const HOUR = 3_600_000;
const STARTING_PASSWORD = "Starting-password-1";

async function run() {
  // --- Password rules ---
  const ok = (p: string) => passwordSchema.safeParse(p).success;
  assert(!ok("Short-pass1"), "11 characters are refused");
  assert(ok("Long-enough-1"), "12 or more are accepted");
  assert(ok("a".repeat(72)), "72 bytes are accepted");
  assert(!ok("a".repeat(73)), "bcrypt ignores anything past 72 bytes, so longer is refused");
  assert(!ok("é".repeat(37)), "the limit is bytes, not characters");

  // --- Session limits ---
  const now = Date.now();
  assert.strictEqual(sessionExpired(now - 11 * HOUR, now), false);
  assert.strictEqual(sessionExpired(now - 13 * HOUR, now), true, "sessions end after 12 hours, even in use");
  assert.strictEqual(sessionExpired(undefined, now), true, "sessions from before this rule end");
  assert.strictEqual(lastKnownAccessExpired(now - 14 * 60_000, now), false);
  assert.strictEqual(lastKnownAccessExpired(now - 16 * 60_000, now), true, "a database outage can't extend access past 15 minutes");

  // --- Stored secrets are tied to their owner, and keys can be rotated ---
  const enc = encryptSecret("refresh-token", "gmail:a");
  assert.strictEqual(decryptSecret(enc, "gmail:a"), "refresh-token");
  assert.throws(() => decryptSecret(enc, "gmail:b"), "a secret copied to another row can't be read");
  const realKey = process.env.COMPANION_ENCRYPTION_KEY;
  process.env.COMPANION_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString("base64");
  const oldEnc = encryptSecret("rotated", "ctx");
  process.env.COMPANION_ENCRYPTION_KEY_PREVIOUS = process.env.COMPANION_ENCRYPTION_KEY;
  process.env.COMPANION_ENCRYPTION_KEY = Buffer.alloc(32, 2).toString("base64");
  assert.strictEqual(decryptSecret(oldEnc, "ctx"), "rotated", "the previous key still reads old secrets during rotation");
  delete process.env.COMPANION_ENCRYPTION_KEY_PREVIOUS;
  if (realKey) process.env.COMPANION_ENCRYPTION_KEY = realKey;
  else delete process.env.COMPANION_ENCRYPTION_KEY;

  const user = await prisma.user.create({
    data: { name: `Security ${ts}`, email: `security-${ts}@example.com`, role: "EMPLOYEE", status: "ACTIVE", passwordHash: await hashPassword(STARTING_PASSWORD) },
  });
  const bearer = (token: string) => `Bearer ${token}`;
  const pair = async () => (await createDevice(user.id, `Device ${Math.random()}`)).token;
  rmSync(OUTBOX, { force: true });
  try {
    // --- Parallel guesses can't get past the limit ---
    const results = await Promise.all(Array.from({ length: 12 }, () => reserveLoginAttempt(user.email)));
    assert(results.filter(Boolean).length <= 5, `at most 5 guesses get through at once, got ${results.filter(Boolean).length}`);
    assert.strictEqual(await isLoginBlocked(user.email), true, "the account is then locked");
    assert.strictEqual(await reserveLoginAttempt(user.email), false);
    await clearFailedLogin(user.email);
    assert.strictEqual(await reserveLoginAttempt(user.email), true, "a correct password clears it");
    await clearFailedLogin(user.email);

    // --- Desktop tokens end when the account changes ---
    let token = await pair();
    assert(await authenticateDevice(bearer(token)), "a new token works");
    await changeOwnPassword(user.id, STARTING_PASSWORD, "Changed-password-1");
    assert.strictEqual(await authenticateDevice(bearer(token)), null, "changing a password ends tokens");

    token = await pair();
    await updateUser(user.id, { password: "Admin-set-password-1" });
    assert.strictEqual(await authenticateDevice(bearer(token)), null, "an admin setting a password ends them");

    token = await pair();
    await sendInviteEmail(user);
    const link = readFileSync(OUTBOX, "utf8").trim().split("\n").at(-1) as string;
    const inviteToken = /\/invite\/([A-Za-z0-9_-]{20,})/.exec(JSON.parse(link).text)?.[1] as string;
    assert(existsSync(OUTBOX) && (await setPasswordWithToken(inviteToken, "From-a-link-password-1")));
    assert.strictEqual(await authenticateDevice(bearer(token)), null, "using a reset link ends them");

    token = await pair();
    await prisma.companionGmailAccount.create({ data: { userId: user.id, email: `gmail-${ts}@example.com`, label: "Work", encRefreshToken: "x" } });
    await deactivateUser(user.id);
    await activateUser(user.id);
    assert.strictEqual(await authenticateDevice(bearer(token)), null, "deactivating ends them, even after reactivating");
    assert.strictEqual(await prisma.companionGmailAccount.count({ where: { userId: user.id } }), 0, "and removes stored Gmail access");

    // --- Unused tokens expire ---
    token = await pair();
    const device = token.split("_")[1];
    await prisma.companionDevice.update({ where: { id: device }, data: { createdAt: new Date(now - 91 * 24 * HOUR) } });
    assert.strictEqual(await authenticateDevice(bearer(token)), null, "a token never used in 90 days expires");

    token = await pair();
    const seen = token.split("_")[1];
    await prisma.companionDevice.update({ where: { id: seen }, data: { createdAt: new Date(now - 200 * 24 * HOUR), lastSeenAt: new Date(now - 10 * 24 * HOUR) } });
    assert(await authenticateDevice(bearer(token)), "one in regular use keeps working");
    await prisma.companionDevice.update({ where: { id: seen }, data: { lastSeenAt: new Date(now - 91 * 24 * HOUR) } });
    assert.strictEqual(await authenticateDevice(bearer(token)), null, "until it goes unused for 90 days");

    console.log("PASS: test-account-security");
  } finally {
    await prisma.companionDevice.deleteMany({ where: { userId: user.id } });
    await prisma.loginAttempt.deleteMany({ where: { email: user.email } });
    await prisma.activityLog.deleteMany({ where: { userId: user.id } });
    await prisma.user.delete({ where: { id: user.id } });
    rmSync(OUTBOX, { force: true });
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error("FAIL:", err.message);
  process.exit(1);
});
