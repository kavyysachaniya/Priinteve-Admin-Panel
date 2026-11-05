// scripts/test-login-hardening.ts
import assert from "node:assert";
import { safeCallbackUrl } from "../lib/auth/safe-redirect";
import { getDummyPasswordHash, verifyPassword } from "../lib/auth/password";
import { userFormSchema } from "../lib/validations/user";
import { isClientAccessBlocked } from "../lib/auth/client-access";

const baseUser = { name: "Test Client", email: "a@example.com", status: "ACTIVE", password: "" };
assert.strictEqual(userFormSchema.safeParse({ ...baseUser, role: "CLIENT" }).success, false, "client needs a customer");
assert.strictEqual(userFormSchema.safeParse({ ...baseUser, role: "CLIENT", customerId: "" }).success, false, "empty customer is refused");
assert.strictEqual(userFormSchema.safeParse({ ...baseUser, role: "CLIENT", customerId: "cust1" }).success, true);
assert.strictEqual(userFormSchema.safeParse({ ...baseUser, role: "EMPLOYEE" }).success, true, "staff don't need a customer");

assert.strictEqual(isClientAccessBlocked({ role: "CLIENT", customer: { status: "INACTIVE" } }), true);
assert.strictEqual(isClientAccessBlocked({ role: "CLIENT", customer: { status: "ACTIVE" } }), false);
assert.strictEqual(isClientAccessBlocked({ role: "CLIENT", customer: null }), false, "unlinked clients see the empty portal");
assert.strictEqual(isClientAccessBlocked({ role: "ADMIN", customer: { status: "INACTIVE" } }), false);

for (const bad of [null, undefined, "", "https://evil.com", "//evil.com", "/\\evil.com", "\\\\evil.com", "/\t/evil.com", "javascript:alert(1)", "evil.com", "/.//evil.com", "/..//evil.com", "/foo/..//evil.com", "/%2e//evil.com", "/./\t/evil.com"]) {
  assert.strictEqual(safeCallbackUrl(bad), "/dashboard", `refuses ${JSON.stringify(bad)}`);
}
assert.strictEqual(safeCallbackUrl("/projects/abc?tab=tasks#x"), "/projects/abc?tab=tasks#x");
assert.strictEqual(safeCallbackUrl("/projects"), "/projects");

(async () => {
  const hash = await getDummyPasswordHash();
  assert.strictEqual(hash.length, 60, "bcryptjs skips the compare for any other length, which defeats the timing protection");
  const started = Date.now();
  assert.strictEqual(await verifyPassword("anything", hash), false);
  assert(Date.now() - started > 20, "the dummy compare does real bcrypt work");
  assert.strictEqual(await getDummyPasswordHash(), hash, "the dummy hash is reused");
  console.log("PASS: test-login-hardening");
})();
