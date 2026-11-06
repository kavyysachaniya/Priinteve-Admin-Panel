# Premium CRM redesign

## Context

The app works, but it looks like a generic admin template: a 28-link sidebar, stacks of same-weight cards, little hierarchy, and a fake search box. The goal is a premium CRM you can use yourselves and sell.

### Decisions made

| Topic | Decision |
|---|---|
| Visual style | **Warm & refined**: warm paper surfaces, ink text, one deep-green accent, hairline borders, serif page titles. Light by default with a matching dark mode. Chosen from a clickable mockup after a dark "Green Deck" trial was rejected. Details: `docs/DESIGN.md` |
| Scope | Every page redesigned, navigation regrouped, plus real CRM features: leads and sales pipeline, follow-ups, contact history |
| Branding | Each company's logo and main colour still apply on top |
| Commits | No co-author line |

### What "from scratch" means here

All 87 pages and their screens are rebuilt visually and structurally. **The services, Server Actions, permissions, money rules and company separation stay as they are.** Rewriting those would add risk with no visible benefit, and they already have tests.

## Stage 0: Finish the SaaS work first

The redesign builds on it, so it must be stable.

- Act on the pending independent review of Phases 5–7. Fix Critical and Important findings test-first.
- Run all test scripts and the build, then commit Phase 7.
- Report what's still open.

New branch `feat/premium-crm` from that commit.

## Stage 1: Design foundation

One place for every design decision, so later changes are easy.

- **Tokens** in `app/globals.css`: colours, surfaces, borders, type scale, spacing, radius, shadow, motion. Keep token names that `brandThemeCss()` overrides (`lib/branding.ts`).
- **Type:** one distinctive, highly readable family through `next/font` (no new package), with numbers that line up in tables.
- **Fix:** `app/globals.css` hides all scrollbars, which hurts usability. Restore subtle ones.
- **Restyle primitives** in `components/ui/*` (Radix preset stays): button, input, select, table, badge, dialog, tabs, dropdown.
- **Rebuild shared pieces** in `components/shared/*`, keeping their props where possible so pages move across cleanly: `PageHeader`, `StatCard`, `EmptyState`, `StatusBadge`, `table-*`, `Field`, `ActivityTimeline`.
- **Add page skeletons:** list page, detail page with side panel, form page, so all 87 pages share a few consistent layouts.
- **Write `docs/DESIGN.md`:** tokens, layouts, and how to build a new page.

## Stage 2: App shell and navigation

- **Grouped navigation**, about 6 areas instead of 28 links. Routes don't change, so links and the permission gates in `lib/nav-config.tsx` keep working:

| Area | Contains |
|---|---|
| Home | Personal daily view |
| Clients | Leads, pipeline, customers |
| Work | Projects, tasks, planner, calendar, timesheet, notes, production, deliveries |
| Sales | Products, quotations, orders, invoices, payments |
| Money | Overview, accounts, journal, tax, reports, expenses, vendors |
| Admin | Users, settings, companies, desktop app |

- **Command bar (Ctrl+K)** using the installed `cmdk`, replacing the fake search box in `components/layout/topbar.tsx`: search and quick actions, through a permission-checked `/api/search`. Blocked for clients at first.
- **Responsive shell** for phone and tablet.

## ✅ Checkpoint: you approve the look

Before rolling out, I'll show you these real pages, in light and dark, using screenshots:

1. Home
2. Customer list
3. Customer detail
4. A form
5. An invoice page

You approve or change them here. This is the cheapest point to change direction, and nothing else starts until you agree.

## Stage 3: CRM features

New data lives in `prisma/schema.prisma`, with `companyId` on every model, so company separation applies automatically (`docs/COMPANIES.md`).

- **Leads:** a lifecycle on the existing `Customer` (`LEAD`, `PROSPECT`, `CUSTOMER`, `LOST`) rather than a second contact list, so a lead becomes a customer without copying data. Existing customers become `CUSTOMER`.
- **Pipeline:** a `Deal` model (customer, title, value in paise, stage, owner, expected close date, lost reason, optional quotation link) with a drag-and-drop board, reusing the installed `@dnd-kit`. Fixed stages first: New, Qualified, Proposal, Negotiation, Won, Lost.
- **Follow-ups:** tasks linked to a customer, reusing `Task`, its reminders and `lib/services/notifications.ts`, so there's no parallel system.
- **Contact history:** an `Interaction` model (call, meeting, email, WhatsApp, note) shown in one customer timeline with quotations, invoices, tasks and activity.
- **Rules:**
  - Permissions `leads:*`, `deals:*`, `interactions:*` for Admin and Employee, never Client.
  - Totals use `lib/money.ts`.
  - Winning a deal creates no accounting entries. Only invoices and payments do, as now.
- **Home:** today's follow-ups, deals needing attention, overdue money, and this week's completed tasks, respecting existing permissions.
- **Layering as usual:** `lib/services/*`, `lib/actions/*`, `lib/validations/*`.

## Stage 4: Roll out to every page

One PR per group, in this order:

| Group | Pages |
|---|---|
| Sign-in | Login, forgot password, invite, reset, setup wizard |
| Clients | Customers, leads, pipeline |
| Sales | Products, quotations, orders, invoices, payments |
| Work | Projects, tasks, weekly history, planner, calendar, timesheet, timer, notes |
| Operations | Production, deliveries |
| Money | Finance, accounts, journal, ledger, periods, tax, reports, expenses, vendors |
| Admin | Users, settings, companies, account, desktop app |
| Client view | Client dashboard, project and task pages, redesigned as a portal |

**Must not change:**
- Quotation and invoice layout rules in `docs/DOCUMENTS.md`. Documents get refined typography, but the block order and `data-pdf-anchor-bottom` stay, so print and PDF keep working.
- Server to Client prop rules, and `force-dynamic` on pages.
- What clients can see: `lib/auth/client-redaction.ts` and `lib/auth/task-sharing.ts`.

## Assumptions to confirm

- Pipeline stages are fixed at first, with per-company custom stages as later work.
- Leads keep the current required phone number.
- WhatsApp and email entries are logged by hand. There's no live inbox or WhatsApp integration.
- The `Companion` sidebar item moves under Admin as "Desktop app".

## Known risks

- **Size:** this is the largest piece of work so far, so it's staged with a checkpoint and one PR per group.
- **Copy changes break tests:** several scripts check exact page text, such as "Welcome to Your Project Portal". They'll be updated along with each page.
- **Speed:** each query costs extra round trips (`docs/COMPANIES.md`), so the Home page must avoid running many queries one after another. Run them in parallel, and test with the app and database close together.
- **Live deployment:** nothing here is deployed yet. If the live Vercel site uses this database, it can't add records until the SaaS work is deployed.

## Verification

- **Every PR:** `npx tsc --noEmit`, `npx eslint <changed files>`, `npm run build`, and every script in `docs/TESTING.md` that touches the group.
- **New CRM tests:**
  - `scripts/test-crm.ts`: lead lifecycle, deals, paise totals, follow-ups, contact history.
  - Permission checks: clients are refused everything.
  - Added to `scripts/test-company-isolation.ts`: deals and interactions stay inside a company.
- **Browser check:** extend the headless script to visit all 87 pages as Admin, Employee and Client. It records page errors and takes screenshots at desktop and phone widths, in light and dark. I look at the screenshots rather than relying on text checks.
- **Branding:** check one very light and one very dark company colour for readability.
- **Documents:** download and open a real PDF for a quotation and an invoice, then check page breaks.
- **Accessibility:** keyboard navigation, visible focus, and contrast checks on the new tokens.

## After approval

1. Stage 0.
2. Save this as `docs/superpowers/specs/2026-11-06-premium-crm-design.md`.
3. Stages 1–2, then stop at the checkpoint with screenshots for you.
