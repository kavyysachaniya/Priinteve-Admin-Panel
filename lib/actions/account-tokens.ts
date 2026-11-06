"use server";

import { flattenZodError, type FormActionResult } from "@/lib/actions/utils";
import { requestPasswordReset, setPasswordWithToken } from "@/lib/services/account-tokens";
import { accountPasswordSchema, forgotPasswordSchema } from "@/lib/validations/company";

// These two actions are for people who aren't signed in, so they have no permission check. The
// proof is the emailed link, and neither one reveals whether an email address has an account.

export async function requestPasswordResetAction(values: { email: string }): Promise<FormActionResult> {
  const parsed = forgotPasswordSchema.safeParse(values);
  if (!parsed.success) return { success: false, message: "Enter a valid email." };
  try {
    await requestPasswordReset(parsed.data.email);
  } catch (err) {
    // Same reply either way, so failures can't be used to probe for accounts.
    console.error("Error sending password reset:", err);
  }
  return { success: true, message: "If that email has an account, a reset link is on its way." };
}

export async function setPasswordWithTokenAction(values: { token: string; password: string; confirmPassword: string }): Promise<FormActionResult> {
  const parsed = accountPasswordSchema.safeParse(values);
  if (!parsed.success) {
    return { success: false, message: parsed.error.issues[0]?.message ?? "Please check the fields.", fieldErrors: flattenZodError(parsed.error) };
  }
  try {
    const ok = await setPasswordWithToken(parsed.data.token, parsed.data.password);
    return ok ? { success: true } : { success: false, message: "This link has expired or has already been used." };
  } catch (err) {
    console.error("Error setting password:", err);
    return { success: false, message: "Something went wrong. Please try again." };
  }
}
