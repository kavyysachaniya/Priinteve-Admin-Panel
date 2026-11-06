import { DocumentHeader } from "@/components/documents/document-header";
import { CompanyDetails } from "@/components/documents/company-details";
import { CustomerDetails } from "@/components/documents/customer-details";
import { DocumentItemsTable } from "@/components/documents/document-items-table";
import { DocumentTotals } from "@/components/documents/document-totals";
import { TermsSection } from "@/components/documents/terms-section";
import { DocumentFooter } from "@/components/documents/document-footer";
import { DocumentSignature } from "@/components/documents/document-signature";
import { DocumentPageBreaks } from "@/components/documents/document-page-breaks";
import type { DocumentPreviewData } from "@/lib/types/document";

/**
 * Shared A4 letterhead-style document used for both quotation and invoice
 * previews. Renders identically on screen and in print/PDF output — only the
 * data fed in differs between the two document types.
 */
export function DocumentPreview({ doc }: { doc: DocumentPreviewData }) {
  const letterhead = doc.assets.letterhead;
  if (letterhead) {
    const { letterheadTopMm: top, letterheadBottomMm: bottom } = doc.company;
    return (
      <div
        id="document-preview-container"
        data-letterhead-url={letterhead}
        data-letterhead-top={top}
        data-letterhead-bottom={bottom}
        className="document-page document-letterhead rounded-sm border font-sans text-gray-900 shadow-sm print:rounded-none print:border-0"
        style={{ backgroundImage: `url("${letterhead}")` }}
      >
        <style>{"@media print { @page { size: A4; margin: 0; } }"}</style>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={letterhead} alt="" aria-hidden="true" className="letterhead-print-image" />
        <DocumentPageBreaks topMm={top} bottomMm={bottom} />
        {/* A table because its head and foot repeat on every printed page, keeping the margins clear. */}
        <table role="presentation" className="letterhead-sheet">
          <thead><tr><td style={{ height: `${top}mm` }} /></tr></thead>
          <tfoot><tr><td style={{ height: `${bottom}mm` }} /></tr></tfoot>
          <tbody>
            <tr>
              <td>
                {/* 6mm short of the space available, so print rounding never spills a blank page. */}
                <div data-pdf-content className="flex flex-col px-10" style={{ minHeight: `${297 - top - bottom - 6}mm` }}>
                  <DocumentHeader doc={doc} leading={<CustomerDetails customer={doc.customer} />} />
                  <DocumentBody doc={doc} />
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div id="document-preview-container" className="document-page flex flex-col rounded-sm border p-10 print:rounded-none print:border-0 bg-white text-gray-900 font-sans shadow-sm">
      <DocumentHeader doc={doc} />

      <div className="grid grid-cols-2 gap-6 py-6">
        <CompanyDetails company={doc.company} />
        <CustomerDetails customer={doc.customer} />
      </div>

      <DocumentBody doc={doc} />
    </div>
  );
}

/** Items, then the bottom block. A fragment, so these stay direct children for the PDF page breaks. */
function DocumentBody({ doc }: { doc: DocumentPreviewData }) {
  return (
    <>
      <DocumentItemsTable items={doc.items} />

      {/* Pinned to the bottom of the page: totals, then payment conditions / notes / terms, then the footer. On longer documents it simply follows the items. */}
      <div data-pdf-anchor-bottom className="mt-auto">
        <div className="prevent-break py-6">
          <DocumentTotals
            subtotalPaise={doc.subtotalPaise}
            discountPaise={doc.discountPaise}
            taxPaise={doc.taxPaise}
            shippingPaise={doc.shippingPaise}
            totalPaise={doc.totalPaise}
            amountPaidPaise={doc.amountPaidPaise}
          />
        </div>
        <TermsSection notes={doc.notes} terms={doc.terms} paymentTerms={doc.paymentTerms} />
        <DocumentSignature doc={doc} />
        <DocumentFooter company={doc.company} />
      </div>
    </>
  );
}
