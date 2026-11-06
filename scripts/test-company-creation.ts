// Creating a company, invites and password resets, end to end. Needs a running server with
// APP_ROOT_DOMAIN=localhost and DEFAULT_COMPANY_SLUG and CLI_COMPANY_SLUG set to the platform owner,
// and EMAIL_OUTBOX_FILE set in both the server and this script, so no real email is sent.
import assert from "node:assert";
import { existsSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { unscopedPrisma } from "../lib/prisma-unscoped";
import { clearCompanyCache, runWithCompany } from "../lib/company-context";
import { hashPassword } from "../lib/auth/password";
import { createCompany, setCompanyStatus } from "../lib/services/platform/companies";
import { requestPasswordReset, setPasswordWithToken } from "../lib/services/account-tokens";
import { companyUrl } from "../lib/company-host";

const OUTBOX = process.env.EMAIL_OUTBOX_FILE;
if (process.env.ALLOW_TEST_WRITES !== "yes" || !OUTBOX) {
  console.error("Refusing to run: set ALLOW_TEST_WRITES=yes and EMAIL_OUTBOX_FILE.");
  process.exit(1);
}

const ts = Date.now();
const PORT = Number(process.env.TEST_PORT ?? 3000);
const NEW_PASSWORD = `Chosen-${ts}-password`;

type Reply = { status: number; body: string; location: string | undefined; cookies: string[] };

function request(host: string, path: string, options: { method?: string; cookie?: string; headers?: Record<string, string>; body?: string } = {}): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port: PORT, path, method: options.method ?? "GET", headers: { Host: `${host}:${PORT}`, ...(options.cookie ? { cookie: options.cookie } : {}), ...options.headers } },
      (res) => {
        let body = "";
        res.on("data", (d) => (body += d));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body, location: res.headers.location, cookies: res.headers["set-cookie"] ?? [] }));
      },
    );
    req.on("error", reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

async function signIn(host: string, email: string, password: string) {
  const jar = new Map<string, string>();
  const store = (r: Reply) => r.cookies.forEach((c) => {
    const [pair] = c.split(";");
    const i = pair.indexOf("=");
    jar.set(pair.slice(0, i), pair.slice(i + 1));
  });
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
  const csrf = await request(host, "/api/auth/csrf");
  store(csrf);
  const { csrfToken } = JSON.parse(csrf.body) as { csrfToken: string };
  const body = new URLSearchParams({ csrfToken, email, password, json: "true" }).toString();
  store(await request(host, "/api/auth/callback/credentials", { method: "POST", cookie: cookie(), body, headers: { "content-type": "application/x-www-form-urlencoded", "content-length": String(Buffer.byteLength(body)) } }));
  const session = await request(host, "/api/auth/session", { cookie: cookie() });
  return { cookie: cookie(), signedIn: session.body.includes(email) };
}

const outbox = (): Array<{ to: string; subject: string; text: string; html: string; from: { name: string; address: string }; replyTo?: string }> =>
  existsSync(OUTBOX as string) ? readFileSync(OUTBOX as string, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
const tokenIn = (text: string) => /\/(?:invite|reset-password)\/([A-Za-z0-9_-]{20,})/.exec(text)?.[1] as string;

async function removeCompany(id: string) {
  const tables = Prisma.dmmf.datamodel.models.map((m) => m.dbName ?? m.name).filter((t) => t !== "Company");
  for (let pass = 0; pass < 8; pass++) {
    let failed = 0;
    for (const table of tables) {
      try {
        await unscopedPrisma.$executeRawUnsafe(`DELETE FROM "${table}" WHERE "companyId" = $1`, id);
      } catch {
        failed++;
      }
    }
    if (failed === 0) break;
  }
  await unscopedPrisma.company.deleteMany({ where: { id } });
}

async function run() {
  rmSync(OUTBOX as string, { force: true });
  const slug = `new-co-${ts}`;
  const host = `${slug}.localhost`;
  const adminEmail = `first-admin-${ts}@example.com`;
  const ownerEmail = `owner-admin-${ts}@example.com`;
  const staffEmail = `owner-staff-${ts}@example.com`;
  const ownerPassword = `Owner-${ts}-password`;
  const passwordHash = await hashPassword(ownerPassword);
  const owner = await prisma.user.create({ data: { name: "Owner Admin", email: ownerEmail, role: "ADMIN", status: "ACTIVE", passwordHash } });
  const staff = await prisma.user.create({ data: { name: "Owner Staff", email: staffEmail, role: "EMPLOYEE", status: "ACTIVE", passwordHash } });
  let companyId = "";
  try {
    // --- Web addresses are validated, and creating a company sets everything up ---
    await assert.rejects(createCompany({ name: "Bad", slug: "www", adminName: "A B", adminEmail }), /address/, "reserved addresses are refused");
    await assert.rejects(createCompany({ name: "Bad", slug: "Not Valid!", adminName: "A B", adminEmail }), /address/, "invalid addresses are refused");

    const company = await createCompany({ name: `New Co ${ts}`, slug, adminName: "First Admin", adminEmail });
    companyId = company.id;
    assert.strictEqual(company.isPlatformOwner, false, "new companies aren't the platform owner");
    await assert.rejects(createCompany({ name: "Again", slug, adminName: "A B", adminEmail }), /already/, "addresses are unique");

    const inCompany = await runWithCompany(slug, async () => ({
      settings: await prisma.companySettings.findFirstOrThrow(),
      admins: await prisma.user.findMany({ where: { role: "ADMIN" } }),
      categories: await prisma.expenseCategory.findMany(),
      customers: await prisma.customer.count(),
    }));
    assert.strictEqual(inCompany.settings.name, `New Co ${ts}`);
    assert.strictEqual(inCompany.settings.setupCompletedAt, null, "the new admin still has to do setup");
    assert.deepStrictEqual(inCompany.admins.map((a) => a.email), [adminEmail], "one first admin");
    assert.strictEqual(inCompany.admins[0].passwordHash, null, "no password until the invite is accepted");
    assert(inCompany.categories.length > 0, "starter categories");
    assert(!JSON.stringify(inCompany.categories).match(/print|paper|ink/i), "starter categories are neutral");
    assert.strictEqual(inCompany.customers, 0, "no demo data");

    // --- The invite email ---
    const invite = outbox().find((m) => m.to === adminEmail);
    assert(invite, "the first admin gets an invite");
    assert.strictEqual(invite.from.name, `New Co ${ts}`, "email carries the company's name");
    assert(invite.text.includes(companyUrl(slug) + "/invite/"), "the link goes to the company's own address");
    const inviteToken = tokenIn(invite.text);
    assert((await request(host, `/invite/${inviteToken}`)).body.includes("Set your password"), "the invite page opens signed out");

    // --- Tokens: right company, once only, stored hashed ---
    const stored = await runWithCompany(slug, () => prisma.accountToken.findFirstOrThrow());
    assert.notStrictEqual(stored.tokenHash, inviteToken, "tokens are stored hashed");
    assert.strictEqual(await setPasswordWithToken(inviteToken, NEW_PASSWORD), false, "a token doesn't work in another company");
    assert.strictEqual(await runWithCompany(slug, () => setPasswordWithToken("wrong-token-value-000000000", NEW_PASSWORD)), false, "wrong tokens fail");
    assert.strictEqual(await runWithCompany(slug, () => setPasswordWithToken(inviteToken, NEW_PASSWORD)), true, "the invite sets the password");
    assert.strictEqual(await runWithCompany(slug, () => setPasswordWithToken(inviteToken, "Another-password-1")), false, "a token works once");

    // --- The new admin signs in and goes to setup ---
    const newAdmin = await signIn(host, adminEmail, NEW_PASSWORD);
    assert(newAdmin.signedIn, "the new admin signs in on the company's address");
    const dash = await request(host, "/dashboard", { cookie: newAdmin.cookie });
    assert((dash.location ?? "").includes("/setup") || dash.body.includes("/setup"), "and is sent to setup");
    const refused = await request(host, "/companies", { cookie: newAdmin.cookie });
    assert(!refused.body.includes("Create a company"), "a customer company's admin can't open the Companies screen");

    // --- Only the platform owner's admins can open it ---
    const ownerSession = await signIn("localhost", ownerEmail, ownerPassword);
    assert(ownerSession.signedIn, "the platform owner's admin signs in");
    const page = await request("localhost", "/companies", { cookie: ownerSession.cookie });
    assert(page.body.includes("Create a company"), "they can open the Companies screen");
    assert(page.body.includes(`New Co ${ts}`), "and see the new company");
    assert(page.body.includes(adminEmail), "and its first admin");
    const staffSession = await signIn("localhost", staffEmail, ownerPassword);
    assert(!(await request("localhost", "/companies", { cookie: staffSession.cookie })).body.includes("Create a company"), "employees can't");

    // --- Password reset ---
    const before = outbox().length;
    await runWithCompany(slug, () => requestPasswordReset("nobody@example.com"));
    assert.strictEqual(outbox().length, before, "unknown emails get nothing, and no error reveals that");
    await runWithCompany(slug, () => requestPasswordReset(adminEmail));
    const reset = outbox().at(-1);
    assert.strictEqual(reset?.to, adminEmail, "the reset email is sent");
    await runWithCompany(slug, () => requestPasswordReset(adminEmail));
    assert.strictEqual(outbox().filter((m) => m.subject === reset?.subject && m.to === adminEmail).length, 1, "repeat requests are rate-limited");
    assert.strictEqual(await runWithCompany(slug, () => setPasswordWithToken(tokenIn(reset?.text as string), `${NEW_PASSWORD}-2`)), true);
    assert(!(await signIn(host, adminEmail, NEW_PASSWORD)).signedIn, "the old password stops working");
    assert((await signIn(host, adminEmail, `${NEW_PASSWORD}-2`)).signedIn, "the new one works");

    await runWithCompany(slug, () => prisma.accountToken.updateMany({ data: { usedAt: null, expiresAt: new Date(Date.now() - 1000) } }));
    assert.strictEqual(await runWithCompany(slug, () => setPasswordWithToken(tokenIn(reset?.text as string), "Too-late-password-1")), false, "expired tokens fail");

    // --- Suspending ---
    const ownerCompany = await unscopedPrisma.company.findFirstOrThrow({ where: { isPlatformOwner: true } });
    await assert.rejects(setCompanyStatus(ownerCompany.id, "SUSPENDED"), /own/, "the platform owner can't be suspended");
    await setCompanyStatus(company.id, "SUSPENDED");
    clearCompanyCache();
    await assert.rejects(runWithCompany(slug, () => prisma.user.count()), /isn't available/, "suspending stops access");

    console.log("PASS: test-company-creation");
  } finally {
    clearCompanyCache();
    if (companyId) await removeCompany(companyId);
    await prisma.activityLog.deleteMany({ where: { userId: { in: [owner.id, staff.id] } } }).catch(() => {});
    await prisma.notification.deleteMany({ where: { userId: { in: [owner.id, staff.id] } } }).catch(() => {});
    await prisma.user.deleteMany({ where: { id: { in: [owner.id, staff.id] } } });
    rmSync(OUTBOX as string, { force: true });
    await unscopedPrisma.$disconnect();
  }
}

run().catch((err) => {
  console.error("FAIL:", err.message);
  process.exit(1);
});
