import { cn } from "@/lib/utils";

/*
 * The three page shapes every module uses (docs/DESIGN.md). They only lay out their slots, so
 * they work in Server and Client Components alike. Put a PageHeader in `header`.
 */

/** A list: header, then an optional row of stat cards, the toolbar, and the table. */
export function ListPage({
  header,
  stats,
  toolbar,
  children,
  className,
}: {
  header: React.ReactNode;
  stats?: React.ReactNode;
  toolbar?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col", className)}>
      {header}
      {stats && <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">{stats}</div>}
      {toolbar && <div className="mb-4">{toolbar}</div>}
      <div className="overflow-hidden rounded-xl border bg-card">{children}</div>
    </div>
  );
}

/** A record: main column with a side panel that moves below it on narrow screens. */
export function DetailPage({
  header,
  aside,
  children,
  className,
}: {
  header: React.ReactNode;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col", className)}>
      {header}
      <div className={cn("grid gap-6", aside && "lg:grid-cols-[minmax(0,1fr)_320px]")}>
        <div className="flex min-w-0 flex-col gap-6">{children}</div>
        {aside && <aside className="flex min-w-0 flex-col gap-6">{aside}</aside>}
      </div>
    </div>
  );
}

/** A form: one readable column of FormSection blocks, with the actions at the end. */
export function FormPage({
  header,
  children,
  className,
}: {
  header: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mx-auto flex w-full max-w-3xl flex-col", className)}>
      {header}
      <div className="flex flex-col gap-6">{children}</div>
    </div>
  );
}
