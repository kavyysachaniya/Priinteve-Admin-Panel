import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  eyebrow,
  description,
  backHref,
  actions,
  className,
}: {
  title: React.ReactNode;
  /** A short line above the title, such as the date. */
  eyebrow?: React.ReactNode;
  description?: React.ReactNode;
  backHref?: string;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-8 flex flex-wrap items-end justify-between gap-4", className)}>
      <div className="min-w-0">
        {backHref && (
          <Link
            href={backHref}
            className="mb-2.5 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            <ChevronLeft className="size-3.5" /> Back
          </Link>
        )}
        {eyebrow && <p className="mb-1.5 text-sm text-muted-foreground">{eyebrow}</p>}
        <h1 className="truncate font-serif text-[1.75rem] leading-tight font-normal tracking-[-0.015em] sm:text-page-title">{title}</h1>
        {description && (
          <p className="mt-1.5 text-body text-muted-foreground">{description}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
