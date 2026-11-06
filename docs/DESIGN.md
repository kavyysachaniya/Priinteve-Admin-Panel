# Design system — Refined light

The panel's look: a warm off-white page, white cards, near-black ink, one accent colour per company, hairline borders. One sans-serif family; hierarchy comes from size and weight. It should feel calm and precise, like a well-made business document.

Every value lives in `app/globals.css`. Components use the tokens, never raw colours, so a company's brand colour and both themes work everywhere.

## Themes

- **Light is the default** (`defaultTheme="light"` in `app/layout.tsx`); dark is available from the theme toggle, and a choice someone saved earlier is kept.
- **Brand colour:** `brandThemeCss()` (`lib/branding.ts`) replaces `--primary`, `--primary-foreground`, `--sidebar-primary`, `--sidebar-primary-foreground` and `--ring` with the company's colour, adjusted to stay readable (4.5:1) on white and on the dark background `#1c1b19`. Don't rename these tokens.
- **Documents** (quotation and invoice preview, print, PDF) are always white paper (`.document-page`).

## Colour tokens

| Token | Light | Dark | Use |
|---|---|---|---|
| `--background` | `#f8f7f4` | `#131416` | The page behind the cards |
| `--card` / `--sidebar` | `#ffffff` | `#1a1b1e` / `#16171a` | Cards, tables, sidebar, with a 1px border |
| `--muted` | `#f4f3ef` | `#1f2023` | Table headers, hover |
| `--secondary`, `--accent` / `surface-2` | `#eeece7` | `#232428` | Chips, secondary buttons, ghost hover |
| `surface-3` | `#e4e2dc` | `#2c2d32` | Hover on secondary |
| `--foreground` | `#16171a` | `#eeeeec` | Ink |
| `--muted-foreground` | `#63646a` | `#9d9ea4` | Secondary text |
| `--ink` / `--ink-foreground` | `#16171a` / `#f8f7f4` | `#0e0f10` / `#eeeeec` | The sign-in panel, in both themes |
| `--neutral` | `#45464b` | `#c8c9cd` | Nav links, ghost buttons |
| `--border` / `--input` | `#e6e4de` / `#d8d6cf` | `#2a2b2f` / `#36373c` | Hairlines / field borders |
| `--primary` | `#1f5c46` | `#7cc4a2` | Actions, active state, focus |
| `--success` / `--warning` / `--destructive` (with `--destructive-foreground`) | `#1f6b45` / `#9a5a0f` / `#b42318` | `#7cc4a2` / `#e3a95c` / `#f08a7e` | Status |
| `--chart-1…5` | green, blue, amber, red, violet | lighter versions | Charts; `chart-2` is the "info" badge colour |

Rules:

- **Borders, not shadows,** separate things: cards, tables and panels have a 1px `border` and 12px corners. Shadows only on menus, popovers and dialogs (`shadow-popover`) and a faint `shadow-xs` on buttons and fields.
- **The accent is for actions and state**, never for large areas. The sign-in panel is ink, so the colour stays on the sign-in button.
- **"Info" badges are blue**, so they don't look like success.
- **Thin, visible scrollbars,** so people can see when an area scrolls.

## Type

Geist (UI) and Geist Mono (document numbers, timers), loaded with `next/font` in `app/layout.tsx`. Tables and `[data-slot="money"]` use tabular numbers. `font-serif` still exists on some older pages, but it now resolves to Geist.

| Utility | Size / line | Use |
|---|---|---|
| `text-hero` | 40 / 1.1, 600 | Rare: large greetings |
| `text-page-title` | 26 / 1.2, 600 | `PageHeader` title, sign-in heading |
| `text-figure` | 24 / 1.2, 600, tabular | Headline amounts in `StatCard` and `StatStrip` |
| `text-section-title`, `text-card-title` | 15 / 1.4, 600 | Panel and card headings |
| `text-body` / `text-body-sm` | 14 / 13 | Body text |
| `text-label` | 13 | Stat labels |
| `text-caption` | 12 | Fine print |

These names are registered as font sizes in `cn()` (`lib/utils.ts`). Add any new `text-*` size there too, or `cn()` will treat it as a colour and drop it next to a colour class. Labels are sentence case. Amounts are never truncated; they wrap instead.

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
- **Table:** muted header row in 13px text, hairline rows, muted hover. Row delete icons stay grey until hovered.
- **Card:** white, 1px border, 12px corners.
- **Dialog / Alert dialog:** white, 12px corners, footer on paper with a top border; a soft dimmed backdrop.
- **Tooltip:** ink background, white text.

## Shell

- **Sidebar** (`components/layout/sidebar*.tsx`): white, 240px (68px collapsed). Areas: Clients, Work, Sales, Money, Admin, below Home (`lib/nav-config.tsx`). Each area opens and closes; the one holding the current page starts open. The active link has a muted background and its icon in the brand colour.
- **Top bar** (`topbar.tsx`): page name, search box that opens the **command bar** (Ctrl+K / ⌘K), "New" menu, theme, notifications, account. The command bar (`command-bar.tsx`) lists pages and quick actions the user may use, and searches customers, projects, quotations, invoices and orders through `/api/search` (permission-checked per module; clients are refused and don't see it).
- **Timer bar:** `ActiveTimerHeaderChip layout="bar"` along the bottom while your own timer runs. Stop opens the same dialog as before; the server still enforces timer ownership.
- **Sign-in and account pages** (`app/(auth)/layout.tsx` → `components/auth/auth-shell.tsx`): an ink panel with the company's logo, name and tagline (or a default line), and the form beside it. On phones the panel becomes a short band above the form, and its headline hides on short screens. Forms use `components/auth/auth-fields.tsx`, which sets 48px fields and buttons on phones and includes the show/hide password field.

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

- Use `StatStrip` for a row of key figures on Home and detail pages.
- Reuse `PageHeader`, `StatCard`, `EmptyState`, `StatusBadge`, `FormSection`/`Field`, `table-*` before writing new pieces.
- Use tokens (`bg-card`, `text-muted-foreground`, `bg-muted`), never hex values or palette colours like `emerald-500`, so the brand colour and both themes keep working.
- Check new colour pairs reach 4.5:1 for text (3:1 for large text and icons).
