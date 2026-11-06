# Companies

Many companies share one app and one database. This page explains how they're kept apart, and the rules for writing code that stays safe.

## How it works

| Step | What happens | Code |
|---|---|---|
| 1. The address picks the company | `acme.<APP_ROOT_DOMAIN>` is company `acme`. Any other address (localhost, the root domain, a vercel.app address) is `DEFAULT_COMPANY_SLUG`. A browser can't choose: the header is always overwritten. | `proxy.ts`, `lib/company-host.ts` |
| 2. The company is looked up | Unknown or suspended companies get a notice, and can't read or write anything. | `lib/company-context.ts`, `app/layout.tsx` |
| 3. PostgreSQL enforces it | Each query runs in a short transaction that names the company and switches to the restricted `company_tenant` role. Reads see only that company, new rows get its id, and writing another company's id is refused. | `lib/prisma.ts`, `scripts/apply-rls.ts` |
| 4. Sessions stay with their company | A session works only on the address of the company it signed in to. | `auth.ts`, `proxy.ts`, `lib/auth/session.ts` |

Services don't filter by company, so a forgotten filter can't leak data.

## Rules for writing code

- **Import `prisma` from `lib/prisma.ts`.** Only `lib/prisma.ts`, `lib/company-context.ts`, `lib/services/platform/*` and one-off scripts may use `lib/prisma-unscoped.ts`.
- **Use the callback form of `prisma.$transaction`.** The array form is refused. Inside the callback use `tx`.
- **No raw SQL through `prisma`.** It's refused, because it would skip the company.
- **Looking up by a value unique per company** (email, document number, code): use `findFirst`. For `update` or `upsert`, use the compound key, such as `companyId_key: { companyId: (await currentCompany()).id, key }`.
- **New models:** add the `companyId` field with its `dbgenerated` default and `@@index([companyId])`, as the other models do. `npm run db:push` protects the new table automatically. Make values unique per company with `@@unique([companyId, field])`.
- **Scripts:** set `CLI_COMPANY_SLUG=<slug>`, or wrap the work in `runWithCompany(slug, fn)`.

`scripts/check-company-isolation.ts` fails if code bypasses these rules, and `npx tsx scripts/apply-rls.ts --check` fails if a table is unprotected.

## Settings

| Setting | Example | Purpose |
|---|---|---|
| `APP_ROOT_DOMAIN` | `example.com` | Company addresses are `<slug>.example.com` |
| `DEFAULT_COMPANY_SLUG` | `priinteve` | The company for every other address |
| `CLI_COMPANY_SLUG` | `priinteve` | The company for scripts. Don't set it on the server |

Locally, set `APP_ROOT_DOMAIN=localhost`, so `acme.localhost:3000` is company `acme`.

## Going live on a database from before companies

Do these in order, once. Until the new code is deployed, the old code can't add records.

1. Take a Neon restore point.
2. Set `APP_ROOT_DOMAIN` and `DEFAULT_COMPANY_SLUG` on Vercel.
3. Change the Vercel build command to `npx prisma db push && npm run db:index && npm run db:rls && next build`.
4. Add `*.<your domain>` to the Vercel project's domains.
5. On your own machine, make existing data the first company:

   ```bash
   npx prisma generate
   npx tsx scripts/migrate-to-companies.ts priinteve "Priinteve Innovations LLP"
   ```

6. Merge and deploy straight away.
7. Everyone signs in again.

## Speed

Each query costs about three extra round trips to the database. That's a few milliseconds with the app and Neon in the same region, so keep them close together. From a laptop far from the database, pages are noticeably slower: measured from here, about 985 ms per query against 314 ms.

## Limits

- **Restoring one company:** Neon restores cover the whole database, so a per-company restore would need a custom export.
- **Shared database:** a busy or failed database affects every company.
- **Role:** the app connects as the database owner and switches to `company_tenant` for each query, so only `lib/prisma.ts` keeps it restricted. A dedicated login role would be a stronger later step.
- **No foreign key to `Company`:** companies are suspended, never deleted.
- **Files:** S3 keys aren't separated by company. Access goes through database rows, which are.
- **Slack and Gmail:** platform owner only, because they use one shared bot and one fixed sign-in address.
