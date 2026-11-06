"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { resendCompanyInviteAction, setCompanySuspendedAction } from "@/lib/actions/companies";

export function CompanyRowActions({
  companyId,
  companyName,
  suspended,
  invitePending,
}: {
  companyId: string;
  companyName: string;
  suspended: boolean;
  invitePending: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function resend() {
    startTransition(async () => {
      const result = await resendCompanyInviteAction(companyId);
      if (result.success) toast.success(result.message);
      else toast.error(result.message);
    });
  }

  function reactivate() {
    startTransition(async () => {
      const result = await setCompanySuspendedAction(companyId, false);
      if (result.success) {
        toast.success(result.message);
        router.refresh();
      } else toast.error(result.message);
    });
  }

  return (
    <div className="flex justify-end gap-2">
      {invitePending && !suspended && (
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={resend}>
          Resend invite
        </Button>
      )}
      {suspended ? (
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={reactivate}>
          Reactivate
        </Button>
      ) : (
        <ConfirmDialog
          trigger={
            <Button type="button" size="sm" variant="outline">
              Suspend
            </Button>
          }
          title={`Suspend ${companyName}?`}
          description="Nobody at this company, including its clients, can use the app until you reactivate it. Its data is kept."
          confirmLabel="Suspend"
          onConfirm={() => setCompanySuspendedAction(companyId, true)}
        />
      )}
    </div>
  );
}
