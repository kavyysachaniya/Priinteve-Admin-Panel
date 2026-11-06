export const dynamic = "force-dynamic";
import { PageHeader } from "@/components/shared/page-header";
import { VendorForm } from "@/components/vendors/vendor-form";

export const metadata = { title: "New Vendor" };

export default async function NewVendorPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Add Supplier / Vendor" backHref="/vendors" />
      <div className="rounded-xl border bg-card p-6 shadow-xs">
        <VendorForm />
      </div>
    </div>
  );
}

