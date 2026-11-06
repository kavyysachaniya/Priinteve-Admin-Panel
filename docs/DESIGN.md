# Design system — Warm & refined

The panel's look: warm paper surfaces, ink text, one deep-green accent, hairline borders, generous spacing. A serif for page titles and headline amounts; a clean sans for everything else. It should feel calm and precise, like a well-made business document.

Every value lives in `app/globals.css`. Components use the tokens, never raw colours, so a company's brand colour and both themes work everywhere.

## Themes

- **Light is the default** (`defaultTheme="light"` in `app/layout.tsx`); dark is available from the theme toggle, and a choice someone saved earlier is kept.
- **Brand colour:** `brandThemeCss()` (`lib/branding.ts`) replaces `--primary`, `--primary-foreground`, `--sidebar-primary`, `--sidebar-primary-foreground` and `--ring` with the company's colour, adjusted to stay visible (3:1) on white and on the dark background `#1c1b19`. Don't rename these tokens.
- **Documents** (quotation and invoice preview, print, PDF) are always white paper (`.document-page`).

## Colour tokens

| Token | Light | Dark | Use |
|---|---|---|---|
| `--background` | `#ffffff` | `#1c1b19` | Main content area, dialogs |
| `surface-0` / `--sidebar` / `--muted` | `#f7f5f0` | `#141412` / `#23221f` | Paper: sidebar, sign-in, table headers, hover |
| `--card` | `#ffffff` | `#1c1b19` | Cards, with a 1px border |
| `--secondary`, `--accent` / `surface-2` | `#efece5` | `#2c2a26` | Chips, secondary buttons, ghost hover |
| `surface-3` | `#e7e3da` | `#2c2a26` | Hover on secondary |
| `--foreground` | `#1b1a17` | `#f2efe8` | Ink |
| `--muted-foreground` | `#6b675e` | `#a39e93` | Secondary text |
| `--neutral` | `#4a4740` | `#d2cdc2` | Nav links, ghost buttons |
| `--border` / `--input` | `#e4e0d7` / `#d6d1c5` | `#2c2a26` / `#3a3732` | Hairlines / field borders |
| `--primary` | `#1f5c46` | `#7cc4a2` | Actions, active state, focus |
| `--success` / `--warning` / `--destructive` | `#1f6b45` / `#9a5a0f` / `#b42318` | `#7cc4a2` / `#e3a95c` / `#f08a7e` | Status |
| `--chart-1…5` | green, blue, amber, red, violet | lighter versions | Charts; `chart-2` is the "info" badge colour |

Rules:

- **Borders, not shadows,** separate things: cards, tables and panels have a 1px `border` and 12px corners. Shadows only on menus, popovers and dialogs (`shadow-popover`) and a faint `shadow-xs` on buttons and fields.
- **Green is for actions and state**, never for large areas (the sign-in brand panel is the one exception).
- **"Info" badges are blue**, so they don't look like success.
- **No vertical scrollbars.** Areas still scroll; wide tables keep a thin horizontal bar (Chrome, Edge, Safari).

## Type

Geist (UI), Newsreader (serif), Geist Mono (document numbers, timers), loaded with `next/font` in `app/layout.tsx`. Tables and `[data-slot="money"]` use tabular numbers.

| Utility | Size / line | Use |
|---|---|---|
| `text-hero` | serif 48 / 1.1 | Rare: large greetings |
| `text-page-title` | serif 34 / 1.15 | `PageHeader` title (28px on phones), sign-in heading |
| `text-figure` | serif 30 / 1.15, tabular | Headline amounts in `StatCard` and summaries |
| `text-section-title`, `text-card-title` | 15 / 1.4, 600 | Panel and card headings |
| `text-body` / `text-body-sm` | 14 / 13 | Body text |
| `text-label` | 13, muted | Stat labels |
| `text-caption` | 12 | Fine print |

Use the serif only for titles and headline figures. Labels are sentence case; the only uppercase text is the sidebar group names.

## Shape, space, motion

- **Radius:** 5px checkboxes, 6px small buttons and nav items, 8px buttons and fields, 12px cards, dialogs and tables, full pills for badges.
- **Sizes:** buttons and fields 36px (`sm` 32px, `lg` 40px); table rows 48px.
- **Spacing:** 4px base. Cards pad 20–24px; 32px between page sections; 16px between related groups.
- **Width:** content up to 1280px; the task board uses the full width.
- **Motion:** 150ms, `ease-(--ease-refined)`. No scaling effects. `prefers-reduced-motion` turns transitions off.

## Components

Primitives in `components/ui/*` (Radix shadcn preset):

- **Button:** `default` solid green; `outline` white with a field border; `secondary` paper; `ghost` text only; `destructive` tinted red.
- **Input / Select / Textarea:** white, 1px `--input` border, green border and soft ring on focus.
- **Tabs:** a segmented control on paper; the active tab is white.
- **Table:** paper header row in 13px muted text, hairline rows, paper hover.
- **Card:** white, 1px border, 12px corners.
- **Dialog / Alert dialog:** white, 12px corners, footer on paper with a top border; a soft dimmed backdrop.
- **Tooltip:** ink background, white text.

## Shell

- **Sidebar** (`components/layout/sidebar*.tsx`): paper, 240px (68px collapsed). Groups: Home, Clients, Work, Sales, Money, Admin (`lib/nav-config.tsx`). The active link is a white tab with its icon in the brand colour.
- **Top bar** (`topbar.tsx`): page name, search box that opens the **command bar** (Ctrl+K / ⌘K), "New" menu, theme, notifications, account. The command bar (`command-bar.tsx`) lists pages and quick actions the user may use, and searches customers, projects, quotations, invoices and orders through `/api/search` (permission-checked per module; clients are refused and don't see it).
- **Timer bar:** `ActiveTimerHeaderChip layout="bar"` along the bottom while your own timer runs. Stop opens the same dialog as before; the server still enforces timer ownership.
- **Sign-in and account pages** (`app/(auth)/layout.tsx` → `components/auth/auth-shell.tsx`): a brand panel in the company colour with its name and tagline, and the form on paper. On phones the panel becomes a header.

## Building a page

Use the layouts in `components/shared/page-layouts.tsx` with a `PageHeader`:

```tsx
<ListPage
  header={<PageHeader title="Customers" description="128 customers and leads." actions={<Button asChild><Link href="/customers/new">New customer</Link></Button>} />}
  stats={<><StatCard label="Outstanding" value="₹1,84,300" />…</>}
  toolbar={<TableToolbar … />}
>
  <Table>…</Table>
</ListPage>

<DetailPage header={<PageHeader title={customer.name} backHref="/customers" />} aside={<Card>…</Card>}>
  <Card>…</Card>
</DetailPage>

<FormPage header={<PageHeader title="New customer" backHref="/customers" />}>
  <FormSection title="Contact">…</FormSection>
</FormPage>
```

- Reuse `PageHeader`, `StatCard`, `EmptyState`, `StatusBadge`, `FormSection`/`Field`, `table-*` before writing new pieces.
- Use tokens (`bg-card`, `text-muted-foreground`, `bg-muted`), never hex values or palette colours like `emerald-500`, so the brand colour and both themes keep working.
- Check new colour pairs reach 4.5:1 for text (3:1 for large text and icons).
