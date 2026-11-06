export const dynamic = "force-dynamic";

import { LinkExpiredNotice, SetPasswordForm } from "@/components/auth/set-password-form";
import { isAccountTokenUsable } from "@/lib/services/account-tokens";

export const metadata = { title: "Accept your invite" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await isAccountTokenUsable(token))) return <LinkExpiredNotice />;
  return <SetPasswordForm token={token} title="Set your password" description="Choose a password to finish setting up your account." />;
}
