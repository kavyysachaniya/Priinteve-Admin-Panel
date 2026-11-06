import { prisma } from "@/lib/prisma";
import { ROLE_PERMISSIONS, type Permission } from "@/lib/auth/permissions";
import { getVisibleProjectsQuery } from "@/lib/auth/projects";
import type { SessionUser } from "@/lib/auth/session";
import type { SearchGroup } from "@/lib/validations/search";

const PER_GROUP = 5;
const insensitive = "insensitive" as const;

/**
 * The command bar's search. Each group runs only when the user's role may view that module,
 * and projects use the same visibility rule as the project list. Clients are refused by the caller.
 */
export async function searchEverything(q: string, user: SessionUser): Promise<SearchGroup[]> {
  const can = (permission: Permission) => ROLE_PERMISSIONS[user.role]?.includes(permission) ?? false;

  const [customers, quotations, invoices, orders, projects] = await Promise.all([
    can("customers:view")
      ? prisma.customer.findMany({
          where: {
            OR: [
              { name: { contains: q, mode: insensitive } },
              { phone: { contains: q } },
              { email: { contains: q, mode: insensitive } },
            ],
          },
          select: { id: true, name: true, phone: true },
          orderBy: { name: "asc" },
          take: PER_GROUP,
        })
      : [],
    can("quotations:view")
      ? prisma.quotation.findMany({
          where: {
            OR: [{ number: { contains: q, mode: insensitive } }, { customer: { name: { contains: q, mode: insensitive } } }],
          },
          select: { id: true, number: true, customer: { select: { name: true } } },
          orderBy: { createdAt: "desc" },
          take: PER_GROUP,
        })
      : [],
    can("invoices:view")
      ? prisma.invoice.findMany({
          where: {
            OR: [{ number: { contains: q, mode: insensitive } }, { customer: { name: { contains: q, mode: insensitive } } }],
          },
          select: { id: true, number: true, customer: { select: { name: true } } },
          orderBy: { createdAt: "desc" },
          take: PER_GROUP,
        })
      : [],
    can("orders:view")
      ? prisma.order.findMany({
          where: {
            OR: [{ number: { contains: q, mode: insensitive } }, { customer: { name: { contains: q, mode: insensitive } } }],
          },
          select: { id: true, number: true, customer: { select: { name: true } } },
          orderBy: { createdAt: "desc" },
          take: PER_GROUP,
        })
      : [],
    can("projects:view")
      ? prisma.project.findMany({
          where: { AND: [getVisibleProjectsQuery(user), { name: { contains: q, mode: insensitive } }] },
          select: { id: true, name: true, customer: { select: { name: true } } },
          orderBy: { updatedAt: "desc" },
          take: PER_GROUP,
        })
      : [],
  ]);

  const groups: SearchGroup[] = [
    {
      label: "Customers",
      results: customers.map((c) => ({ id: c.id, title: c.name, subtitle: c.phone, href: `/customers/${c.id}` })),
    },
    {
      label: "Projects",
      results: projects.map((p) => ({ id: p.id, title: p.name, subtitle: p.customer?.name ?? null, href: `/projects/${p.id}` })),
    },
    {
      label: "Quotations",
      results: quotations.map((d) => ({ id: d.id, title: d.number, subtitle: d.customer.name, href: `/quotations/${d.id}` })),
    },
    {
      label: "Invoices",
      results: invoices.map((d) => ({ id: d.id, title: d.number, subtitle: d.customer.name, href: `/invoices/${d.id}` })),
    },
    {
      label: "Orders",
      results: orders.map((d) => ({ id: d.id, title: d.number, subtitle: d.customer.name, href: `/orders/${d.id}` })),
    },
  ];
  return groups.filter((g) => g.results.length > 0);
}
