import type { Prisma } from "@prisma/client";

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
