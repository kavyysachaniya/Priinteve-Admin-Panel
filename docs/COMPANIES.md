# Companies

Many companies share one app and one database. This page explains how they're kept apart, and the rules for writing code that stays safe.

## How it works

| Step | What happens | Code |
|---|---|---|
| 1. The address picks the company | `acme.<APP_ROOT_DOMAIN>` is company `acme`. Reserved names like `www`, and nested subdomains, belong to no company. Any other address (localhost, the root domain, a vercel.app address) is `DEFAULT_COMPANY_SLUG`. A browser can't choose: the header is overwritten on every request except top-level static files. | `proxy.ts`, `lib/company-host.ts` |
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

## Creating a company

1. Sign in as an admin of the platform-owner company. **Companies** appears in the sidebar.
2. Enter the company's name, web address, and first admin's name and email, then select **Create company and send invite**.
3. The first admin gets an email, sets a password, signs in on the company's address, and is sent to the setup wizard ([COMPANY-SETUP.md](./COMPANY-SETUP.md)).

From the same screen you can resend a pending invite, or suspend and reactivate a company. Suspending keeps its data and stops all access within 30 seconds, because each server caches company details briefly. You can see each company's name, address, status and first admin, but not its data.

There's no separate superadmin login: admins of the company with `isPlatformOwner` are the superadmins. Every action is checked by `requirePlatformOwner()`, because the `ADMIN` role alone isn't enough. Keep this group small, since a compromised account could suspend paying customers.

## Email

Invites and password resets go through the SMTP account in `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASS` and `EMAIL_FROM`, in the company's name with replies to its email address. For Gmail, `EMAIL_PASS` must be an app password. Gmail limits daily sending and may replace the from address with the account's own, so a dedicated email service suits larger volumes. `EMAIL_OUTBOX_FILE` writes messages to a file instead, for tests.

Links expire: invites in 7 days, resets in 1 hour. Only a hash of each link's token is stored.

## Settings

| Setting | Example | Purpose |
|---|---|---|
| `APP_ROOT_DOMAIN` | `example.com` | Company addresses are `<slug>.example.com` |
| `DEFAULT_COMPANY_SLUG` | `priinteve` | The company for every other address |
| `CLI_COMPANY_SLUG` | `priinteve` | The company for scripts. Don't set it on the server |
| `APP_URL` | `https://my-app.vercel.app` | Optional address for the default company, and the fixed Google sign-in address |

Locally, set `APP_ROOT_DOMAIN=localhost`, so `acme.localhost:3000` is company `acme`.

## Going live on a database from before companies

Do these in order, once. Until the new code is deployed, the old code can't add records.

1. Take a Neon restore point.
2. Set these on Vercel: `APP_ROOT_DOMAIN`, `DEFAULT_COMPANY_SLUG`, `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASS`, `EMAIL_FROM`, and optionally `NEXT_PUBLIC_PRODUCT_NAME`. Remove `NEXTAUTH_URL` and `AUTH_URL` if set, because each company has its own address.
3. Change the Vercel build command to `npx prisma db push && npm run db:index && npm run db:rls && next build`.
4. Add `*.<your domain>` to the Vercel project's domains. If you use S3 attachments, add `https://*.<your domain>` to the bucket's CORS origins ([STORAGE.md](./STORAGE.md)), or uploads from company addresses will fail.
5. On your own machine, make existing data the first company:

   ```bash
   npx prisma generate
   npx tsx scripts/migrate-to-companies.ts priinteve "Priinteve Innovations LLP"
   ```

6. Merge and deploy straight away.
7. Everyone signs in again.
8. Run the one-off scripts in [COMPANY-SETUP.md](./COMPANY-SETUP.md#updating-the-priinteve-database), with `CLI_COMPANY_SLUG` set to your company.
9. Sign in, create a test company on the **Companies** screen, accept its invite, and upload a file to a task, to confirm email, addresses and storage work.

## Speed

Each query costs about three extra round trips to the database. That's a few milliseconds with the app and Neon in the same region, so keep them close together. From a laptop far from the database, pages are noticeably slower: measured from here, about 985 ms per query against 314 ms.

## Limits

- **Restoring one company:** Neon restores cover the whole database, so a per-company restore would need a custom export.
- **Shared database:** a busy or failed database affects every company.
- **Role:** the app connects as the database owner and switches to `company_tenant` for each query, so only `lib/prisma.ts` keeps it restricted. A dedicated login role would be a stronger later step.
- **No foreign key to `Company`:** companies are suspended, never deleted.
- **Files:** S3 keys aren't separated by company. Attachment access goes through database rows, which are. Each company's admin uploads its own desktop-app installer, and installer keys have no company prefix.
- **References between companies:** database foreign keys ignore company separation. Someone who already knows another company's record id could store it as a link on their own task and learn that the id exists. They can't read the record, and ids aren't guessable.
- **Slack and Gmail:** platform owner only, because they use one shared bot and one fixed sign-in address.
