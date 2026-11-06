# Testing

How changes are verified in this project. There is **no unit-test framework** (no Jest, Vitest or Playwright tests) and no `npm test` script. Verification is static checks, three scripts that run the real service layer against a database, and manual checks in the browser.

Related: [DEVELOPMENT.md](./DEVELOPMENT.md) · [BUSINESS-LOGIC.md](./BUSINESS-LOGIC.md)

---

## Static checks

| Command | Expectation |
|---|---|
| `npx tsc --noEmit` | Must pass. It passed on 2026-09-27. |
| `npm run lint` | The codebase has 38 errors and 68 warnings from older code (2026-09-27). Don't add new ones — lint the files you changed, for example `npx eslint lib/services/orders.ts`. |
| `npm run build` | Must pass before deploying. |

## Verification scripts

All run with `npx tsx`. Except `test-companion.ts`, they run against the database in `.env`. They call the same service functions the UI uses, so they bypass Server Actions and permission checks.

> [!WARNING]
> These scripts write to whatever database `DATABASE_URL` points at. Prefer a Neon branch. Never point `test-accounting-phase4.ts` at production.

| Script | Covers | Cleans up? | Run after changing |
|---|---|---|---|
| `scripts/test-flow.ts` | Customer → product → quotation → accept → convert → partial + full payment → dashboard/finance | **Yes**, before and after each run | Quotations, invoices, payments, money math, numbering, dashboard |
| `scripts/test-project-timer.ts` | Projects, timer start/pause/resume/stop, concurrency rules, owner-only control, sessions, double start, idempotent replays, offline stop time, correction audit, stats | Projects and customer **only if every step passes**; the throwaway employees and their entries always | Projects or timers |
| `scripts/test-timer-ops.ts` | Desktop timer ops: idempotent replay, op ids bound to their account, offline batches with paused time, conflicts, switching, recovery audit, unassigned users | **Yes** (`finally`) | Companion timer, timer services |
| `scripts/test-timesheet.ts` | Timesheet date presets (week/month/year/custom), the 366-day cap, DST day, grouping, hour formatting, query parsing, midnight and month-boundary splits, paused time, CSV escaping/Unicode. **No database, no network.** | Nothing to clean | Timesheet code, CSV export |
| `companion/scripts/test-timer.mjs` (`cd companion && npm test`) | Desktop journal and sync controller: torn writes, offline start across restart, lost-response retry, paused time, offline stop, interrupted-session prompt. **No Electron, no network.** | Temp folder removed | `companion/src/main/*` |
| `scripts/backfill-time-sessions.ts` | Not a test: one-off session backfill; reports whether the one-active-timer index exists | — | After `db:push` on an old database |
| `scripts/test-companion.ts` | Companion email scoring, time-zone days, SSRF blocking, Slack matching, encryption, website classification (local server). **No database, no external network.** | Nothing to clean | Companion services |
| `scripts/test-accounting-phase4.ts` | Chart of accounts, auto-journals for invoices/payments/expenses, P&L, cash flow, GST, balance sheet | **No** | Accounting, expenses, reports |

### `scripts/test-flow.ts`

```bash
npx tsx scripts/test-flow.ts
```

What it checks:

1. Creates the customer "Test Flow Customer" (`testflow@example.com`) and the product "Digital Business Card" at ₹999 (stored as 99,900 paise).
2. Creates a quotation for 2 × ₹999 at 18% GST and asserts the paise totals: subtotal 199,800, tax 35,964, total 235,764; status `DRAFT`.
3. Marks it Sent, then Accepted.
4. Converts it to an invoice. Checks the customer, total, `sourceQuotationId`, the copied item, and that the quotation is `CONVERTED`.
5. Records ₹1,000 → `PARTIALLY_PAID`, then the remainder → `PAID`, outstanding 0.
6. Checks that the payments list finds both payments by invoice number.
7. Checks that dashboard and finance revenue include the payments.

Cleanup:

- Deletes the test customer's activity rows, journal entries, payments, invoices and quotations, the test product (only if nothing else uses it) and the customer, in one transaction.
- Runs at the start (removing leftovers from earlier runs) and in `finally`.
- Refuses to clean up if a test journal entry falls inside a `CLOSED` accounting period, or if a test customer has orders.
- Numbering sequences are not rolled back, so each run uses up quotation, invoice and journal numbers.

### Hardening script

`scripts/test-company-hardening.ts` covers paths that look like images, links ending when an account changes, password changes ending sessions, and sign-in attempts not filling the database. It needs a running server, `ALLOW_TEST_WRITES=yes`, `CLI_COMPANY_SLUG=<owner>` and `EMAIL_OUTBOX_FILE=<file>`.

### Company creation script

`scripts/test-company-creation.ts` covers creating a company, invites, resets and who can open the Companies screen. It sends no real email. It needs a running server with `APP_ROOT_DOMAIN=localhost`, `DEFAULT_COMPANY_SLUG=<owner>` and `EMAIL_OUTBOX_FILE=<file>`, and the same file, `CLI_COMPANY_SLUG=<owner>` and `ALLOW_TEST_WRITES=yes` for the script.

### Company separation scripts

- `npx tsx scripts/test-company-host.ts` and `npx tsx scripts/check-company-isolation.ts` need no database.
- `scripts/test-company-isolation.ts` needs a running server with `APP_ROOT_DOMAIN=localhost`, and `ALLOW_TEST_WRITES=yes`. It creates two companies and removes them afterwards.
- Every other script that uses the database needs `CLI_COMPANY_SLUG=<slug>`.

### Task sharing script

`npx tsx scripts/test-task-sharing.ts` writes to the database and removes its data afterwards. It covers due reminders, moving tasks between customers, changing a project's customer, notifications, file keys, and employee access.

### Weekly task scripts

- `npx tsx scripts/test-week.ts` needs no database. It pins the Monday boundary in India time.
- `npx tsx scripts/test-weekly-tasks.ts` writes to the database and removes its data afterwards. It covers the board, counts and history for each role.

### Client access scripts

- `npx tsx scripts/test-client-redaction.ts` and `npx tsx scripts/test-login-hardening.ts` need no database.
- `scripts/test-client-access.ts` signs in over HTTP and checks what each role receives, including page payloads. It needs `npm run dev` running on the same database, a Neon branch, and `ALLOW_TEST_WRITES=yes`. It removes its data afterwards.

Run `npx tsx scripts/backfill-client-visibility.ts` once on a database that existed before task sharing, so clients keep seeing what they created.

### `scripts/test-project-timer.ts`

```bash
npx tsx scripts/test-project-timer.ts
```

What it checks:

1. Uses the **first `ADMIN` user** for steps 3–7 (creates one only if there are none). Make sure that admin has no running timer. Steps 9a–9h use throwaway employees.
2. Creates the customer "Acme Corp Design Client" and the projects "Brand Identity Redesign" and "Product Packaging Design".
3. Starting a timer moves the project to `IN_PROGRESS`.
4. A second start by the same user is rejected, on the same project or another one.
5. **Ownership:** a temporary second user (`EMPLOYEE`) can't pause or stop the first user's timer, and the timer keeps running. The temporary user is deleted.
6. Pause records ≥ 2 seconds; resume creates a new entry; stop leaves 2 entries totalling ≥ 4 seconds and status `IDLE`.
7. Pause/resume segments share one `sessionId`.
8. With throwaway employees:
   - a concurrent double start leaves exactly one running segment;
   - pause is idempotent, and only the owner can resume (an unassigned employee is refused);
   - another user's stop leaves this user's paused session alone;
   - resume and start replays with the same op id don't duplicate;
   - switching projects stops the first session with `SWITCH`;
   - an offline stop keeps its recorded time;
   - edits and deletes write `EDIT` then `DELETE` correction rows;
   - two employees run timers on one project at once; pause touches only the caller's; an employee can't stop the other's; an Admin can.
9. Checks the project statistics.

Cleanup:

- Deletes both projects and the customer at the end, **only when every step passes**.
- If a step fails, the test projects, their time entries and the customer stay behind; delete them by hand. Activity rows written during the run always remain, with their project and customer links set to null.

### `scripts/test-accounting-phase4.ts`

```bash
npx tsx scripts/test-accounting-phase4.ts   # throwaway database only
```

- First it **rewrites the `expense`, `invoice` and `journal` numbering sequences** to follow the highest existing numbers.
- Seeds the chart of accounts, then creates the customer "ABC Restaurant", three products, a quotation converted to an invoice (marked Sent), two payments, a vendor and an expense. It checks the journal entries and reports against them.
- Uses a fixed 2026 date range for its report assertions.
- Deletes nothing: every record it creates stays in the database and in the reports.

## Manual checks

Run the app (`npm run dev`) and sign in. Use an Admin and an Employee account.

### Authentication and permissions

- [ ] Signed out, open `/customers` → redirected to `/login?callbackUrl=/customers`; after signing in you land on `/customers`.
- [ ] As an Employee, the sidebar hides Finance & Accounts, Users and Settings, and `/settings`, `/users` and `/finance` redirect to `/dashboard`.
- [ ] As an Employee, try a delete you lack permission for (for example a customer) → the action is rejected.
- [ ] Deactivate a signed-in test user in another browser → within about a minute their next page load sends them to `/login`.

### Sales flow

- [ ] Create a quotation with several lines, discounts and GST rates; check that the totals match [BUSINESS-LOGIC.md](./BUSINESS-LOGIC.md#money-and-rounding).
- [ ] Mark it Sent → Accepted → Convert to Invoice; the invoice is `DRAFT` with the same totals and can't be edited.
- [ ] Mark the invoice Sent; record a partial payment, then the rest; the status becomes `PARTIALLY_PAID`, then `PAID`.
- [ ] Try to record more than the outstanding balance → rejected.

### Documents

- [ ] Invoice → **Print**: no sidebar or topbar; Terms & Conditions and Bank Details sit at the bottom of the page; nothing is clipped.
- [ ] Invoice with many lines → **Download PDF**: no row, totals block or terms block is cut across a page break.
- [ ] Quotation page → browser print (Ctrl+P) shows the same layout.

### Orders and projects

- [ ] New order → the total label shows "Inc GST x%" with the rate from Settings, and the total updates as lines change.
- [ ] Projects: start, pause, resume and stop a timer. As a second user, start your own timer on the same project → both appear on the Timer tab. As an Employee you get a Stop button only on your own; as an Admin, on each.
