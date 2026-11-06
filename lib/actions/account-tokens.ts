"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { flattenZodError, type FormActionResult } from "@/lib/actions/utils";
import { currentCompanyOrNull, runWithCompany } from "@/lib/company-context";
import { rateLimit } from "@/lib/rate-limit";
import { requestPasswordReset, setPasswordWithToken } from "@/lib/services/account-tokens";
import { accountPasswordSchema, forgotPasswordSchema } from "@/lib/validations/company";

// These two actions are for people who aren't signed in, so they have no permission check. The
// proof is the emailed link, and neither one reveals whether an email address has an account.

export async function requestPasswordResetAction(values: { email: string }): Promise<FormActionResult> {
  const parsed = forgotPasswordSchema.safeParse(values);
  if (!parsed.success) return { success: false, message: "Enter a valid email." };
  const reply: FormActionResult = { success: true, message: "If that email has an account, a reset link is on its way." };

  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!rateLimit(`reset:${ip}`, 5, 15 * 60 * 1000)) return reply;

  // Sent after replying, so response time can't reveal whether an account exists.
  const company = await currentCompanyOrNull();
  if (company) {
    after(() =>
      runWithCompany(company.slug, () => requestPasswordReset(parsed.data.email)).catch((err) => {
        console.error("Error sending password reset:", err);
      }),
    );
  }
  return reply;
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
