import { Separator } from "@/components/ui/separator";
import { PageHeader } from "@/components/shared/page-header";
import { CompanySettingsForm } from "@/components/settings/company-settings-form";
import { NumberingForm } from "@/components/settings/numbering-form";
import { getCompanySettingsForEditing } from "@/lib/services/settings";
import { getNumberingSequences } from "@/lib/services/numbering";
import { getBrandAssetUrls } from "@/lib/services/branding";
import { BrandingForm } from "@/components/settings/branding-form";
import { companySettingsToFormValues } from "@/lib/validations/settings";

import { requirePermission } from "@/lib/auth/session";
import { redirect } from "next/navigation";

export const metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

function pad(n: number, width: number) {
  return String(n).padStart(width, "0");
}

export default async function SettingsPage() {
  try {
    await requirePermission("settings:view");
  } catch {
    redirect("/dashboard");
  }

  const [settings, sequences, assets] = await Promise.all([getCompanySettingsForEditing(), getNumberingSequences(), getBrandAssetUrls()]);
  const quotationSeq = sequences.find((s) => s.key === "quotation")!;
  const invoiceSeq = sequences.find((s) => s.key === "invoice")!;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Settings" description="Company details, banking, and document defaults used across the app." />

      <CompanySettingsForm defaultValues={companySettingsToFormValues(settings)} />

      <Separator className="my-8" />

      <BrandingForm assets={assets} brandColor={settings.brandColor} letterheadTopMm={settings.letterheadTopMm} letterheadBottomMm={settings.letterheadBottomMm}
        invoiceLetterheadTopMm={settings.invoiceLetterheadTopMm}
        invoiceLetterheadBottomMm={settings.invoiceLetterheadBottomMm}
      />

      <Separator className="my-8" />

      <NumberingForm
        defaultValues={{ quotationPrefix: quotationSeq.prefix, invoicePrefix: invoiceSeq.prefix }}
        nextQuotationNumber={`${quotationSeq.prefix}-${quotationSeq.year}-${pad(quotationSeq.nextNumber, quotationSeq.padding)}`}
        nextInvoiceNumber={`${invoiceSeq.prefix}-${invoiceSeq.year}-${pad(invoiceSeq.nextNumber, invoiceSeq.padding)}`}
      />
    </div>
  );
}
