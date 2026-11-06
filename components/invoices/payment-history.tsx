import { Wallet } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PaymentMethodBadge } from "@/components/shared/status-badge";
import { formatCurrency } from "@/lib/money";
import { formatDate } from "@/lib/format";
import type { Payment } from "@prisma/client";

/** A list rather than a table: this sits in the invoice page's narrow side column. */
export function PaymentHistory({ payments }: { payments: Payment[] }) {
  if (payments.length === 0) {
    return <EmptyState icon={Wallet} title="No payments recorded" description="Payments made against this invoice will show up here." />;
  }

  return (
    <ul className="divide-y">
      {payments.map((p) => (
        <li key={p.id} className="py-3 first:pt-0 last:pb-0">
          <div className="flex items-center justify-between gap-3">
            <span data-slot="money" className="text-sm font-semibold tabular-nums">{formatCurrency(p.amountPaise)}</span>
            <PaymentMethodBadge method={p.method} />
          </div>
          <p className="mt-0.5 text-caption text-muted-foreground">
            {formatDate(p.paymentDate)}
            {p.referenceNumber && ` · Ref ${p.referenceNumber}`}
          </p>
        </li>
      ))}
    </ul>
  );
}
