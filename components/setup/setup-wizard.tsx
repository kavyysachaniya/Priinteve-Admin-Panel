"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CompanySettingsForm } from "@/components/settings/company-settings-form";
import { completeSetupAction } from "@/lib/actions/branding";
import type { CompanySettingsFormValues } from "@/lib/validations/settings";

const STEPS = ["Company, tax and bank", "Branding and letterhead"] as const;

/**
 * Two steps reusing the Settings forms, so setup and Settings can't drift apart. Continuing saves
 * the first step, so details can't be lost by moving on.
 */
export function SetupWizard({ companyDefaults, brandingStep }: { companyDefaults: CompanySettingsFormValues; brandingStep: React.ReactNode }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [pending, startTransition] = useTransition();

  function finish() {
    startTransition(async () => {
      const result = await completeSetupAction();
      if (!result.success) {
        toast.error(result.message);
        return;
      }
      toast.success("Your company is set up");
      router.push("/dashboard");
    });
  }

  return (
    <div className="space-y-6">
      <ol className="flex flex-wrap gap-2 text-xs">
        {STEPS.map((label, i) => (
          <li key={label} aria-current={i === step ? "step" : undefined} className={`rounded-full border px-3 py-1 font-medium ${i === step ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
            {i + 1}. {label}
          </li>
        ))}
      </ol>

      <div className={step === 0 ? "" : "hidden"}>
        <CompanySettingsForm defaultValues={companyDefaults} saveLabel="Save and continue" onSaved={() => setStep(1)} />
      </div>
      <div className={step === 1 ? "" : "hidden"}>{brandingStep}</div>

      {step === 1 && (
        <div className="flex justify-between border-t pt-4">
          <Button type="button" variant="outline" onClick={() => setStep(0)}>
            Back
          </Button>
          <Button type="button" disabled={pending} onClick={finish}>
            {pending ? "Finishing…" : "Finish setup"}
          </Button>
        </div>
      )}
    </div>
  );
}
