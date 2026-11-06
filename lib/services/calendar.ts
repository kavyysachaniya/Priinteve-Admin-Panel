import { prisma } from "@/lib/prisma";
import { visibleTasksWhere } from "@/lib/auth/task-sharing";
import type { SessionUser } from "@/lib/auth/session";
import { logActivity } from "@/lib/services/activity";
import type { CalendarEventFormValues } from "@/lib/validations/calendar";

export interface CalendarItem {
  id: string;
  type: "event" | "task" | "delivery" | "production" | "invoice";
  title: string;
  date: Date;
  time?: string | null;
  status?: string;
  priority?: string;
  href: string;
}

export async function listCalendarEvents(params: { startDate?: Date; endDate?: Date }, user: SessionUser) {
  try {
    const start = params.startDate ?? new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const end = params.endDate ?? new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0);
    return await getCalendarItemsForRange(start, end, user);
  } catch (err) {
    console.error("Error in listCalendarEvents:", err);
    return [];
  }
}

export async function getCalendarItemsForRange(startDate: Date, endDate: Date, user: SessionUser): Promise<CalendarItem[]> {
  try {
    const [events, tasks, deliveries, jobs, invoices] = await Promise.all([
      prisma.calendarEvent.findMany({
        where: { startDate: { gte: startDate, lte: endDate } },
        include: { customer: { select: { name: true } } },
      }),
      prisma.task.findMany({
        where: { AND: [visibleTasksWhere(user), { dueDate: { gte: startDate, lte: endDate } }] },
      }),
      prisma.delivery.findMany({
        where: { deliveryDate: { gte: startDate, lte: endDate } },
        include: { customer: { select: { name: true } } },
      }),
      prisma.productionJob.findMany({
        where: { expectedCompletionDate: { gte: startDate, lte: endDate } },
      }),
      prisma.invoice.findMany({
        where: { dueDate: { gte: startDate, lte: endDate }, status: { not: "PAID" } },
      }),
    ]);

    const items: CalendarItem[] = [];

    for (const e of events) {
      items.push({
        id: e.id,
        type: "event",
        title: e.title,
        date: e.startDate,
        time: e.startTime,
        href: `/calendar/event/${e.id}`,
      });
    }

    for (const t of tasks) {
      if (t.dueDate) {
        items.push({
          id: t.id,
          type: "task",
          title: `Task: ${t.title}`,
          date: t.dueDate,
          time: t.dueTime,
          status: t.status,
          priority: t.priority,
          href: `/tasks/${t.id}`,
        });
      }
    }

    for (const d of deliveries) {
      items.push({
        id: d.id,
        type: "delivery",
        title: `Delivery ${d.number} (${d.customer?.name || "Customer"})`,
        date: d.deliveryDate,
        status: d.status,
        href: `/deliveries/${d.id}`,
      });
    }

    for (const j of jobs) {
      if (j.expectedCompletionDate) {
        items.push({
          id: j.id,
          type: "production",
          title: `Prod Job ${j.number} Due`,
          date: j.expectedCompletionDate,
          status: j.status,
          priority: j.priority,
          href: `/production/${j.id}`,
        });
      }
    }

    for (const inv of invoices) {
      items.push({
        id: inv.id,
        type: "invoice",
        title: `Invoice ${inv.number} Due`,
        date: inv.dueDate,
        status: inv.status,
        href: `/invoices/${inv.id}`,
      });
    }

    return items;
  } catch (err) {
    console.error("Error in getCalendarItemsForRange:", err);
    return [];
  }
}

export async function getCalendarEventDetail(id: string) {
  try {
    return await prisma.calendarEvent.findUnique({
      where: { id },
      include: {
        customer: { select: { id: true, name: true } },
        order: { select: { id: true, number: true } },
        task: { select: { id: true, title: true } },
      },
    });
  } catch (err) {
    console.error("Error in getCalendarEventDetail:", err);
    return null;
  }
}

async function assertCanChangeEvent(id: string, user: SessionUser) {
  const event = await prisma.calendarEvent.findUnique({ where: { id }, select: { createdById: true } });
  if (!event) throw new Error("Calendar event not found");
  if (user.role !== "ADMIN" && event.createdById !== user.id) {
    throw new Error("Only the person who created an event, or an admin, can change it.");
  }
}

export async function createCalendarEvent(data: CalendarEventFormValues, user: SessionUser) {
  const event = await prisma.calendarEvent.create({
    data: {
      createdById: user.id,
      title: data.title,
      description: data.description || null,
      startDate: new Date(data.startDate),
      startTime: data.startTime || null,
      endDate: data.endDate ? new Date(data.endDate) : new Date(data.startDate),
      endTime: data.endTime || null,
      customerId: data.customerId || null,
      orderId: data.orderId || null,
      taskId: data.taskId || null,
    },
  });

  await logActivity({
    type: "calendar_event.created",
    message: `Calendar event scheduled: "${event.title}"`,
    entityType: "calendar_event",
    entityId: event.id,
  });

  return event;
}

export async function updateCalendarEvent(id: string, data: CalendarEventFormValues, user: SessionUser) {
  await assertCanChangeEvent(id, user);
  const event = await prisma.calendarEvent.update({
    where: { id },
    data: {
      title: data.title,
      description: data.description || null,
      startDate: new Date(data.startDate),
      startTime: data.startTime || null,
      endDate: data.endDate ? new Date(data.endDate) : new Date(data.startDate),
      endTime: data.endTime || null,
      customerId: data.customerId || null,
      orderId: data.orderId || null,
      taskId: data.taskId || null,
    },
  });

  return event;
}

export async function deleteCalendarEvent(id: string, user: SessionUser) {
  await assertCanChangeEvent(id, user);
  return prisma.calendarEvent.delete({ where: { id } });
}

export async function getPlannerDataForDate(date: Date, user: SessionUser) {
  try {
    const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const end = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);

    const [tasks, events, orders, deliveries, notes] = await Promise.all([
      prisma.task.findMany({
        where: { AND: [visibleTasksWhere(user), { dueDate: { gte: start, lte: end } }] },
        include: { customer: { select: { id: true, name: true } }, order: { select: { id: true, number: true } } },
      }),
      prisma.calendarEvent.findMany({
        where: { startDate: { gte: start, lte: end } },
      }),
      prisma.order.findMany({
        where: { expectedCompletionDate: { gte: start, lte: end } },
        include: { customer: { select: { id: true, name: true } } },
      }),
      prisma.delivery.findMany({
        where: { deliveryDate: { gte: start, lte: end } },
        include: { customer: { select: { id: true, name: true } } },
      }),
      prisma.note.findMany({
        where: { pinned: true },
        take: 5,
      }),
    ]);

    return { tasks, events, orders, deliveries, notes };
  } catch (err) {
    console.error("Error in getPlannerDataForDate:", err);
    return { tasks: [], events: [], orders: [], deliveries: [], notes: [] };
  }
}
