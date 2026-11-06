export const dynamic = "force-dynamic";

import { LinkExpiredNotice, SetPasswordForm } from "@/components/auth/set-password-form";
import { isAccountTokenUsable } from "@/lib/services/account-tokens";

export const metadata = { title: "Reset your password" };

export default async function ResetPasswordPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await isAccountTokenUsable(token))) return <LinkExpiredNotice />;
  return <SetPasswordForm token={token} title="Choose a new password" />;
}
