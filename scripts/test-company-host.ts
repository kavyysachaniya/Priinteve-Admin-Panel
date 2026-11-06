// Which company a web address belongs to. No database needed.
import assert from "node:assert";
import { companySlugFromHost, isValidCompanySlug } from "../lib/company-host";

const root = "example.com";
assert.strictEqual(companySlugFromHost("acme.example.com", root, "main"), "acme");
assert.strictEqual(companySlugFromHost("ACME.example.com:3000", root, "main"), "acme", "ignores case and port");
assert.strictEqual(companySlugFromHost("acme.localhost:3000", "localhost", null), "acme");
assert.strictEqual(companySlugFromHost("example.com", root, "main"), "main", "the root domain is the default company");
assert.strictEqual(companySlugFromHost("my-app.vercel.app", root, "main"), "main", "other addresses are the default company");
assert.strictEqual(companySlugFromHost("localhost:3000", root, null), null, "no default means no company");
assert.strictEqual(companySlugFromHost(null, root, null), null);

for (const host of ["a.b.example.com", "www.example.com", "admin.example.com", "-bad.example.com"]) {
  assert.strictEqual(companySlugFromHost(host, root, "main"), null, `${host} is not a company`);
}
assert.strictEqual(companySlugFromHost("evilexample.com", root, null), null, "a lookalike domain isn't a subdomain");

assert(isValidCompanySlug("acme-print"));
for (const bad of ["", "-a", "a-", "A", "a_b", "www", "a".repeat(41)]) assert(!isValidCompanySlug(bad), `${bad} is refused`);

console.log("PASS: test-company-host");
