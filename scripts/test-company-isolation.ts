// Company separation, tested through the database and over HTTP. Needs a running server with
// APP_ROOT_DOMAIN=localhost, on the same database. Set ALLOW_TEST_WRITES=yes to run it; it removes
// its data afterwards.
import assert from "node:assert";
import http from "node:http";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { unscopedPrisma } from "../lib/prisma-unscoped";
import { clearCompanyCache, runWithCompany } from "../lib/company-context";
import { hashPassword } from "../lib/auth/password";
import { issueDocumentNumber } from "../lib/services/numbering";
import { isLoginBlocked, reserveLoginAttempt } from "../lib/services/login-attempts";
import { getCompanySettings } from "../lib/services/settings";

if (process.env.ALLOW_TEST_WRITES !== "yes") {
  console.error("Refusing to run: this writes to the database in .env. Set ALLOW_TEST_WRITES=yes.");
  process.exit(1);
}

const ts = Date.now();
const PORT = Number(process.env.TEST_PORT ?? 3000);
const PASSWORD = `Test-${ts}-password`;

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

async function signIn(host: string, email: string) {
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
  const body = new URLSearchParams({ csrfToken, email, password: PASSWORD, json: "true" }).toString();
  store(await request(host, "/api/auth/callback/credentials", { method: "POST", cookie: cookie(), body, headers: { "content-type": "application/x-www-form-urlencoded", "content-length": String(Buffer.byteLength(body)) } }));
  const session = await request(host, "/api/auth/session", { cookie: cookie() });
  return { cookie: cookie(), signedIn: session.body.includes(email) };
}

async function removeCompanies(ids: string[]) {
  const tables = Prisma.dmmf.datamodel.models.map((m) => m.dbName ?? m.name).filter((t) => t !== "Company");
  // Foreign keys decide the order, so repeat until everything's gone.
  for (let pass = 0; pass < 8; pass++) {
    let failed = 0;
    for (const table of tables) {
      try {
        await unscopedPrisma.$executeRawUnsafe(`DELETE FROM "${table}" WHERE "companyId" = ANY($1)`, ids);
      } catch {
        failed++;
      }
    }
    if (failed === 0) break;
  }
  await unscopedPrisma.company.deleteMany({ where: { id: { in: ids } } });
}

async function run() {
  const slugA = `iso-a-${ts}`;
  const slugB = `iso-b-${ts}`;
  const a = await unscopedPrisma.company.create({ data: { slug: slugA, name: `Alpha ${ts}` } });
  const b = await unscopedPrisma.company.create({ data: { slug: slugB, name: `Beta ${ts}` } });
  const hostA = `${slugA}.localhost`;
  const hostB = `${slugB}.localhost`;
  try {
    const passwordHash = await hashPassword(PASSWORD);
    const email = `same-${ts}@example.com`;
    const asA = <T>(fn: () => Promise<T>) => runWithCompany(slugA, fn);
    const asB = <T>(fn: () => Promise<T>) => runWithCompany(slugB, fn);

    // --- New rows get the current company, and each company sees only its own ---
    const adminA = await asA(() => prisma.user.create({ data: { name: "Alpha Admin", email, role: "ADMIN", status: "ACTIVE", passwordHash } }));
    const adminB = await asB(() => prisma.user.create({ data: { name: "Beta Admin", email, role: "ADMIN", status: "ACTIVE", passwordHash } }));
    assert.strictEqual(adminA.companyId, a.id, "new rows get the current company");
    assert.notStrictEqual(adminA.id, adminB.id, "the same email can exist in both companies");

    const customerA = await asA(() => prisma.customer.create({ data: { type: "BUSINESS", name: `A customer ${ts}`, phone: "9000000001" } }));
    const projectA = await asA(() => prisma.project.create({ data: { name: `A project ${ts}`, customerId: customerA.id, tasks: { create: { title: `A task ${ts}` } } }, include: { tasks: true } }));
    assert.strictEqual(projectA.tasks[0].companyId, a.id, "nested creates get the company too");

    assert.strictEqual(await asB(() => prisma.customer.count()), 0, "B counts none of A's customers");
    assert.strictEqual(await asB(() => prisma.customer.findUnique({ where: { id: customerA.id } })), null, "B can't open A's customer by id");
    assert.deepStrictEqual(await asB(() => prisma.task.findMany()), [], "B lists none of A's tasks");
    const nested = await asB(() => prisma.user.findMany({ include: { assignedTasks: true } }));
    assert.deepStrictEqual(nested.map((u) => u.id), [adminB.id], "B's lists only have B's rows");

    // --- Writes can't cross companies ---
    await assert.rejects(asB(() => prisma.customer.update({ where: { id: customerA.id }, data: { name: "hacked" } })), "B can't update A's row");
    await assert.rejects(asB(() => prisma.customer.delete({ where: { id: customerA.id } })), "B can't delete A's row");
    assert.strictEqual((await asB(() => prisma.customer.updateMany({ data: { name: "hacked" } }))).count, 0, "bulk updates skip A");
    await assert.rejects(asB(() => prisma.customer.create({ data: { companyId: a.id, type: "BUSINESS", name: "planted", phone: "9000000002" } })), "B can't create rows as A");
    assert.strictEqual((await asA(() => prisma.customer.findFirstOrThrow())).name, customerA.name, "A's data is untouched");

    // --- Transactions keep the company, and roll back ---
    const inTx = await asB(() => prisma.$transaction(async (tx) => ({ customers: await tx.customer.count(), user: await tx.user.count() })));
    assert.deepStrictEqual(inTx, { customers: 0, user: 1 }, "transactions see only the company");
    await assert.rejects(asA(() => prisma.$transaction(async (tx) => {
      await tx.customer.create({ data: { type: "BUSINESS", name: `rolled back ${ts}`, phone: "9000000003" } });
      throw new Error("stop");
    })));
    assert.strictEqual(await asA(() => prisma.customer.count({ where: { name: `rolled back ${ts}` } })), 0, "failed transactions roll back");
    await assert.rejects(asA(() => prisma.$transaction([] as never)), "the array form is refused");

    // --- Each company's document numbers and settings are independent ---
    const numberA = await asA(() => prisma.$transaction((tx) => issueDocumentNumber(tx, "invoice")));
    const numberB = await asB(() => prisma.$transaction((tx) => issueDocumentNumber(tx, "invoice")));
    assert.strictEqual(numberA, numberB, "both companies start numbering at the same place");
    await asA(() => prisma.companySettings.create({ data: { name: `Alpha ${ts}` } }));
    assert.strictEqual((await asA(() => getCompanySettings())).name, `Alpha ${ts}`);
    const settingsB = await asB(() => getCompanySettings());
    assert.notStrictEqual(settingsB.name, `Alpha ${ts}`, "each company has its own settings");
    assert.strictEqual(settingsB.companyId, b.id, "a new company's settings are its own row");

    // --- Lockouts are per company ---
    for (let i = 0; i < 5; i++) await asA(() => reserveLoginAttempt(email));
    assert.strictEqual(await asA(() => isLoginBlocked(email)), true, "five failures lock the email");
    assert.strictEqual(await asB(() => isLoginBlocked(email)), false, "a lockout doesn't reach another company");
    await asA(() => prisma.loginAttempt.deleteMany());

    // --- No company, no data ---
    delete process.env.CLI_COMPANY_SLUG;
    await assert.rejects(prisma.customer.findMany(), /isn't available/, "no company means an error, not unfiltered data");
    await assert.rejects(runWithCompany("nobody-here", () => prisma.customer.findMany()), /isn't available/, "unknown companies are refused");
    assert.throws(() => (prisma as unknown as { $queryRawUnsafe: unknown }).$queryRawUnsafe, /isn't available/, "raw queries can't skip the company");

    // --- Over HTTP: the address decides ---
    const sessionA = await signIn(hostA, email);
    assert(sessionA.signedIn, "A's admin signs in on A's address");
    const tasksA = await request(hostA, "/tasks?view=list", { cookie: sessionA.cookie });
    assert(tasksA.body.includes(`A task ${ts}`), "A's admin sees A's tasks");

    const stolen = await request(hostB, "/tasks?view=list", { cookie: sessionA.cookie });
    assert(stolen.status >= 300 && (stolen.location ?? "").includes("/login"), "A's cookie doesn't work on B's address");
    assert(!stolen.body.includes(`A task ${ts}`));
    const stolenApi = await request(hostB, `/api/projects/${projectA.id}`, { cookie: sessionA.cookie });
    assert(!stolenApi.body.includes(`A project ${ts}`), "or for B's API");

    const spoofed = await request(hostB, "/login", { headers: { "x-company-slug": slugA } });
    assert(spoofed.body.includes(settingsB.name) && !spoofed.body.includes(`Alpha ${ts}`), "a browser can't choose a company with a header");

    const sessionB = await signIn(hostB, email);
    assert(sessionB.signedIn, "B's admin signs in on B's address with the same email");
    const openA = await request(hostB, `/api/projects/${projectA.id}`, { cookie: sessionB.cookie });
    assert.strictEqual(openA.status, 404, "B's admin can't open A's project by id");
    const tasksB = await request(hostB, "/tasks?view=list", { cookie: sessionB.cookie });
    assert(!tasksB.body.includes(`A task ${ts}`), "B's admin doesn't see A's tasks");

    const logoA = await request(hostA, "/login");
    assert(logoA.body.includes(`Alpha ${ts}`), "each address shows its company's branding");

    const unknown = await request(`nobody-${ts}.localhost`, "/login");
    assert(unknown.body.includes("isn&#x27;t available") || unknown.body.includes("isn't available"), "unknown addresses show a notice");

    // --- Suspending stops access (the server caches a company briefly) ---
    await unscopedPrisma.company.update({ where: { id: b.id }, data: { status: "SUSPENDED" } });
    clearCompanyCache();
    await assert.rejects(asB(() => prisma.user.count()), /isn't available/, "suspended companies can't read data");

    console.log("PASS: test-company-isolation");
  } finally {
    clearCompanyCache();
    await removeCompanies([a.id, b.id]);
    await unscopedPrisma.$disconnect();
  }
}

run().catch((err) => {
  console.error("FAIL:", err.message);
  process.exit(1);
});
