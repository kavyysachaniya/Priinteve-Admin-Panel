import { prisma, TX_OPTIONS } from "@/lib/prisma";
import { logActivity } from "@/lib/services/activity";
import { createNotification } from "@/lib/services/notifications";
import { canAccessProject } from "@/lib/auth/projects";
import { deleteObjectQuietly } from "@/lib/services/storage";
import { redactBoardTaskForClient, redactTaskListItemForClient } from "@/lib/auth/client-redaction";
import { clientCanSeeTask, employeeCanSeeTask, nextClientVisible, visibleTasksWhere } from "@/lib/auth/task-sharing";
import type { SessionUser } from "@/lib/auth/session";
import type { TaskFormValues } from "@/lib/validations/task";
import { currentWeekKey, groupWeeklyCompleted, shiftWeek, weekRange } from "@/lib/week";
import type { Prisma, Task, TaskPriority, TaskStatus, UserRole } from "@prisma/client";

const PAGE_SIZE = 15;

const CLIENT_READ_ONLY = "Clients can read and comment on shared tasks, but only the team can change them.";

function assertNotClient(user?: SessionUser) {
  if (user?.role === "CLIENT") throw new Error(CLIENT_READ_ONLY);
}

/** Staff can always be notified; a client only about a task they can see. */
export async function withoutClientsWhoCantSee(
  userIds: string[],
  task: { clientVisible: boolean; project: { customerId: string | null } | null },
) {
  if (userIds.length === 0) return userIds;
  const clients = await prisma.user.findMany({
    where: { id: { in: userIds }, role: "CLIENT" },
    select: { id: true, customerId: true },
  });
  const hidden = new Set(clients.filter((c) => !clientCanSeeTask(c.customerId, task)).map((c) => c.id));
  return userIds.filter((id) => !hidden.has(id));
}

/** Employees change tasks in their projects, or tasks they created, are assigned to or are tagged on. */
function assertEmployeeCanChange(
  user: SessionUser | undefined,
  task: {
    assignedToId: string | null;
    createdById: string | null;
    mentions: Array<{ employeeId: string }>;
    project: { customerId?: string | null; assignedToId: string | null; assignments: Array<{ employeeId: string }> } | null;
  },
) {
  if (user?.role !== "EMPLOYEE") return;
  if (!employeeCanSeeTask(user.id, task)) throw new Error("You do not have access to this task.");
}

const TASK_ACCESS_INCLUDE = {
  project: { include: { assignments: { select: { employeeId: true } } } },
  mentions: true,
} satisfies Prisma.TaskInclude;

/**
 * Staff who should hear about client activity on a task: its assignee and creator, tagged
 * people, and the project team. If that's nobody, every active admin, so it can't go unseen.
 */
export async function listTaskStaffRecipients(task: {
  assignedToId: string | null;
  createdById: string | null;
  mentions: Array<{ employeeId: string }>;
  project: { assignedToId: string | null; assignments: Array<{ employeeId: string }> } | null;
}) {
  const ids = new Set<string>(task.mentions.map((m) => m.employeeId));
  if (task.assignedToId) ids.add(task.assignedToId);
  if (task.createdById) ids.add(task.createdById);
  if (task.project?.assignedToId) ids.add(task.project.assignedToId);
  for (const a of task.project?.assignments ?? []) ids.add(a.employeeId);
  const staff = await prisma.user.findMany({
    where: { id: { in: [...ids] }, status: "ACTIVE", role: { not: "CLIENT" } },
    select: { id: true },
  });
  if (staff.length > 0) return staff.map((u) => u.id);
  const admins = await prisma.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
  return admins.map((u) => u.id);
}

/** Active users who can be assigned to / tagged on a project's tasks: admins, assigned employees, and the project's client users. */
export async function listAssignableUsers(projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      customerId: true,
      assignedToId: true,
      assignments: { select: { employeeId: true } },
    },
  });
  if (!project) return [];

  const employeeIds = project.assignments.map((a) => a.employeeId);
  if (project.assignedToId) employeeIds.push(project.assignedToId);

  return prisma.user.findMany({
    where: {
      status: "ACTIVE",
      OR: [
        { role: "ADMIN" },
        { id: { in: employeeIds } },
        ...(project.customerId ? [{ role: "CLIENT" as const, customerId: project.customerId }] : []),
      ],
    },
    select: { id: true, name: true, role: true },
    orderBy: { name: "asc" },
  });
}

async function assertAssignable(projectId: string, userIds: string[], message: string) {
  if (userIds.length === 0) return;
  const allowed = new Set((await listAssignableUsers(projectId)).map((u) => u.id));
  if (userIds.some((id) => !allowed.has(id))) throw new Error(message);
}

export interface ListTasksParams {
  q?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueDate?: string;
  assignedToId?: string;
  customerId?: string;
  orderId?: string;
  invoiceId?: string;
  projectId?: string;
  assignedToMe?: boolean;
  taggedMe?: boolean;
  page?: number;
}

/** A lightweight, uncompleted-tasks list for "link a task" selects (calendar events). */
export async function listTasksForPicker(user: SessionUser, projectId?: string) {
  return prisma.task.findMany({
    where: {
      ...visibleTasksWhere(user),
      status: { notIn: ["COMPLETED", "CANCELLED"] },
      ...(projectId ? { projectId } : {}),
    },
    orderBy: { dueDate: "asc" },
    take: 100,
    select: { id: true, title: true },
  });
}

function buildTaskWhere(params: ListTasksParams, user?: SessionUser): Prisma.TaskWhereInput | null {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  let dueDateWhere: Prisma.DateTimeFilter | undefined;
  if (params.dueDate === "today") {
    dueDateWhere = { gte: todayStart, lte: todayEnd };
  } else if (params.dueDate === "overdue") {
    dueDateWhere = { lt: todayStart };
  } else if (params.dueDate === "upcoming") {
    dueDateWhere = { gt: todayEnd };
  } else if (params.dueDate && params.dueDate.length === 10) {
    const d = new Date(params.dueDate);
    const start = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const end = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
    dueDateWhere = { gte: start, lte: end };
  }

  const where: Prisma.TaskWhereInput = {
    ...(params.status ? { status: params.status } : {}),
    ...(params.priority ? { priority: params.priority } : {}),
    ...(dueDateWhere ? { dueDate: dueDateWhere } : {}),
    ...(params.customerId ? { customerId: params.customerId } : {}),
    ...(params.orderId ? { orderId: params.orderId } : {}),
    ...(params.invoiceId ? { invoiceId: params.invoiceId } : {}),
    ...(params.projectId ? { projectId: params.projectId } : {}),
    ...(params.q
      ? {
          OR: [
            { title: { contains: params.q, mode: "insensitive" } },
            { description: { contains: params.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  // Role-based visibility scoping
  if (user?.role === "CLIENT") {
    if (!user.customerId) return null;
    Object.assign(where, visibleTasksWhere(user));
  } else if (user?.role === "EMPLOYEE") {
    where.AND = [visibleTasksWhere(user)];
    if (params.assignedToMe) where.assignedToId = user.id;
    if (params.taggedMe) where.mentions = { some: { employeeId: user.id } };
  } else {
    // ADMIN
    if (params.assignedToMe && user) {
      where.assignedToId = user.id;
    } else if (params.taggedMe && user) {
      where.mentions = { some: { employeeId: user.id } };
    } else if (params.assignedToId) {
      where.assignedToId = params.assignedToId;
    }
  }

  return where;
}

const TASK_LIST_INCLUDE = {
  assignedTo: { select: { id: true, name: true, email: true } },
  createdBy: { select: { id: true, name: true } },
  customer: { select: { id: true, name: true } },
  order: { select: { id: true, number: true } },
  project: { select: { id: true, name: true, customerId: true } },
  mentions: {
    include: {
      employee: { select: { id: true, name: true } },
      taggedBy: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.TaskInclude;

export async function listTasks(params: ListTasksParams, user?: SessionUser) {
  try {
    const page = Math.max(1, params.page ?? 1);
    const where = buildTaskWhere(params, user);
    if (!where) return { tasks: [], total: 0, page: 1, pageSize: PAGE_SIZE };

    const [tasks, total] = await Promise.all([
      prisma.task.findMany({
        where,
        orderBy: [{ status: "asc" }, { dueDate: "asc" }, { priority: "desc" }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        include: TASK_LIST_INCLUDE,
      }),
      prisma.task.count({ where }),
    ]);

    const visible = user?.role === "CLIENT" ? tasks.map((t) => redactTaskListItemForClient(t as TaskListItem) as typeof t) : tasks;
    return { tasks: visible, total, page, pageSize: PAGE_SIZE };
  } catch (err) {
    console.error("Error in listTasks:", err);
    return { tasks: [], total: 0, page: 1, pageSize: PAGE_SIZE };
  }
}

const BOARD_INCLUDE = {
  assignedTo: { select: { id: true, name: true, role: true } },
  createdBy: { select: { id: true, name: true } },
  project: { select: { id: true, name: true, customerId: true } },
  mentions: { include: { employee: { select: { id: true, name: true } } } },
  timeEntries: {
    where: { endedAt: null },
    select: { id: true, userId: true, startedAt: true, user: { select: { name: true } } },
  },
} satisfies Prisma.TaskInclude;

/** Unpaginated tasks for the kanban board, ordered by manual position. Exposes display names only (no emails). */
export async function listTasksForBoard(params: ListTasksParams, user?: SessionUser) {
  try {
    const where = buildTaskWhere(params, user);
    if (!where) return [];
    // The Completed column clears each Monday; older tasks stay in the list view and weekly history.
    const tasks = await prisma.task.findMany({
      where: {
        AND: [
          where,
          { OR: [{ status: { not: "COMPLETED" } }, { completedAt: { gte: weekRange(currentWeekKey()).from } }] },
        ],
      },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      take: 500,
      include: BOARD_INCLUDE,
    });
    return user?.role === "CLIENT" ? tasks.map(redactBoardTaskForClient) : tasks;
  } catch (err) {
    console.error("Error in listTasksForBoard:", err);
    return [];
  }
}

export type BoardTask = Prisma.TaskGetPayload<{ include: typeof BOARD_INCLUDE }>;

function completedInWeekWhere(weekKey: string, user: SessionUser, params: Pick<ListTasksParams, "projectId">) {
  const visible = buildTaskWhere(params, user);
  if (!visible) return null;
  const { from, to } = weekRange(weekKey);
  return { AND: [visible, { status: "COMPLETED" as const, completedAt: { gte: from, lt: to } }] };
}

/** Tasks completed this week and last, among the tasks this user can already see. */
export async function getWeeklyCompletedCounts(user: SessionUser, params: Pick<ListTasksParams, "projectId"> = {}) {
  const week = currentWeekKey();
  const countWeek = async (key: string) => {
    const where = completedInWeekWhere(key, user, params);
    return where ? prisma.task.count({ where }) : 0;
  };
  const [thisWeek, lastWeek] = await Promise.all([countWeek(week), countWeek(shiftWeek(week, -1))]);
  return { thisWeek, lastWeek };
}

/** One week's completed tasks, by project and (staff only) by person. */
export async function getWeeklyCompletedReport(weekKey: string, user: SessionUser, params: Pick<ListTasksParams, "projectId"> = {}) {
  const where = completedInWeekWhere(weekKey, user, params);
  const previous = completedInWeekWhere(shiftWeek(weekKey, -1), user, params);
  const [tasks, lastWeekTotal] = await Promise.all([
    where
      ? prisma.task.findMany({
          where,
          orderBy: { completedAt: "desc" },
          take: 1000,
          select: {
            id: true,
            title: true,
            completedAt: true,
            assignedTo: { select: { id: true, name: true } },
            project: { select: { id: true, name: true } },
          },
        })
      : [],
    previous ? prisma.task.count({ where: previous }) : 0,
  ]);
  return {
    total: tasks.length,
    lastWeekTotal,
    ...groupWeeklyCompleted(tasks, { includePeople: user.role !== "CLIENT" }),
  };
}

/**
 * Open tasks (to do / in progress) due before `before`, overdue ones included, for the
 * desktop companion briefing. "mine" = assigned to or tagged on the user; "all" is honoured
 * for admins only. Throws on database errors so the briefing can show the section as unavailable.
 */
export async function listOpenTasksDueBefore(before: Date, user: SessionUser, scope: "mine" | "all") {
  const where: Prisma.TaskWhereInput = {
    status: { in: ["TODO", "IN_PROGRESS"] },
    dueDate: { lt: before },
  };
  if (scope !== "all" || user.role !== "ADMIN") {
    where.OR = [{ assignedToId: user.id }, { mentions: { some: { employeeId: user.id } } }];
  }
  return prisma.task.findMany({
    where,
    orderBy: [{ dueDate: "asc" }, { priority: "desc" }],
    take: 50,
    select: {
      id: true,
      title: true,
      dueDate: true,
      dueTime: true,
      priority: true,
      status: true,
      project: { select: { id: true, name: true } },
    },
  });
}

export type TaskListItem = Prisma.TaskGetPayload<{
  include: {
    assignedTo: { select: { id: true; name: true; email: true } };
    createdBy: { select: { id: true; name: true } };
    customer: { select: { id: true, name: true } };
    order: { select: { id: true; number: true } };
    project: { select: { id: true, name: true, customerId: true } };
    mentions: {
      include: {
        employee: { select: { id: true, name: true } };
        taggedBy: { select: { id: true, name: true } };
      };
    };
  };
}>;

export async function getTaskDetail(id: string, user?: SessionUser) {
  try {
    const task = await prisma.task.findUnique({
      where: { id },
      include: {
        assignedTo: { select: { id: true, name: true, email: true } },
        createdBy: { select: { id: true, name: true } },
        customer: { select: { id: true, name: true } },
        order: { select: { id: true, number: true } },
        quotation: { select: { id: true, number: true } },
        invoice: { select: { id: true, number: true } },
        productionJob: { select: { id: true, number: true, itemName: true } },
        project: {
          select: {
            id: true,
            name: true,
            customerId: true,
            assignedToId: true,
            assignments: { select: { employeeId: true } },
          },
        },
        mentions: {
          include: {
            employee: { select: { id: true, name: true } },
            taggedBy: { select: { id: true, name: true } },
          },
        },
        activityLogs: { orderBy: { createdAt: "desc" } },
      },
    });

    if (!task) return null;

    if (user) {
      if (user.role === "CLIENT") {
        if (!clientCanSeeTask(user.customerId, task)) {
          return null; // Don't leak existence
        }
      } else if (user.role === "EMPLOYEE" && !employeeCanSeeTask(user.id, task)) {
        return null;
      }
    }

    return task;
  } catch (err) {
    console.error("Error in getTaskDetail:", err);
    return null;
  }
}

export type TaskDetail = NonNullable<Awaited<ReturnType<typeof getTaskDetail>>>;

export function taskToFormValues(task: Task & { mentions?: Array<{ employeeId: string }> }): TaskFormValues {
  return {
    title: task.title,
    description: task.description ?? "",
    status: task.status,
    priority: task.priority,
    projectId: task.projectId ?? "",
    dueDate: task.dueDate ? new Date(task.dueDate).toISOString().slice(0, 10) : "",
    dueTime: task.dueTime ?? "",
    assignedToId: task.assignedToId ?? "",
    assigneeId: task.assignedToId ?? "",
    mentionUserIds: task.mentions?.map((m) => m.employeeId) ?? [],
    customerId: task.customerId ?? "",
    orderId: task.orderId ?? "",
    quotationId: task.quotationId ?? "",
    invoiceId: task.invoiceId ?? "",
    productionJobId: task.productionJobId ?? "",
    tags: task.tags ?? "",
    reminder: task.reminder ? new Date(task.reminder).toISOString().slice(0, 16) : "",
    estimatedMinutes: task.estimatedMinutes ? String(task.estimatedMinutes) : "",
    clientVisible: task.clientVisible,
  };
}

/** Keeps the original completion time when a completed task is saved again; clears it on reopen. */
function completedAtFor(next: TaskStatus, existing: { status: TaskStatus; completedAt: Date | null }) {
  if (next !== "COMPLETED") return null;
  return existing.status === "COMPLETED" ? existing.completedAt ?? new Date() : new Date();
}

function parseEstimatedMinutes(raw: string | undefined) {
  const minutes = raw ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(minutes) && minutes > 0 ? minutes : null;
}

export async function createTask(data: TaskFormValues, user?: SessionUser) {
  assertNotClient(user);

  const assigneeId =
    data.assigneeId ||
    (data.assignedToId && data.assignedToId !== "unassigned" ? data.assignedToId : null);

  const targetProjectId = data.projectId || null;
  let projectName = "";
  let projectCustomerId: string | null = null;

  // If a project is specified, validate project access and assignment constraints
  if (targetProjectId) {
    const project = await prisma.project.findUnique({
      where: { id: targetProjectId },
      include: {
        assignments: { select: { employeeId: true } },
      },
    });

    if (!project) {
      throw new Error("Project not found");
    }

    projectName = project.name;
    projectCustomerId = project.customerId;

    if (user && !canAccessProject(user, project)) {
      throw new Error("You do not have permission to create tasks in this project.");
    }

    await assertAssignable(
      targetProjectId,
      assigneeId ? [assigneeId] : [],
      "Task assignee must be an admin, an employee assigned to this project, or this project's client."
    );
    await assertAssignable(
      targetProjectId,
      data.mentionUserIds ?? [],
      "Tagged people must be an admin, an employee assigned to this project, or this project's client."
    );
  }

  const task = await prisma.task.create({
    data: {
      title: data.title,
      description: data.description || null,
      status: data.status,
      completedAt: data.status === "COMPLETED" ? new Date() : null,
      estimatedMinutes: parseEstimatedMinutes(data.estimatedMinutes),
      clientVisible: Boolean(data.clientVisible && projectCustomerId),
      priority: data.priority,
      projectId: targetProjectId,
      createdById: user?.id ?? null,
      createdByRole: user?.role ?? null,
      dueDate: data.dueDate ? new Date(data.dueDate) : null,
      dueTime: data.dueTime || null,
      assignedToId: assigneeId,
      customerId: data.customerId || null,
      orderId: data.orderId || null,
      quotationId: data.quotationId || null,
      invoiceId: data.invoiceId || null,
      productionJobId: data.productionJobId || null,
      tags: data.tags || null,
      reminder: data.reminder ? new Date(data.reminder) : null,
      mentions: {
        create: (data.mentionUserIds || []).map((uid) => ({
          employeeId: uid,
          taggedById: user?.id ?? uid,
        })),
      },
    },
  });

  const notifiable = new Set(
    await withoutClientsWhoCantSee([...(assigneeId ? [assigneeId] : []), ...(data.mentionUserIds ?? [])], {
      clientVisible: task.clientVisible,
      project: { customerId: projectCustomerId },
    })
  );

  // Spec 4.3: Tag/assign triggers a notification to the employee
  if (assigneeId && assigneeId !== user?.id && notifiable.has(assigneeId)) {
    await createNotification({
      userId: assigneeId,
      title: "Task Assigned",
      message: `${user?.name || "Someone"} assigned you task "${task.title}"${projectName ? ` in project "${projectName}"` : ""}.`,
      type: "TASK_ASSIGNED",
      link: targetProjectId ? `/projects/${targetProjectId}` : `/tasks/${task.id}`,
    });
  }

  if (data.mentionUserIds && data.mentionUserIds.length > 0) {
    for (const uid of data.mentionUserIds) {
      if (uid !== user?.id && uid !== assigneeId && notifiable.has(uid)) {
        await createNotification({
          userId: uid,
          title: "Tagged in Task",
          message: `${user?.name || "Someone"} tagged you in task "${task.title}"${projectName ? ` in project "${projectName}"` : ""}.`,
          type: "TASK_MENTIONED",
          link: targetProjectId ? `/projects/${targetProjectId}` : `/tasks/${task.id}`,
        });
      }
    }
  }

  await logActivity({
    type: "task.created",
    message: `Task created: "${task.title}"`,
    entityType: "task",
    entityId: task.id,
    projectId: targetProjectId ?? undefined,
    customerId: task.customerId ?? undefined,
    orderId: task.orderId ?? undefined,
    userId: user?.id,
  });

  return task;
}

export async function updateTask(id: string, data: TaskFormValues, user?: SessionUser) {
  assertNotClient(user);

  const existing = await prisma.task.findUnique({ where: { id }, include: TASK_ACCESS_INCLUDE });

  if (!existing) {
    throw new Error("Task not found");
  }
  assertEmployeeCanChange(user, existing);

  const assigneeId =
    data.assigneeId ||
    (data.assignedToId && data.assignedToId !== "unassigned" ? data.assignedToId : null);

  const targetProjectId = data.projectId || existing.projectId;
  let targetCustomerId: string | null = null;

  if (targetProjectId) {
    const project =
      existing.projectId === targetProjectId
        ? existing.project
        : await prisma.project.findUnique({
            where: { id: targetProjectId },
            include: { assignments: { select: { employeeId: true } } },
          });

    if (project) {
      targetCustomerId = project.customerId;
      if (user && !canAccessProject(user, project)) {
        throw new Error("You do not have access to this project.");
      }

      await assertAssignable(
        targetProjectId,
        assigneeId ? [assigneeId] : [],
        "Task assignee must be an admin, an employee assigned to this project, or this project's client."
      );
      await assertAssignable(
        targetProjectId,
        data.mentionUserIds ?? [],
        "Tagged people must be an admin, an employee assigned to this project, or this project's client."
      );
    }
  }

  // Update mentions
  const currentMentionIds = existing.mentions.map((m) => m.employeeId);
  const newMentionIds = data.mentionUserIds || [];

  const mentionsToAdd = newMentionIds.filter((id) => !currentMentionIds.includes(id));
  const mentionsToRemove = currentMentionIds.filter((id) => !newMentionIds.includes(id));

  await prisma.$transaction(async (tx) => {
    if (mentionsToRemove.length > 0) {
      await tx.taskMention.deleteMany({ where: { taskId: id, employeeId: { in: mentionsToRemove } } });
    }
    if (mentionsToAdd.length > 0) {
      await tx.taskMention.createMany({
        data: mentionsToAdd.map((uid) => ({ taskId: id, employeeId: uid, taggedById: user?.id ?? uid })),
      });
    }
  });

  const task = await prisma.task.update({
    where: { id },
    data: {
      title: data.title,
      description: data.description || null,
      status: data.status,
      completedAt: completedAtFor(data.status, existing),
      estimatedMinutes: parseEstimatedMinutes(data.estimatedMinutes),
      priority: data.priority,
      projectId: targetProjectId,
      dueDate: data.dueDate ? new Date(data.dueDate) : null,
      dueTime: data.dueTime || null,
      assignedToId: assigneeId,
      customerId: data.customerId || null,
      orderId: data.orderId || null,
      quotationId: data.quotationId || null,
      invoiceId: data.invoiceId || null,
      productionJobId: data.productionJobId || null,
      tags: data.tags || null,
      reminder: data.reminder ? new Date(data.reminder) : null,
      clientVisible: nextClientVisible({
        current: existing.clientVisible,
        requested: data.clientVisible,
        previousCustomerId: existing.project?.customerId ?? null,
        nextCustomerId: targetCustomerId,
      }),
    },
  });

  const notifiable = new Set(
    await withoutClientsWhoCantSee([...(assigneeId ? [assigneeId] : []), ...mentionsToAdd], {
      clientVisible: task.clientVisible,
      project: { customerId: targetCustomerId },
    })
  );

  // Notify new assignee
  if (assigneeId && assigneeId !== existing.assignedToId && assigneeId !== user?.id && notifiable.has(assigneeId)) {
    await createNotification({
      userId: assigneeId,
      title: "Task Assigned",
      message: `${user?.name || "Someone"} assigned you task "${task.title}".`,
      type: "TASK_ASSIGNED",
      link: targetProjectId ? `/projects/${targetProjectId}` : `/tasks/${task.id}`,
    });
  }

  // Notify newly mentioned users
  for (const uid of mentionsToAdd) {
    if (uid !== user?.id && uid !== assigneeId && notifiable.has(uid)) {
      await createNotification({
        userId: uid,
        title: "Tagged in Task",
        message: `${user?.name || "Someone"} tagged you in task "${task.title}".`,
        type: "TASK_MENTIONED",
        link: targetProjectId ? `/projects/${targetProjectId}` : `/tasks/${task.id}`,
      });
    }
  }

  if (task.clientVisible !== existing.clientVisible) {
    await logActivity({
      type: task.clientVisible ? "task.shared" : "task.unshared",
      message: `Task ${task.clientVisible ? "shared with" : "hidden from"} the client: "${task.title}"`,
      entityType: "task",
      entityId: task.id,
      projectId: targetProjectId ?? undefined,
      userId: user?.id,
    });
  }

  await logActivity({
    type: "task.updated",
    message: `Task updated: "${task.title}"`,
    entityType: "task",
    entityId: task.id,
    projectId: targetProjectId ?? undefined,
    customerId: task.customerId ?? undefined,
    orderId: task.orderId ?? undefined,
    userId: user?.id,
  });

  return task;
}

export interface MoveTaskInput {
  status: TaskStatus;
  /** Task that should sit directly above the moved task in the target column. */
  aboveId?: string | null;
  /** Task that should sit directly below the moved task in the target column. */
  belowId?: string | null;
}

export async function moveTask(id: string, input: MoveTaskInput, user?: SessionUser) {
  assertNotClient(user);

  const existing = await prisma.task.findUnique({
    where: { id },
    include: { project: { include: { assignments: { select: { employeeId: true } } } } },
  });
  if (!existing) throw new Error("Task not found");

  if (user?.role === "EMPLOYEE") {
    const hasAccess = existing.project
      ? canAccessProject(user, existing.project)
      : existing.assignedToId === user.id || existing.createdById === user.id;
    if (!hasAccess) throw new Error("You do not have access to this task.");
  }

  const neighbours = async () => {
    const [above, below] = await Promise.all([
      input.aboveId && input.aboveId !== id
        ? prisma.task.findFirst({ where: { id: input.aboveId, status: input.status }, select: { position: true } })
        : null,
      input.belowId && input.belowId !== id
        ? prisma.task.findFirst({ where: { id: input.belowId, status: input.status }, select: { position: true } })
        : null,
    ]);
    return { above: above?.position ?? null, below: below?.position ?? null };
  };

  let { above, below } = await neighbours();
  if (above !== null && below !== null && below - above < 1e-6) {
    const column = await prisma.task.findMany({
      where: { status: input.status, id: { not: id } },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      select: { id: true },
    });
    await prisma.$transaction(async (tx) => {
      for (const [i, t] of column.entries()) {
        await tx.task.update({ where: { id: t.id }, data: { position: (i + 1) * 1000 } });
      }
    }, TX_OPTIONS);
    ({ above, below } = await neighbours());
  }

  const position =
    above !== null && below !== null
      ? (above + below) / 2
      : above !== null
        ? above + 1000
        : below !== null
          ? below - 1000
          : 0;

  const updated = await prisma.task.update({
    where: { id },
    data: { status: input.status, position, completedAt: completedAtFor(input.status, existing) },
  });

  if (existing.status !== input.status) {
    await logActivity({
      type: "task.status_changed",
      message: `Task "${updated.title}" moved to ${input.status}`,
      entityType: "task",
      entityId: updated.id,
      projectId: updated.projectId ?? undefined,
      customerId: updated.customerId ?? undefined,
      orderId: updated.orderId ?? undefined,
      userId: user?.id,
    });
  }

  return updated;
}

export async function toggleTaskStatus(id: string, user?: SessionUser) {
  assertNotClient(user);

  const existing = await prisma.task.findUnique({ where: { id }, include: TASK_ACCESS_INCLUDE });
  if (!existing) throw new Error("Task not found");
  assertEmployeeCanChange(user, existing);

  const nextStatus: TaskStatus = existing.status === "COMPLETED" ? "TODO" : "COMPLETED";
  const updated = await prisma.task.update({
    where: { id },
    data: { status: nextStatus, completedAt: completedAtFor(nextStatus, existing) },
  });

  await logActivity({
    type: "task.status_changed",
    message: `Task status changed to ${nextStatus}`,
    entityType: "task",
    entityId: updated.id,
    projectId: updated.projectId ?? undefined,
    customerId: updated.customerId ?? undefined,
    orderId: updated.orderId ?? undefined,
    userId: user?.id,
  });

  return updated;
}

export async function deleteTask(id: string, user?: SessionUser) {
  assertNotClient(user);

  const existing = await prisma.task.findUnique({ where: { id }, include: TASK_ACCESS_INCLUDE });
  if (!existing) throw new Error("Task not found");
  assertEmployeeCanChange(user, existing);

  if (user?.role === "EMPLOYEE" && existing.createdById !== user.id) {
    throw new Error("Only the person who created a task, or an admin, can delete it.");
  }

  // Attachments link by entityType/entityId (no foreign key), so remove them with the task.
  const files = await prisma.attachment.findMany({ where: { entityType: "task", entityId: id }, select: { storageKey: true } });
  const deleted = await prisma.$transaction(async (tx) => {
    await tx.attachment.deleteMany({ where: { entityType: "task", entityId: id } });
    // Time on the task stays, but an unshared task's title mustn't reach clients once the link is gone.
    if (!existing.clientVisible) {
      await tx.projectTimeEntry.updateMany({ where: { taskId: id }, data: { taskDescription: null } });
    }
    return tx.task.delete({ where: { id } });
  }, TX_OPTIONS);
  await Promise.all(files.map((f) => deleteObjectQuietly(f.storageKey)));
  await logActivity({
    type: "task.deleted",
    message: `Task deleted: "${deleted.title}"`,
    entityType: "task",
    entityId: id,
    projectId: deleted.projectId ?? undefined,
    userId: user?.id,
  });
  return deleted;
}

/**
 * Timer state for the task page: who is running a timer on this task, and whether the viewer
 * has a timer running elsewhere (it stops automatically if they start this one).
 */
export async function getTaskTimerContext(taskId: string, viewerId: string, viewerRole?: UserRole) {
  const [running, mine] = await Promise.all([
    prisma.projectTimeEntry.findFirst({
      where: { taskId, status: "RUNNING" },
      select: { userId: true, startedAt: true, user: { select: { name: true } } },
      orderBy: { startedAt: "desc" },
    }),
    prisma.projectTimeEntry.findFirst({
      where: { userId: viewerId, status: "RUNNING" },
      select: { taskId: true, project: { select: { name: true } }, task: { select: { title: true } } },
      orderBy: { startedAt: "desc" },
    }),
  ]);
  return {
    running: running?.userId
      ? {
          userId: viewerRole === "CLIENT" ? "" : running.userId,
          userName: viewerRole === "CLIENT" ? "A team member" : running.user?.name ?? "Someone",
          startedAt: running.startedAt.toISOString(),
        }
      : null,
    elsewhere:
      mine && mine.taskId !== taskId
        ? { projectName: mine.project?.name ?? "another project", taskTitle: mine.task?.title ?? null }
        : null,
  };
}

/**
 * Time logged on a task: every entry (stopped, paused and running), newest first, with a total.
 * Staff see all time at once; clients see approved entries only, like everywhere else.
 * The caller must already have checked the user can see the task.
 */
export async function getTaskTimeSummary(taskId: string, user: SessionUser) {
  const rows = await prisma.projectTimeEntry.findMany({
    where: { taskId, ...(user.role === "CLIENT" ? { OR: [{ status: "RUNNING" }, { approvedAt: { not: null } }] } : {}) },
    select: {
      id: true,
      status: true,
      startedAt: true,
      endedAt: true,
      durationSeconds: true,
      userId: true,
      user: { select: { name: true } },
    },
    orderBy: { startedAt: "desc" },
    take: 100,
  });

  const now = Date.now();
  const entries = rows.map((r) => {
    const hideIdentity = user.role === "CLIENT" && r.status === "RUNNING";
    return {
      id: r.id,
      userId: hideIdentity ? null : r.userId,
      userName: hideIdentity ? "A team member" : r.user?.name ?? "Unknown",
      startedAt: r.startedAt.toISOString(),
      endedAt: r.endedAt?.toISOString() ?? null,
      running: r.status === "RUNNING",
      // A running entry counts up to now; finished ones use their stored duration.
      seconds: r.status === "RUNNING" ? Math.max(0, Math.floor((now - r.startedAt.getTime()) / 1000)) : r.durationSeconds,
    };
  });
  const last = entries.find((e) => !e.running) ?? null;
  return { entries, totalSeconds: entries.reduce((sum, e) => sum + e.seconds, 0), last };
}

export type TaskTimeSummary = Awaited<ReturnType<typeof getTaskTimeSummary>>;
