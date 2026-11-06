import { requirePermission } from "@/lib/auth/session";
import { getUserById } from "@/lib/services/users";
import { redirect, notFound } from "next/navigation";
import { updateUserAction } from "@/lib/actions/users";
import { UserForm } from "@/features/users/user-form";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata = { title: "Edit User" };

interface Props { params: Promise<{ id: string }> }

export default async function EditUserPage({ params }: Props) {
  try {
    await requirePermission("users:manage");
  } catch {
    redirect("/dashboard");
  }

  const { id } = await params;
  const [user, customers] = await Promise.all([
    getUserById(id),
    prisma.customer.findMany({
      where: { status: "ACTIVE" },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);
  if (!user) notFound();

  async function handleUpdate(values: Parameters<typeof updateUserAction>[1]) {
    "use server";
    return updateUserAction(id, values);
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" asChild>
          <Link href={`/users/${id}`}><ArrowLeft className="w-4 h-4 mr-1" />Back</Link>
        </Button>
      </div>
      <div>
        <h1 className="font-serif text-[1.75rem] leading-tight tracking-[-0.015em] sm:text-page-title">Edit User</h1>
        <p className="text-muted-foreground text-sm mt-1">Update {user.name}&apos;s account details.</p>
      </div>
      <div className="rounded-xl border bg-card p-6">
        <UserForm
          customers={customers}
          defaultValues={{
            name: user.name,
            email: user.email,
            role: user.role,
            status: user.status,
            customerId: user.customerId ?? "",
            password: "",
          }}
          onSubmit={handleUpdate}
          submitLabel="Save Changes"
          isEdit
        />
      </div>
    </div>
  );
}
