export const dynamic = "force-dynamic";

import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { roleHasPermission } from "@/lib/auth/permissions";
import { PageHeader } from "@/components/shared/page-header";
import { ProjectForm } from "@/components/projects/project-form";
import { getProjectById } from "@/lib/services/projects";
import { listAllActiveCustomers } from "@/lib/services/customers";
import { prisma } from "@/lib/prisma";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getSession();
  const project = user && roleHasPermission(user.role, "projects:edit") ? await getProjectById(id, user) : null;
  if (!project) return { title: "Edit Project" };
  return { title: `Edit ${project.name} — Priinteve Business OS` };
}

export default async function EditProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getSession();
  if (!user) redirect("/login");
  if (!roleHasPermission(user.role, "projects:edit")) redirect("/projects");

  const [project, customers, users] = await Promise.all([
    getProjectById(id, user),
    listAllActiveCustomers(),
    prisma.user.findMany({
      where: { status: "ACTIVE" },
      select: { id: true, name: true, email: true },
      orderBy: { name: "asc" },
    }),
  ]);

  if (!project) {
    notFound();
  }

  const defaultValues = {
    name: project.name,
    code: project.code ?? "",
    description: project.description ?? "",
    status: project.status,
    priority: project.priority,
    customerId: project.customerId ?? "",
    assignedToId: project.assignedToId ?? "",
    startDate: project.startDate ? new Date(project.startDate).toISOString().slice(0, 10) : "",
    dueDate: project.dueDate ? new Date(project.dueDate).toISOString().slice(0, 10) : "",
    notes: project.notes ?? "",
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader
        title={`Edit: ${project.name}`}
        description="Update project details, timeline, team assignment, or status."
      />
      <ProjectForm
        projectId={id}
        defaultValues={defaultValues}
        customers={customers}
        users={users}
      />
    </div>
  );
}
