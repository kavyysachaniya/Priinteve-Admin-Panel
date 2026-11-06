import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { prisma } from "@/lib/prisma";
import { getDummyPasswordHash, verifyPassword } from "@/lib/auth/password";
import { isClientAccessBlocked, passwordChangedSince } from "@/lib/auth/client-access";
import { CompanyUnavailableError, currentCompany } from "@/lib/company-context";
import { clearFailedLogin, isLoginBlocked, recordFailedLogin } from "@/lib/services/login-attempts";
import type { UserRole } from "@prisma/client";

const USER_RECHECK_INTERVAL_MS = 60_000;

export const { handlers, auth, signIn, signOut } = NextAuth({
  // The address decides the company, so sign-in must work on every company's address.
  trustHost: true,
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        const email = String(credentials.email).toLowerCase().trim();
        if (email.length > 254 || !email.includes("@")) return null;
        const password = String(credentials.password);

        try {
          const company = await currentCompany();
          if (await isLoginBlocked(email)) return null;

          const user = await prisma.user.findFirst({
            where: { email },
            include: { customer: { select: { status: true } } },
          });

          // Every path does one real compare, so timing doesn't reveal which accounts exist or are active.
          if (!user || !user.passwordHash) {
            await verifyPassword(password, await getDummyPasswordHash());
            await recordFailedLogin(email);
            return null;
          }

          const valid = await verifyPassword(password, user.passwordHash);
          if (!valid || user.status !== "ACTIVE" || isClientAccessBlocked(user)) {
            await recordFailedLogin(email);
            return null;
          }

          await clearFailedLogin(email);

          // Update lastLoginAt asynchronously (don't block login)
          prisma.user.update({
            where: { id: user.id },
            data: { lastLoginAt: new Date() },
          }).catch(() => {/* non-critical */});

          return {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role as UserRole,
            customerId: user.customerId,
            company: company.slug,
            passwordChangedAt: user.passwordChangedAt?.getTime() ?? null,
          };
        } catch (err) {
          // A wrong password never gets here, so log the real problem behind this failed sign-in.
          if (!(err instanceof CompanyUnavailableError)) console.error("Error during sign-in:", err);
          return null;
        }
      },
    }),
  ],
  session: { strategy: "jwt" },
  callbacks: {
    async jwt({ token, user, trigger }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.customerId = user.customerId;
        token.company = user.company;
        token.passwordChangedAt = user.passwordChangedAt ?? null;
        token.checkedAt = Date.now();
        return token;
      }

      // The JWT otherwise carries whatever role/status the user had at sign-in. Re-read them
      // periodically so deactivation or a role change takes effect without waiting for re-login.
      if (!token.id) return null;
      // useSession().update() (e.g. after the user changes their name) forces an immediate re-read.
      if (trigger === "update") token.checkedAt = 0;
      if (Date.now() - (token.checkedAt ?? 0) < USER_RECHECK_INTERVAL_MS) return token;

      try {
        const current = await prisma.user.findUnique({
          where: { id: token.id },
          select: { name: true, role: true, status: true, customerId: true, passwordChangedAt: true, customer: { select: { status: true } } },
        });
        if (!current || current.status !== "ACTIVE" || isClientAccessBlocked(current)) return null;
        if (passwordChangedSince(token.passwordChangedAt, current.passwordChangedAt)) return null;
        token.name = current.name;
        token.role = current.role;
        token.customerId = current.customerId;
        token.checkedAt = Date.now();
      } catch {
        // A transient DB failure shouldn't sign everyone out; keep the last known values.
      }
      return token;
    },
    async session({ session, token }) {
      if (token && session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as UserRole;
        session.user.customerId = (token.customerId as string | null) ?? null;
        session.user.company = token.company as string;
      }
      return session;
    },
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
});
