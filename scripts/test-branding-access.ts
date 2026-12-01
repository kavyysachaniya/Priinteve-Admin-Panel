// Who can fetch which branding image, and that branding reaches signed-out pages.
// Needs a running server on the same database; set ALLOW_TEST_WRITES=yes on a Neon branch.
import assert from "node:assert";
import { prisma } from "../lib/prisma";
import { hashPassword } from "../lib/auth/password";
import { removeBrandAsset, saveBrandAsset, setBrandColor } from "../lib/services/branding";
import { getCompanySettings, updateCompanySettings } from "../lib/services/settings";

const BASE = process.env.TEST_BASE_URL ?? "http://localhost:3000";
if (process.env.ALLOW_TEST_WRITES !== "yes") {
  console.error("Refusing to run: this writes to the database in .env. Use a Neon branch, then set ALLOW_TEST_WRITES=yes.");
  process.exit(1);
}

const ts = Date.now();
const PASSWORD = `Test-${ts}-password`;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

async function login(email: string) {
  const cookies = new Map<string, string>();
  const store = (res: Response) => {
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const i = pair.indexOf("=");
      cookies.set(pair.slice(0, i), pair.slice(i + 1));
    }
  };
  const header = () => [...cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  const csrfRes = await fetch(`${BASE}/api/auth/csrf`);
  store(csrfRes);
  const { csrfToken } = (await csrfRes.json()) as { csrfToken: string };
  store(
    await fetch(`${BASE}/api/auth/callback/credentials`, {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/x-www-form-urlencoded", cookie: header() },
      body: new URLSearchParams({ csrfToken, email, password: PASSWORD, json: "true" }),
    }),
  );
  return (path: string) => fetch(`${BASE}${path}`, { redirect: "manual", headers: { cookie: header() } });
}

async function run() {
  const original = await getCompanySettings();
  const hash = await hashPassword(PASSWORD);
  const userIds: string[] = [];
  const hadSignature = await prisma.companyAsset.findFirst({ where: { kind: "signature" } });
  const hadLogo = await prisma.companyAsset.findFirst({ where: { kind: "logo" } });
  const companyName = `Brand Test ${ts}`;
  try {
    const customer = await prisma.customer.create({ data: { type: "BUSINESS", name: `Brand ${ts}`, phone: `5${String(ts).slice(-9)}`, status: "ACTIVE" } });
    const mk = async (name: string, role: "EMPLOYEE" | "CLIENT", customerId?: string) => {
      const u = await prisma.user.create({ data: { name, email: `${name}-${ts}@example.com`, role, status: "ACTIVE", passwordHash: hash, customerId } });
      userIds.push(u.id);
      return u;
    };
    const staff = await mk("staff", "EMPLOYEE");
    const client = await mk("client", "CLIENT", customer.id);

    await saveBrandAsset("signature", PNG);
    if (!hadLogo) await saveBrandAsset("logo", PNG);
    await assert.rejects(saveBrandAsset("logo", Buffer.from("<svg onload=alert(1)>")), "SVG is refused");
    await assert.rejects(saveBrandAsset("logo", Buffer.concat([PNG, Buffer.alloc(3 * 1024 * 1024)])), "oversized files are refused");

    const signedOut = (path: string) => fetch(`${BASE}${path}`, { redirect: "manual" });
    const logo = await signedOut("/api/branding/logo");
    assert.strictEqual(logo.status, 200, "the logo is public, for the login page");
    assert.match(logo.headers.get("content-type") ?? "", /^image\//);
    assert.strictEqual(logo.headers.get("x-content-type-options"), "nosniff");
    assert.strictEqual((await signedOut("/api/branding/signature")).status, 401, "signature needs a session");
    assert.strictEqual((await signedOut("/api/branding/stamp")).status, 401, "stamp needs a session");
    assert.strictEqual((await signedOut("/api/branding/letterhead")).status, 401, "letterhead needs a session");
    assert.strictEqual((await signedOut("/api/branding/invoiceLetterhead")).status, 401, "invoice letterhead needs a session");
    assert.strictEqual((await signedOut("/api/branding/nonsense")).status, 404);

    const asClient = await login(client.email);
    assert.strictEqual((await asClient("/api/branding/signature")).status, 403, "clients can't fetch the signature");
    assert.strictEqual((await asClient("/api/branding/letterhead")).status, 403, "clients can't fetch the letterhead");
    assert.strictEqual((await asClient("/api/branding/invoiceLetterhead")).status, 403, "clients can't fetch the invoice letterhead");
    assert.strictEqual((await asClient("/api/branding/logo")).status, 200, "clients see the logo");
    const asStaff = await login(staff.email);
    assert.strictEqual((await asStaff("/api/branding/signature")).status, 200, "staff can fetch the signature");

    await updateCompanySettings({ name: companyName });
    await setBrandColor("#2563eb");
    const loginHtml = await (await signedOut("/login")).text();
    assert(loginHtml.includes(companyName), "the login page shows the company's name");
    assert(loginHtml.includes("html:root{--primary:"), "the login page uses the company's colour");
    assert(!loginHtml.includes("Priinteve"), "no other company's name on the login page");
    const appHtml = await (await asStaff("/tasks")).text();
    assert(appHtml.includes(companyName), "the app shows the company's name");
    assert(!appHtml.includes("Priinteve"), "no other company's name in the app");

    console.log("PASS: test-branding-access");
  } finally {
    await updateCompanySettings({ name: original.name, brandColor: original.brandColor });
    if (!hadSignature) await removeBrandAsset("signature");
    if (!hadLogo) await removeBrandAsset("logo");
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.customer.deleteMany({ where: { name: `Brand ${ts}` } });
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error("FAIL:", err.message);
  process.exit(1);
});
