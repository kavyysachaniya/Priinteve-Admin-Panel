// Account links, sessions and request routing that matter once outsiders use the app. Needs a running
// server on the same database, with APP_ROOT_DOMAIN=localhost. Set ALLOW_TEST_WRITES=yes and
// CLI_COMPANY_SLUG=<slug>. EMAIL_OUTBOX_FILE stops any real email.
import assert from "node:assert";
import { prisma } from "../lib/prisma";
import { currentCompany } from "../lib/company-context";
import { companyUrl } from "../lib/company-host";
import { passwordChangedSince } from "../lib/auth/client-access";
import { isAccountTokenUsable, sendInviteEmail, setPasswordWithToken } from "../lib/services/account-tokens";
import { companyAppUrl } from "../lib/services/companion/settings";
import { activateUser, deactivateUser, updateUser } from "../lib/services/users";
import { rateLimit } from "../lib/rate-limit";
import { existsSync, readFileSync, rmSync } from "node:fs";

const OUTBOX = process.env.EMAIL_OUTBOX_FILE;
if (process.env.ALLOW_TEST_WRITES !== "yes" || !OUTBOX) {
  console.error("Refusing to run: set ALLOW_TEST_WRITES=yes and EMAIL_OUTBOX_FILE.");
  process.exit(1);
}

const BASE = process.env.TEST_BASE_URL ?? "http://localhost:3000";
const ts = Date.now();
const lastToken = () => {
  const lines = existsSync(OUTBOX) ? readFileSync(OUTBOX, "utf8").trim().split("\n") : [];
  return /\/invite\/([A-Za-z0-9_-]{20,})/.exec(JSON.parse(lines.at(-1) as string).text)?.[1] as string;
};

async function run() {
  rmSync(OUTBOX as string, { force: true });
  const user = await prisma.user.create({ data: { name: "Hardening", email: `hardening-${ts}@example.com`, role: "EMPLOYEE", status: "ACTIVE" } });
  const invite = async () => {
    await sendInviteEmail(user);
    return lastToken();
  };
  try {
    // --- Paths that look like images still go through the proxy ---
    for (const path of ["/tasks/x.png", "/api/projects/x.png", "/invoices/a/b.jpg"]) {
      const res = await fetch(`${BASE}${path}`, { redirect: "manual" });
      assert(res.status >= 300 && res.status < 400 && (res.headers.get("location") ?? "").includes("/login"), `${path} requires sign-in, got ${res.status}`);
    }

    // --- A password in the address is removed straight away ---
    const leaked = await fetch(`${BASE}/login?email=a%40b.com&password=Secret123&callbackUrl=%2Ftasks`, { redirect: "manual" });
    assert(leaked.status >= 300 && leaked.status < 400, `a password in the address is redirected, got ${leaked.status}`);
    const cleaned = leaked.headers.get("location") ?? "";
    assert(!/password|Secret123|a%40b/.test(cleaned), "the redirect drops the password and email");
    assert(cleaned.includes("callbackUrl"), "and keeps the rest");
    const loginPage = await (await fetch(`${BASE}/login`)).text();
    assert(/<form[^>]*method="post"/i.test(loginPage), "the form can never put the password in the address");

    // --- Links die when the account changes ---
    let token = await invite();
    assert(await isAccountTokenUsable(token), "a new link works");
    await updateUser(user.id, { email: `hardening-changed-${ts}@example.com` });
    assert.strictEqual(await setPasswordWithToken(token, "Password-after-email-1"), false, "changing the email kills the link");

    token = await invite();
    await updateUser(user.id, { password: "Admin-set-password-1" });
    assert.strictEqual(await setPasswordWithToken(token, "Password-after-admin-1"), false, "an admin setting the password kills the link");

    token = await invite();
    await deactivateUser(user.id);
    await activateUser(user.id);
    assert.strictEqual(await setPasswordWithToken(token, "Password-after-off-1"), false, "deactivating kills the link, even after reactivating");

    token = await invite();
    await prisma.user.update({ where: { id: user.id }, data: { status: "INACTIVE" } });
    assert.strictEqual(await isAccountTokenUsable(token), false, "inactive accounts' links are refused");
    assert.strictEqual(await setPasswordWithToken(token, "Password-while-off-1"), false, "and can't set a password");
    await prisma.user.update({ where: { id: user.id }, data: { status: "ACTIVE" } });

    // --- Changing a password ends other sessions ---
    const before = (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).passwordChangedAt;
    assert(before, "setting a password records when");
    token = await invite();
    await new Promise((r) => setTimeout(r, 5));
    assert.strictEqual(await setPasswordWithToken(token, "Password-from-link-1"), true);
    const after = (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).passwordChangedAt;
    assert(after && after.getTime() > before.getTime(), "using a link records it too");
    assert.strictEqual(passwordChangedSince(before.getTime(), after), true, "an older session is ended");
    assert.strictEqual(passwordChangedSince(after.getTime(), after), false, "the current session stays");
    assert.strictEqual(passwordChangedSince(null, null), false, "accounts that never changed stay signed in");

    // --- Anonymous sign-in attempts can't fill the database ---
    const unknown = `nobody-${ts}@example.com`;
    const failSignIn = async (email: string) => {
      const csrf = await fetch(`${BASE}/api/auth/csrf`);
      const cookie = csrf.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
      const { csrfToken } = (await csrf.json()) as { csrfToken: string };
      await fetch(`${BASE}/api/auth/callback/credentials`, {
        method: "POST",
        redirect: "manual",
        headers: { "content-type": "application/x-www-form-urlencoded", cookie },
        body: new URLSearchParams({ csrfToken, email, password: "Definitely-wrong-1", json: "true" }),
      });
    };
    await failSignIn(unknown);
    assert.strictEqual(await prisma.loginAttempt.count({ where: { email: unknown } }), 0, "unknown emails leave no row");
    const realEmail = `hardening-changed-${ts}@example.com`; // Changed earlier in this test.
    await failSignIn(realEmail);
    assert.strictEqual(await prisma.loginAttempt.count({ where: { email: realEmail } }), 1, "real accounts are counted");

    // --- Rate limit ---
    const key = `test-${ts}`;
    for (let i = 0; i < 3; i++) assert.strictEqual(rateLimit(key, 3, 60_000), true);
    assert.strictEqual(rateLimit(key, 3, 60_000), false, "the limit applies");

    // --- The desktop app points at the company's own address ---
    assert.strictEqual(await companyAppUrl(), companyUrl((await currentCompany()).slug));

    console.log("PASS: test-company-hardening");
  } finally {
    await prisma.loginAttempt.deleteMany({ where: { email: `hardening-changed-${ts}@example.com` } });
    await prisma.user.delete({ where: { id: user.id } });
    rmSync(OUTBOX as string, { force: true });
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error("FAIL:", err.message);
  process.exit(1);
});
