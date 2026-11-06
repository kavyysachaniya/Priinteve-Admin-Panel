"use server";

import { revalidatePath } from "next/cache";
import { requirePlatformOwner } from "@/lib/auth/session";
import { flattenZodError, friendlyError, type FormActionResult } from "@/lib/actions/utils";
import { logActivity } from "@/lib/services/activity";
import { createCompany, resendCompanyInvite, setCompanyStatus } from "@/lib/services/platform/companies";
import { companyFormSchema, companyIdSchema, type CompanyFormValues } from "@/lib/validations/company";

export async function createCompanyAction(values: CompanyFormValues): Promise<FormActionResult> {
  const user = await requirePlatformOwner();
  const parsed = companyFormSchema.safeParse(values);
  if (!parsed.success) {
    return { success: false, message: "Please fix the highlighted fields.", fieldErrors: flattenZodError(parsed.error) };
  }
  try {
    const company = await createCompany(parsed.data);
    await logActivity({ type: "company.created", message: `Company "${company.name}" created`, entityType: "company", entityId: company.id, userId: user.id });
    revalidatePath("/companies");
    return {
      success: true,
      id: company.id,
      message: company.inviteSent
        ? `Company created, and an invite was sent to ${parsed.data.adminEmail}.`
        : "Company created, but the invite email failed. Check the email settings and use Resend invite.",
    };
  } catch (err) {
    return { success: false, message: friendlyError(err) };
  }
}

export async function setCompanySuspendedAction(companyId: string, suspended: boolean): Promise<FormActionResult> {
  const user = await requirePlatformOwner();
  const id = companyIdSchema.safeParse(companyId);
  if (!id.success) return { success: false, message: "Invalid company." };
  try {
    const company = await setCompanyStatus(id.data, suspended ? "SUSPENDED" : "ACTIVE");
    await logActivity({
      type: suspended ? "company.suspended" : "company.reactivated",
      message: `Company "${company.name}" ${suspended ? "suspended" : "reactivated"}`,
      entityType: "company",
      entityId: company.id,
      userId: user.id,
    });
    revalidatePath("/companies");
    return { success: true, message: suspended ? "Company suspended" : "Company reactivated" };
  } catch (err) {
    return { success: false, message: friendlyError(err) };
  }
}

export async function resendCompanyInviteAction(companyId: string): Promise<FormActionResult> {
  const user = await requirePlatformOwner();
  const id = companyIdSchema.safeParse(companyId);
  if (!id.success) return { success: false, message: "Invalid company." };
  try {
    const { company, admin } = await resendCompanyInvite(id.data);
    await logActivity({ type: "company.invite_resent", message: `Invite resent for "${company.name}"`, entityType: "company", entityId: company.id, userId: user.id });
    return { success: true, message: `Invite sent to ${admin.email}.` };
  } catch (err) {
    return { success: false, message: friendlyError(err) };
  }
}
