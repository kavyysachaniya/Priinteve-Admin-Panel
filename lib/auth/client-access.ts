// lib/auth/client-access.ts
import type { CustomerStatus, UserRole } from "@prisma/client";

const SESSION_MAX_MS = 12 * 60 * 60 * 1000;
const LAST_KNOWN_ACCESS_MAX_MS = 15 * 60 * 1000;

/** Sessions end 12 hours after sign-in, however much they're used. */
export const sessionExpired = (signedInAt: number | null | undefined, now = Date.now()) =>
  !signedInAt || now - signedInAt > SESSION_MAX_MS;

/** During a database outage a session keeps its last-known role, but not for long. */
export const lastKnownAccessExpired = (checkedAt: number | null | undefined, now = Date.now()) =>
  now - (checkedAt ?? 0) > LAST_KNOWN_ACCESS_MAX_MS;

/** A session from before the latest password change has ended, so a stolen session doesn't outlast it. */
export function passwordChangedSince(sessionChangedAt: number | null | undefined, currentChangedAt: Date | null | undefined): boolean {
  return (currentChangedAt?.getTime() ?? null) !== (sessionChangedAt ?? null);
}

/** Deactivating a customer ends access for that customer's client logins. */
export function isClientAccessBlocked(user: { role: UserRole; customer?: { status: CustomerStatus } | null }): boolean {
  return user.role === "CLIENT" && user.customer?.status === "INACTIVE";
}
