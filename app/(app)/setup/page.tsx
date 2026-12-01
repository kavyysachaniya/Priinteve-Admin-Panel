export const dynamic = "force-dynamic";

import type { Customer } from "@prisma/client";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { BrandingForm } from "@/components/settings/branding-form";
import { DocumentPreview } from "@/components/documents/document-preview";
import { SetupWizard } from "@/components/setup/setup-wizard";
import { checkPermission } from "@/lib/auth/session";
import { getCompanySettingsForEditing } from "@/lib/services/settings";
import { getBrandAssetUrls } from "@/lib/services/branding";
import { companySettingsToFormValues } from "@/lib/validations/settings";
import type { DocumentPreviewData } from "@/lib/types/document";

export const metadata = { title: "Set up your company" };

export default async function SetupPage() {
  if (!(await checkPermission("settings:edit"))) redirect("/dashboard");
  const [company, assets] = await Promise.all([getCompanySettingsForEditing(), getBrandAssetUrls()]);

  const sample: DocumentPreviewData = {
    kind: "Invoice",
    number: "SAMPLE-0001",
    dateLabel: "Invoice Date",
    date: new Date(),
    customer: { name: "Sample Customer", phone: "9000000000", billingAddress: "12 Example Road, Mumbai" } as Customer,
    items: [{ name: "Sample item", description: "How a line will look", quantity: 2, ratePaise: 150000, discountPercent: 0, gstRate: 18, amountPaise: 300000 }],
    subtotalPaise: 300000,
    discountPaise: 0,
    taxPaise: 54000,
    shippingPaise: 0,
    totalPaise: 354000,
    notes: null,
    terms: company.invoiceTerms,
    company,
    assets,
  };

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Set up your company" description="Add your details and letterhead. You can change all of this later in Settings." />
      <SetupWizard
        companyDefaults={companySettingsToFormValues(company)}
        brandingStep={
          <div className="space-y-6">
            <BrandingForm assets={assets} brandColor={company.brandColor} letterheadTopMm={company.letterheadTopMm} letterheadBottomMm={company.letterheadBottomMm} invoiceLetterheadTopMm={company.invoiceLetterheadTopMm} invoiceLetterheadBottomMm={company.invoiceLetterheadBottomMm} />
            <div>
              <p className="mb-2 text-sm font-medium">Letterhead preview</p>
              <div className="overflow-x-auto">
                <DocumentPreview doc={sample} />
              </div>
            </div>
          </div>
        }
      />
    </div>
  );
}
