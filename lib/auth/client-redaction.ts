// lib/auth/client-redaction.ts
import type { ActiveTimerInfo, ProjectDetail, ProjectListItem } from "@/lib/services/projects";
import type { BoardTask, TaskDetail, TaskListItem } from "@/lib/services/tasks";

/**
 * Safe copies of project and task data for CLIENT users. These whitelist fields, so a column added
 * later stays hidden until someone adds it here. They keep the staff types so shared components
 * still work; fields clients must not see are empty, and components must not rely on them for clients.
 */

type Person = { id: string; name: string };
const nameOnly = (p: Person | null | undefined) => (p ? { id: p.id, name: p.name, email: "" } : null);

export function redactActiveTimerForClient(t: ActiveTimerInfo): ActiveTimerInfo {
  return { id: t.id, startedAt: t.startedAt, elapsedSeconds: t.elapsedSeconds, userId: null, userName: null, taskDescription: null, taskId: null };
}

type EntryInput = {
  id: string;
  projectId: string;
  status: string;
  startedAt: Date;
  endedAt: Date | null;
  durationSeconds: number;
  approvedAt: Date | null;
  userId: string | null;
  taskId?: string | null;
  taskDescription?: string | null;
  user?: Person | null;
  task?: { id: string; title: string } | null;
};

/** A running entry shows only that work is happening. Approved entries were shared with the client deliberately. */
function redactTimeEntry(e: EntryInput, sharedTaskIds: Set<string>) {
  const base = {
    id: e.id,
    projectId: e.projectId,
    status: e.status,
    startedAt: e.startedAt,
    endedAt: e.endedAt,
    durationSeconds: e.durationSeconds,
    approvedAt: e.approvedAt,
    notes: null,
  };
  if (e.status === "RUNNING") return { ...base, userId: null, taskId: null, taskDescription: null, user: null, task: null };
  // Approved time on an unshared task still counts, but says nothing about that task.
  const taskHidden = Boolean(e.taskId) && !sharedTaskIds.has(e.taskId as string);
  return {
    ...base,
    userId: e.userId,
    taskId: taskHidden ? null : e.taskId ?? null,
    taskDescription: taskHidden ? null : e.taskDescription ?? null,
    user: nameOnly(e.user),
    task: !taskHidden && e.task ? { id: e.task.id, title: e.task.title } : null,
  };
}

function redactProjectBase(p: ProjectListItem | ProjectDetail) {
  const sharedTasks = p.tasks.filter((t) => t.clientVisible);
  const sharedTaskIds = new Set(sharedTasks.map((t) => t.id));
  return {
    id: p.id,
    name: p.name,
    code: p.code,
    description: p.description,
    status: p.status,
    priority: p.priority,
    customerId: p.customerId,
    assignedToId: null,
    startDate: p.startDate,
    dueDate: p.dueDate,
    notes: null,
    createdById: null,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    customer: null,
    assignedTo: nameOnly(p.assignedTo),
    createdBy: null,
    assignments: p.assignments.map((a) => ({ employeeId: a.employeeId, employee: nameOnly(a.employee) })),
    tasks: sharedTasks.map((t) => ({ id: t.id, title: t.title, status: t.status, priority: t.priority, clientVisible: true })),
    timeEntries: (p.timeEntries as unknown as EntryInput[]).map((e) => redactTimeEntry(e, sharedTaskIds)),
    totalDurationSeconds: p.totalDurationSeconds,
    timerStatus: p.timerStatus,
    myTimerStatus: p.myTimerStatus,
    activeTimer: p.activeTimer ? redactActiveTimerForClient(p.activeTimer) : null,
    activeTimers: p.activeTimers.map(redactActiveTimerForClient),
  };
}

export function redactProjectListItemForClient(p: ProjectListItem): ProjectListItem {
  return redactProjectBase(p) as unknown as ProjectListItem;
}

export function redactProjectDetailForClient(p: ProjectDetail): ProjectDetail {
  return { ...redactProjectBase(p), activityLogs: [] } as unknown as ProjectDetail;
}

type TaskScalars = Pick<
  BoardTask,
  | "id" | "title" | "description" | "status" | "priority" | "dueDate" | "dueTime" | "position"
  | "estimatedMinutes" | "completedAt" | "tags" | "createdAt" | "updatedAt" | "projectId"
  | "assignedToId" | "createdById" | "createdByRole" | "clientVisible"
>;

function redactTaskScalars(t: TaskScalars) {
  return {
    id: t.id,
    title: t.title,
    description: t.description,
    status: t.status,
    priority: t.priority,
    dueDate: t.dueDate,
    dueTime: t.dueTime,
    position: t.position,
    estimatedMinutes: t.estimatedMinutes,
    completedAt: t.completedAt,
    tags: t.tags,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
    projectId: t.projectId,
    assignedToId: t.assignedToId,
    createdById: t.createdById,
    createdByRole: t.createdByRole,
    clientVisible: t.clientVisible,
    customerId: null,
    orderId: null,
    quotationId: null,
    invoiceId: null,
    productionJobId: null,
    reminder: null,
  };
}

export function redactBoardTaskForClient(t: BoardTask): BoardTask {
  return {
    ...redactTaskScalars(t),
    assignedTo: t.assignedTo ? { id: t.assignedTo.id, name: t.assignedTo.name, role: t.assignedTo.role } : null,
    createdBy: t.createdBy ? { id: t.createdBy.id, name: t.createdBy.name } : null,
    project: t.project ? { id: t.project.id, name: t.project.name, customerId: t.project.customerId } : null,
    mentions: [],
    timeEntries: t.timeEntries.map((e) => ({ id: e.id, userId: null, startedAt: e.startedAt, user: null })),
  } as unknown as BoardTask;
}

export function redactTaskListItemForClient(t: TaskListItem): TaskListItem {
  return {
    ...redactTaskScalars(t),
    assignedTo: nameOnly(t.assignedTo),
    createdBy: t.createdBy ? { id: t.createdBy.id, name: t.createdBy.name } : null,
    customer: null,
    order: null,
    project: t.project ? { id: t.project.id, name: t.project.name, customerId: t.project.customerId } : null,
    mentions: [],
  } as unknown as TaskListItem;
}

/** For display and JSON only. Services use the unredacted task for their own access checks. */
export function redactTaskDetailForClient(t: TaskDetail): TaskDetail {
  return {
    ...redactTaskScalars(t),
    assignedTo: nameOnly(t.assignedTo),
    createdBy: t.createdBy ? { id: t.createdBy.id, name: t.createdBy.name } : null,
    customer: null,
    order: null,
    quotation: null,
    invoice: null,
    productionJob: null,
    project: t.project
      ? { id: t.project.id, name: t.project.name, customerId: t.project.customerId, assignedToId: null, assignments: [] }
      : null,
    mentions: [],
    activityLogs: [],
  } as unknown as TaskDetail;
}
