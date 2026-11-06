import type { Prisma, UserRole } from "@prisma/client";

// The one place that defines when a client may know about a task: it must be shared, and it must
// be on a project of that client's customer. Task lists, the task page, comments, files and every
// notification use these rules, so change them here. Tests: scripts/test-task-sharing.ts.

export function clientTaskWhere(customerId: string): Prisma.TaskWhereInput {
  return { clientVisible: true, project: { customerId } };
}

export function clientCanSeeTask(
  customerId: string | null | undefined,
  task: { clientVisible: boolean; project: { customerId: string | null } | null },
): boolean {
  return Boolean(customerId && task.clientVisible && task.project?.customerId === customerId);
}

/**
 * The tasks a user may see, for every list and screen. Admins see all. Employees see tasks on their
 * projects, and tasks they created, are assigned to or are tagged on. Clients see shared tasks.
 */
export function visibleTasksWhere(user: { id: string; role: UserRole; customerId?: string | null }): Prisma.TaskWhereInput {
  if (user.role === "ADMIN") return {};
  if (user.role === "CLIENT") return user.customerId ? clientTaskWhere(user.customerId) : { id: "__NO_ACCESS__" };
  return {
    OR: [
      { project: { assignments: { some: { employeeId: user.id } } } },
      { project: { assignedToId: user.id } },
      { assignedToId: user.id },
      { createdById: user.id },
      { mentions: { some: { employeeId: user.id } } },
    ],
  };
}

/** The same rule for an employee and one task already loaded. */
export function employeeCanSeeTask(
  userId: string,
  task: {
    assignedToId: string | null;
    createdById: string | null;
    mentions: Array<{ employeeId: string }>;
    project: { assignedToId: string | null; assignments: Array<{ employeeId: string }> } | null;
  },
): boolean {
  return (
    task.assignedToId === userId ||
    task.createdById === userId ||
    task.mentions.some((m) => m.employeeId === userId) ||
    task.project?.assignedToId === userId ||
    Boolean(task.project?.assignments.some((a) => a.employeeId === userId))
  );
}

/**
 * Whether a task is shared after a change. A task can't be shared without a client to share it
 * with, and sharing never carries over to a different customer: staff must choose again.
 */
export function nextClientVisible(input: {
  current: boolean;
  requested: boolean | undefined;
  previousCustomerId: string | null;
  nextCustomerId: string | null;
}): boolean {
  if (!input.nextCustomerId || input.previousCustomerId !== input.nextCustomerId) return false;
  return input.requested ?? input.current;
}
