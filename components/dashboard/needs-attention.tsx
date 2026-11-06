import Link from "next/link";
import { CheckCircle2, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AttentionItem } from "@/lib/services/dashboard";

export interface TodayTask {
  id: string;
  title: string;
  customer?: { name: string } | null;
}

/** One list of what needs doing, most urgent first, so Home answers "what now?" at a glance. */
export function NeedsAttention({
  overdueInvoices = [],
  pendingQuotations = [],
  unpaidInvoices = [],
  todayTasks = [],
}: {
  overdueInvoices?: AttentionItem[];
  pendingQuotations?: AttentionItem[];
  unpaidInvoices?: AttentionItem[];
  todayTasks?: TodayTask[];
}) {
  const rows = [
    ...overdueInvoices.map((item) => ({ ...item, kind: "Overdue", dot: "bg-destructive" })),
    ...todayTasks.map((task) => ({
      id: task.id,
      title: task.title,
      subtitle: task.customer?.name ?? "Due today",
      href: `/tasks/${task.id}`,
      kind: "Task",
      dot: "bg-primary",
    })),
    ...pendingQuotations.map((item) => ({ ...item, kind: "Quotation", dot: "bg-warning" })),
    ...unpaidInvoices.map((item) => ({ ...item, kind: "Unpaid", dot: "bg-muted-foreground" })),
  ].slice(0, 10);

  return (
    <section className="rounded-xl border bg-card">
      <h2 className="border-b px-5 py-3.5 text-section-title">Needs you today</h2>
      {rows.length === 0 ? (
        <div className="flex flex-col items-center px-5 py-12 text-center">
          <CheckCircle2 className="mb-2 size-5 text-success" strokeWidth={1.75} aria-hidden="true" />
          <p className="text-sm font-medium">You&apos;re all caught up</p>
          <p className="mt-0.5 text-sm text-muted-foreground">Overdue invoices and today&apos;s tasks will appear here.</p>
        </div>
      ) : (
        <ul className="divide-y">
          {rows.map((row) => (
            <li key={`${row.kind}-${row.id}`}>
              <Link href={row.href} className="group flex items-center gap-3 px-5 py-3 transition-colors hover:bg-muted">
                <span className={cn("size-2 shrink-0 rounded-full", row.dot)} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{row.title}</span>
                  <span className="block truncate text-caption text-muted-foreground">{row.subtitle}</span>
                </span>
                <span className="hidden shrink-0 text-caption text-muted-foreground sm:block">{row.kind}</span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground/50 group-hover:text-foreground" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
