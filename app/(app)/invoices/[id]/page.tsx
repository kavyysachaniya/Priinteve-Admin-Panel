export const dynamic = "force-dynamic";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRightLeft } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { InvoiceStatusBadge } from "@/components/shared/status-badge";
import { InvoiceActions } from "@/components/invoices/invoice-actions";
import { PaymentHistory } from "@/components/invoices/payment-history";
import { DocumentPreview } from "@/components/documents/document-preview";
import { formatCurrency } from "@/lib/money";
import { StatStrip } from "@/components/shared/stat-strip";
import { ActivityTimeline } from "@/components/shared/activity-timeline";
import { getInvoiceDetail } from "@/lib/services/invoices";
import { getCompanySettings } from "@/lib/services/settings";
import { getBrandAssetUrls } from "@/lib/services/branding";
import type { DocumentPreviewData } from "@/lib/types/document";

export const metadata = { title: "Invoice" };

export default async function InvoiceDetailPage({ params }: PageProps<"/invoices/[id]">) {
  const { id } = await params;
  const [invoice, company] = await Promise.all([getInvoiceDetail(id), getCompanySettings()]);
  if (!invoice) notFound();

  // An invoice-only letterhead, if uploaded, replaces the main one on invoices.
  const assets = await getBrandAssetUrls();
  const branding = assets.invoiceLetterhead
    ? {
        assets: { ...assets, letterhead: assets.invoiceLetterhead },
        company: { ...company, letterheadTopMm: company.invoiceLetterheadTopMm, letterheadBottomMm: company.invoiceLetterheadBottomMm },
      }
    : { assets, company };

  const outstandingPaise = invoice.totalPaise - invoice.amountPaidPaise;
  const isEditable = !invoice.sourceQuotationId && invoice.amountPaidPaise === 0 && invoice.status !== "CANCELLED";

  const doc: DocumentPreviewData = {
    kind: "Invoice",
    number: invoice.number,
    dateLabel: "Invoice Date",
    date: invoice.invoiceDate,
    secondaryDateLabel: "Due Date",
    secondaryDate: invoice.dueDate,
    customer: invoice.customer,
    items: invoice.items,
    subtotalPaise: invoice.subtotalPaise,
    discountPaise: invoice.discountPaise,
    taxPaise: invoice.taxPaise,
    shippingPaise: invoice.shippingPaise,
    totalPaise: invoice.totalPaise,
    notes: invoice.notes,
    terms: invoice.terms,
    company: branding.company,
    assets: branding.assets,
    amountPaidPaise: invoice.amountPaidPaise,
  };

  return (
    <div>
      <div className="print-hide">
        <PageHeader
          backHref="/invoices"
          title={
            <span className="flex items-center gap-2.5">
              {invoice.number}
              <InvoiceStatusBadge status={invoice.effectiveStatus} />
            </span>
          }
          description={
            invoice.sourceQuotation && (
              <Link href={`/quotations/${invoice.sourceQuotation.id}`} className="inline-flex items-center gap-1 text-primary hover:underline">
                <ArrowRightLeft className="size-3.5" /> Generated from quotation {invoice.sourceQuotation.number}
              </Link>
            )
          }
          actions={
            <InvoiceActions
              id={invoice.id}
              number={invoice.number}
              status={invoice.status}
              effectiveStatus={invoice.effectiveStatus}
              isEditable={isEditable}
              outstandingPaise={outstandingPaise}
              doc={doc}
            />
          }
        />
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,210mm)_minmax(0,1fr)] print:block">
        <div className="min-w-0 overflow-x-auto">
          <DocumentPreview doc={doc} />
        </div>

        <aside className="print-hide space-y-4">
          <StatStrip
            className="lg:grid lg:grid-cols-1 lg:divide-x-0 lg:divide-y"
            stats={[
              { label: "Outstanding", value: formatCurrency(outstandingPaise), tone: outstandingPaise > 0 ? "bad" : "good", hint: outstandingPaise > 0 ? "To collect" : "Paid in full" },
              { label: "Paid", value: formatCurrency(invoice.amountPaidPaise), hint: `of ${formatCurrency(invoice.totalPaise)}` },
            ]}
          />
          <section className="rounded-xl border bg-card p-5">
            <h2 className="mb-3 text-section-title">Payments</h2>
            <PaymentHistory payments={invoice.payments} />
          </section>
          <section className="rounded-xl border bg-card p-5">
            <h2 className="mb-3 text-section-title">Activity</h2>
            <ActivityTimeline items={invoice.activityLogs} />
          </section>
        </aside>
      </div>
    </div>
  );
}
