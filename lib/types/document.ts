import type { CompanySettings, Customer } from "@prisma/client";

export interface DocumentPreviewItem {
  name: string;
  description: string | null;
  quantity: number;
  ratePaise: number;
  discountPercent: number;
  gstRate: number;
  amountPaise: number;
}

export interface DocumentPreviewData {
  kind: "Quotation" | "Invoice" | "Order";
  number: string;
  dateLabel: string;
  date: Date;
  secondaryDateLabel?: string;
  secondaryDate?: Date | null;
  customer: Customer;
  items: DocumentPreviewItem[];
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  shippingPaise: number;
  totalPaise: number;
  notes: string | null;
  terms: string | null;
  /** Quotation-only payment conditions (e.g. advance and balance). */
  paymentTerms?: string | null;
  company: CompanySettings;
  /** Image URLs from getBrandAssetUrls(). */
  assets: Record<"logo" | "favicon" | "signature" | "stamp", string | null>;
  /** Invoice-only payment context. */
  amountPaidPaise?: number;
}
