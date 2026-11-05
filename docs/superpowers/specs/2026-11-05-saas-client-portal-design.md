# Priinteve → sellable Task Manager + CRM (multi-company SaaS)

## Context

Priinteve Business OS is one company's internal panel. The goal is to sell it to other Indian businesses as a task manager + CRM, where:

- each buying company sets up its own company profile and letterhead;
- each company's own clients log in and see the tasks shared with them on their projects.

### Decisions made

| Topic | Decision |
|---|---|
| Sales model | Shared online SaaS: one website, many companies |
| Modules | All modules for every company |
| Onboarding | Admins of the Priinteve company create each company from inside the normal app; no separate superadmin login; payment collected offline |
| Branding | Each company's name, logo, favicon and main colour everywhere: app, login, client view, documents, emails. Custom domains are later work |
| Weekly tasks | Completed column shows this week only (resets Monday 00:00 IST), weekly counts, and a week-by-week history page |
| Market | India only: rupees, GST, current validation stay |
| Data separation | One shared database: `companyId`, automatic query filter, and PostgreSQL Row-Level Security (RLS) |
| Client task rights | See shared tasks, comment, attach files. No create, edit or delete |

### What exists today

- `CLIENT` role, `User.customerId`, client sidebar and project dashboard, and `lib/auth/projects.ts` scoping. These get hardened, not rebuilt.
- Pages pass unredacted data to client components, so `/projects/new` and `/projects/[id]/edit` expose customers, users and internal notes to client logins.
- `CompanySettings` has company and bank fields. `logoUrl` can't be set from the app, and there is no signature or stamp.
- 45 code files import one `prisma` export from `lib/prisma.ts`. The schema has 41 models with no company column, and no raw SQL exists in `lib/` or `app/`.
- Unique values are global: `User.email`, document numbers, `Project.code`, `Account.code`, `NumberingSequence.key`, category names.
- `CompanySettings` and `CompanionTeamPolicy` are one-row-per-install tables.
- No email sending, invite or password reset.

## Delivery order

Seven phases, each with its own branch and PR. Phases 1–4 also improve Priinteve's own install, so they ship value before SaaS exists.

### Phase 1: Close client data leaks

Must ship before any outside client logs in.

- Gate `app/(app)/projects/new/page.tsx` and `projects/[id]/edit/page.tsx` by staff permission and scope the reads.
- Pages for client users load redacted data only, reusing `toClientProjectDto` (`lib/auth/projects.ts:95`). Add client-specific service functions so unredacted data never reaches client components.
- Redact task detail (activity log, assignee email, linked orders/invoices) in `lib/services/tasks.ts` and `app/api/tasks/[id]/route.ts`, plus team emails in the assignment and task-list routes.
- Remove staff names and work descriptions from client timer views, and reconcile `docs/PROJECTS.md` with `docs/AUTHORIZATION.md`.
- Require more than a login for `getRevenueSeriesAction`, and audit every action that only calls `requireAuth()`.
- Scope `generateMetadata` on the project page.
- Validate `callbackUrl` as same-origin relative (`app/(auth)/login/page.tsx`).
- Fix the dummy hash length (`auth.ts:75`) and the skipped compare for inactive users.
- Require `customerId` for `CLIENT` users, and block client logins when their customer is inactive.

### Phase 2: Client task access

- Schema (`npm run db:push`), additive only:
  - `Task.clientVisible Boolean @default(false)`
  - `TaskComment.internal Boolean @default(true)`
  - `Attachment.internal Boolean @default(true)`
- Data backfill: tasks created by clients become shared, and comments and files posted by clients become non-internal. All other existing staff comments and files stay internal.
- `lib/auth/permissions.ts`: remove `tasks:create/edit/delete` from `CLIENT`. Enforce in `lib/services/tasks.ts`, not only the UI.
- Clients see only `clientVisible` tasks, non-internal comments and non-internal files. They can comment and upload on shared tasks (`lib/services/task-comments.ts`, `lib/services/attachments.ts`).
- Staff UI, reusing `components/tasks/*`: "Share with client" toggle, a shared/internal choice on comments and files, internal by default.
- Client UI: read-only `TaskBoard` and task page with no links to staff-only pages.
- Notify the assignee, creator and project team on client comments and uploads (`lib/services/task-comments.ts:54-63` can miss unassigned tasks).
- Fix `?tab=` on the project page so client dashboard links open the right tab (needed by this flow).

**Behaviour change for Priinteve:** on release, existing clients see only their own tasks until staff share others.

### Phase 3: Weekly completed tasks

No scheduled job is needed: "this week" is calculated when a page loads, from the existing `Task.completedAt` (`lib/services/tasks.ts:335`).

- **Week helper:** `lib/week.ts`, Monday 00:00 to Sunday 23:59 in `TIMESHEET_TZ`, reusing the zone logic in `lib/timesheet.ts`. Don't use date-fns `startOfWeek` directly: it uses the server's timezone and defaults to Sunday.
- **Schema:** add an index on `Task.completedAt`.
- **Board:** `TaskBoard`'s Completed column shows only tasks completed this week, on both the Tasks page and the project Tasks tab. Older tasks stay saved and appear in the list view's Completed filter and in history. Filter in the service, not the browser.
- **Counts:** "Completed this week" against last week, using `StatCard`, on the Tasks page, staff dashboard and `components/projects/client-project-dashboard.tsx:58`.
- **History page:** `app/(app)/tasks/weekly/page.tsx`, driven by `?week=YYYY-MM-DD`, with previous and next week controls, grouped by person and by project. Service: `getWeeklyCompletedReport` in `lib/services/tasks.ts`.
- **Who sees what:** admins see all tasks, employees see the tasks they can already see, and clients see only their shared tasks by project with no per-person breakdown. Counts and the report use the same rules.
- Reopening a task removes it from its week, because `completedAtFor` already clears the date.

### Phase 4: Company setup and complete branding

**Letterhead and setup:**
- Letterhead is composed from fields, using the existing template: logo, company details, main colour, signature, stamp, bank details, terms.
- `CompanySettings` additions: `logoKey`, `faviconKey`, `signatureKey`, `stampKey`, `brandColor`, `setupCompletedAt`.
- Upload PNG/JPEG up to 2 MB through a Server Action. Check file contents, not just the extension. SVG stays refused. Add a server-side `putObject` to `lib/services/storage.ts`.
- Serve images from a same-origin route, `app/api/branding/[kind]/route.ts`, so `lib/pdf/exporter.ts` can capture them without CORS failures. Logo and favicon are public because the login page needs them. **Signature and stamp require a signed-in user.**
- `app/(app)/setup/`: a wizard (company → tax and bank → branding with live `DocumentPreview`), gated by `settings:edit`. Admins are sent there until `setupCompletedAt` is set. Settings gets the same fields.

**Branding across the app:**
- A cached `getBranding()` service feeds the app shell and login page.
- Replace the fixed logo and name in `components/layout/logo-mark.tsx`, `topbar.tsx`, `app/(auth)/login/page.tsx` and `BrandLogo`.
- Apply `brandColor` by overriding `--primary` and `--sidebar-primary` (`app/globals.css:60,88,106,133`) from the layout. Validate it as a hex colour, calculate a readable text colour, and handle light and dark themes.
- Page titles and favicon come from `generateMetadata`, replacing hard-coded "Priinteve" in metadata, the calendar feed and settings.
- Clients see the same branding, because they share the app shell.

**Documents:**
- Update `document-header.tsx`, `document-footer.tsx`, and the separate letterhead in `components/accounting/statement-view.tsx`. New blocks stay direct children per `docs/DOCUMENTS.md`.
- Make `lib/services/settings.ts` defaults neutral so a database error can't print "Priinteve" on another company's document.
- Print website and PAN, which are saved but not printed today.

### Phase 5: Company separation (shared database)

The largest and riskiest phase. It touches live Priinteve data, so every step is rehearsed on a Neon branch first.

**Starts with a spike on a Neon branch. It must prove:**
- the automatic filter and RLS work together on Neon's pooled connection, including inside the interactive `prisma.$transaction(async tx => …)` calls used across services and the one array transaction at `lib/services/tasks.ts:533`;
- the company can be resolved in Server Components, Server Actions, Route Handlers and Auth.js callbacks;
- a missing company fails closed;
- the per-query cost is acceptable, because each query may need an extra `set_config` round trip.

If RLS can't work acceptably with Prisma on Neon, stop and bring the options back rather than quietly shipping the filter alone.

**Data model:**
- New `Company` model: slug, name, status (`ACTIVE`, `SUSPENDED`), `isPlatformOwner` (true only for Priinteve).
- `companyId` on every company-owned table, including child tables, so each RLS policy stays a simple one-column check.
- Unique values become per company: `@@unique([companyId, email])`, and the same for document numbers, `Project.code`, `Account.code`, `NumberingSequence.key` and category names. Update lookups that use them, such as `auth.ts:69` and `lib/services/numbering.ts`.
- `CompanySettings` and `CompanionTeamPolicy` become one row per company, replacing `findFirst()` and the fixed `"default"` id.

**Migrating live data, in separate deployments:**
1. Take a Neon restore point, and rehearse the full sequence on a branch.
2. Add `companyId` as nullable, create the Priinteve company, and backfill every row.
3. Make `companyId` required and swap the unique constraints.
4. Turn on RLS.

Because the Vercel build runs `prisma db push`, each step must be deployed separately and in order. `db push` must never be run with data-loss acceptance.

**Three layers of separation:**
1. `proxy.ts` derives the company slug from Host and always overwrites an internal header, on public paths too, so it can't be spoofed.
2. `lib/prisma.ts` keeps the same `prisma` export, extended with `$allOperations`, which sets the company from an explicit `runWithCompany()` (AsyncLocalStorage, for scripts) or the header. **No company means throw, never unfiltered.**
3. RLS policies in `prisma/rls.sql` compare `companyId` to a per-transaction setting, because `db push` doesn't manage policies. The script is idempotent and runs after `db push`. The app connects with a dedicated role that can't bypass RLS, while schema changes keep using the owner role via `DIRECT_URL`.

**Deliberate unfiltered access:** one separate client, importable only from `lib/services/platform/*`, for company lookup by slug and the company-management screens.

**Auth:**
- JWT gets a `company` claim. `proxy.ts` and `requireAuth` reject a token whose claim doesn't match the host.
- Unknown or suspended companies get a dedicated page, and suspended companies can't log in.
- Lockout keys become company + email, and move out of per-instance memory.
- Replace the fixed `NEXTAUTH_URL` with trusted-host handling.

**Shared state to split:**
- S3 prefix per company (`lib/services/storage.ts:18`), with CORS for the wildcard domain.
- Cache keys in `lib/services/notifications.ts:85` and `lib/services/companion/briefing.ts:70` must include the company.
- Companion: each device's server address becomes the company's web address, and token lookups are filtered by that company.
- Slack (one shared bot) and Gmail (fixed OAuth callback) stay on for Priinteve only in this release.

**Priinteve becomes the first company.** `priinteve-admin-panel.vercel.app` keeps working through a host mapping.

**Guard against future mistakes:** a check script fails if any table lacks `companyId` or an RLS policy, unless it's on a short explicit allowlist (`Company`).

### Phase 6: Company creation and email

- **Screen:** `app/(app)/companies/` with gating layout, `loading.tsx` and a nav entry: list companies, create, suspend, resend invite. Priinteve admins log in as normal, with no separate superadmin login.
- **Access check:** a new `requirePlatformOwner()` in `lib/auth/session.ts` requires the `ADMIN` role **and** a resolved company with `isPlatformOwner`, read on the server. The `ADMIN` role alone isn't enough, because every company has admins. Pages, actions and the nav entry all use it, and it's a separate check from the static role map in `lib/auth/permissions.ts`.
- **Limits:** these screens show only name, web address, status and first admin. Priinteve admins can't see inside another company's data. Create, suspend and invite actions are logged with `logActivity()`.
- Creating a company is one transaction: `Company` row, settings, numbering sequences and neutral starter categories, and first admin. An invite email follows. Each company's accounts come from the existing chart setup, not seeded demo data.
- Replace the demo `prisma/seed.ts` data and hard-coded passwords (`Priinteve@2026`, `Employee@2026`) for new companies.
- Email through Resend's HTTP API with `fetch`, so no new dependency.
- `AccountToken` model (hashed token, purpose, expiry, used-at), plus invite, forgot-password and reset pages added to `PUBLIC_PATHS`. User creation sends an invite instead of requiring an admin-set password. Rate-limit reset requests.

- Emails carry the sending company's name and logo, with its address as reply-to. They're sent from your product's verified domain.

### Phase 7: Product name and launch

- Add a product name setting for what no single company owns, such as the companion installer and the unknown-company page.
- Set neutral starter categories, replacing print-shop expense categories.
- Set up the wildcard domain on Vercel.
- Rework the docs below.

## Docs to update

Update in the same PR as each change: `docs/AUTHORIZATION.md`, `PROJECTS.md`, `BUSINESS-LOGIC.md`, `DOCUMENTS.md`, `DATABASE.md`, `ARCHITECTURE.md`, `DEPLOYMENT.md`, `STORAGE.md`, `TESTING.md`, plus `CLAUDE.md` and `AGENTS.md` for the new database and company-separation rules. Fix the existing doc errors found: lockout does exist, and the JWT includes `customerId`.

## Assumptions to confirm

- Company web addresses are `acme.<domain>`. **The product name and domain are still needed from you by Phase 5.**
- The week runs Monday to Sunday in India time.
- Letterhead is composed from fields, not a full uploaded letterhead image.
- Client access stays per customer: all client users of a customer see all that customer's projects.
- Clients can see assignee names, but not emails.
- Clients still see approved time on the project. No invoices or quotations in the client view in this release.
- Slack and Gmail integrations are Priinteve-only in this release.

## Known risks

- Migrating live Priinteve data is the riskiest step, which is why it's staged and rehearsed on a branch.
- A bug in the separation layers could expose one company's data to another. The filter, RLS, isolation tests and table check are there to prevent this.
- Restoring one company's data is hard, because Neon restores cover the whole database. A per-company export or restore would be later work.
- A busy or failed database affects every company.
- Every Priinteve admin can create and suspend customer companies, so a compromised Priinteve admin account could interrupt paying customers. Keep that group small. Two-factor login would be worthwhile later work.
- Not covered: terms of service, privacy policy, and data-protection obligations as a data processor. These need legal input before selling.

## Verification

- Every phase: `npx tsc --noEmit`, `npx eslint <changed files>`, `npm run build`, on a Neon branch rather than production. Scripts in `scripts/` write to the database in `.env`.
- Phases 1–2: new `scripts/test-client-access.ts` signs in as a client and asserts on real page and API payloads, since `scripts/test-client-role-assignments.ts` only tests the DTO. It covers: no other customer's data, no internal comments or files, no unshared tasks, and create/edit/delete refused. Run `scripts/test-flow.ts` and `scripts/test-project-timer.ts`. Browser-check as Admin, Employee and Client.
- Phase 3: test the week helper at Sunday 23:59 and Monday 00:00 IST. Complete a task and confirm it shows in the column and counts; change the test date past Monday and confirm it leaves the column but stays in history. Reopen a task and confirm it leaves its week. Confirm a client's counts and history exclude unshared tasks and per-person data. Run `scripts/test-flow.ts` if the dashboard service changes.
- Phase 4: upload logo, favicon, signature and stamp, then check on-screen preview, print and downloaded PDF for quotation, invoice and statement. Reject SVG and oversized files. Signed out, confirm logo loads and signature and stamp don't. Set a very light and a very dark colour, and check text stays readable in light and dark themes as Admin, Employee and Client.
- Phase 5: new `scripts/test-company-isolation.ts` with two companies on a Neon branch, asserting:
  - A's cookie is rejected on B's host, and a spoofed header is ignored;
  - no company fails closed;
  - with the extension bypassed, RLS alone returns no rows from the other company;
  - nested `include`s and transactions stay inside the company;
  - the same email can exist in both, and document numbers are independent;
  - S3 keys stay in the company's prefix.

  Compare row counts before and after the backfill, and confirm Priinteve works end to end at its existing address.
- Phase 6: as a Priinteve admin, create a company; accept the invite; complete setup; confirm its branding shows everywhere with no "Priinteve" text; create customer, project, shared task and invoice; sign in as its client; reset a password; suspend the company and confirm access stops. Confirm the new company's admin gets refused on the `/companies` page and its actions, as does a Priinteve employee.

## After approval

1. Update the written design at `docs/superpowers/specs/2026-11-05-saas-client-portal-design.md` to match this plan, for your review.
2. Create a detailed implementation plan starting with Phase 1, on a new branch from `main`.
3. No code changes or database writes happen before those steps are reviewed.
