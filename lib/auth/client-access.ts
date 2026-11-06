// lib/auth/client-access.ts
import type { CustomerStatus, UserRole } from "@prisma/client";

/** A session from before the latest password change has ended, so a stolen session doesn't outlast it. */
export function passwordChangedSince(sessionChangedAt: number | null | undefined, currentChangedAt: Date | null | undefined): boolean {
  return (currentChangedAt?.getTime() ?? null) !== (sessionChangedAt ?? null);
}

/** Deactivating a customer ends access for that customer's client logins. */
export function isClientAccessBlocked(user: { role: UserRole; customer?: { status: CustomerStatus } | null }): boolean {
  return user.role === "CLIENT" && user.customer?.status === "INACTIVE";
}
