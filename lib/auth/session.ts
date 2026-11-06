import { auth } from "@/auth";
import { currentCompanyOrNull } from "@/lib/company-context";
import type { UserRole } from "@prisma/client";
import type { Permission } from "@/lib/auth/permissions";
import { roleHasPermission } from "@/lib/auth/permissions";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  customerId?: string | null;
  company?: string;
};

/** Thrown when no valid session exists. Maps to HTTP 401. */
export class AuthenticationError extends Error {
  constructor(message = "Authentication required. Please log in.") {
    super(message);
    this.name = "AuthenticationError";
  }
}

/** Thrown when a valid session lacks the required role/permission. Maps to HTTP 403. */
export class AuthorizationError extends Error {
  constructor(message = "You don't have permission to perform this action.") {
    super(message);
    this.name = "AuthorizationError";
  }
}

/**
 * Get the current Auth.js session.
 * Returns null if not authenticated.
 */
export async function getSession() {
  const session = await auth();
  if (!session?.user) return null;
  const user = session.user as SessionUser;
  // A session belongs to the company it signed in to, whatever address it's used on.
  const company = await currentCompanyOrNull();
  if (!company || user.company !== company.slug) return null;
  return user;
}

/**
 * Require authentication. Throws if not authenticated.
 * Use at the top of every Server Action that mutates data.
 */
export async function requireAuth(): Promise<SessionUser> {
  const user = await getSession();
  if (!user) {
    throw new AuthenticationError();
  }
  return user;
}

/**
 * Require a specific role. Throws if not authenticated or wrong role.
 */
export async function requireRole(role: UserRole): Promise<SessionUser> {
  const user = await requireAuth();
  if (user.role !== role) {
    throw new AuthorizationError();
  }
  return user;
}

/**
 * Require a specific permission. Throws if not authenticated or lacking permission.
 */
export async function requirePermission(permission: Permission): Promise<SessionUser> {
  const user = await requireAuth();
  if (!roleHasPermission(user.role, permission)) {
    throw new AuthorizationError();
  }
  return user;
}

/**
 * Require an admin of the company that runs the platform. The ADMIN role alone isn't enough:
 * every company has admins. Only this company's admins can create or suspend companies.
 */
export async function requirePlatformOwner(): Promise<SessionUser> {
  const user = await requireRole("ADMIN");
  const company = await currentCompanyOrNull();
  if (!company?.isPlatformOwner) throw new AuthorizationError();
  return user;
}

/**
 * Check (non-throwing) if current user has a permission.
 * Returns false if not authenticated or lacking permission.
 */
export async function checkPermission(permission: Permission): Promise<boolean> {
  const user = await getSession();
  if (!user) return false;
  return roleHasPermission(user.role, permission);
}
