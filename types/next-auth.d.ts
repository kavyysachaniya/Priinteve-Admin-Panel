import { UserRole } from "@prisma/client";
import "next-auth";
import "next-auth/jwt";

declare module "next-auth" {
  interface User {
    id?: string;
    role?: UserRole;
    customerId?: string | null;
    company?: string;
    passwordChangedAt?: number | null;
  }

  interface Session {
    user: {
      id: string;
      role: UserRole;
      customerId?: string | null;
      company?: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    role?: UserRole;
    customerId?: string | null;
    /** The company signed in to. A token only works on that company's address. */
    company?: string;
    /** Epoch ms of sign-in. Sessions end 12 hours later. */
    signedInAt?: number;
    /** Epoch ms of the password change this session started after. */
    passwordChangedAt?: number | null;
    /** Epoch ms when role/status were last re-read from the database. */
    checkedAt?: number;
  }
}

