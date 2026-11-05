export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { getProjectById } from "@/lib/services/projects";
import { listTasksForBoard } from "@/lib/services/tasks";
import { listActiveEmployees } from "@/lib/services/users";
import { getSession, requireAuth } from "@/lib/auth/session";
import { ProjectDetails } from "@/components/projects/project-details";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getSession();
  const project = user ? await getProjectById(id, user) : null;
  if (!project) return { title: "Project Not Found" };
  return { title: `${project.name} — Priinteve Business OS` };
}

export default async function ProjectDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const sessionUser = await requireAuth();
  const { id } = await params;
  const { tab } = await searchParams;
  const project = await getProjectById(id, sessionUser);

  if (!project) {
    notFound();
  }

  const [availableEmployees, boardTasks] = await Promise.all([
    sessionUser.role === "ADMIN" ? listActiveEmployees() : Promise.resolve([]),
    listTasksForBoard({ projectId: id }, sessionUser),
  ]);

  return (
    <ProjectDetails
      project={project}
      availableEmployees={availableEmployees}
      boardTasks={boardTasks}
      sessionUser={sessionUser}
      initialTab={tab === "tasks" || tab === "timer" ? tab : "overview"}
    />
  );
}
