import { requirePlatformOwner } from "@/lib/auth/session";
import { redirect } from "next/navigation";

export default async function CompaniesLayout({ children }: { children: React.ReactNode }) {
  try {
    await requirePlatformOwner();
  } catch {
    redirect("/dashboard");
  }

  return <>{children}</>;
}
