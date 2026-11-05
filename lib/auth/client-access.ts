// lib/auth/client-access.ts
import type { CustomerStatus, UserRole } from "@prisma/client";

/** Deactivating a customer ends access for that customer's client logins. */
export function isClientAccessBlocked(user: { role: UserRole; customer?: { status: CustomerStatus } | null }): boolean {
  return user.role === "CLIENT" && user.customer?.status === "INACTIVE";
}
