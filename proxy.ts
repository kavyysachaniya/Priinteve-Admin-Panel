import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { COMPANY_HEADER, companySlugFromHost } from "@/lib/company-host";

// Routes that don't require authentication
const PUBLIC_PATHS = [
  "/login",
  "/api/auth",
  "/forgot-password",
  "/invite/",
  "/reset-password/",
  "/api/branding", // the logo shows on the login page; the route protects signature and stamp
  "/_next",
  "/favicon.ico",
  "/public",
];

// Exact paths that authenticate themselves (bearer device token checked inside the route).
const SELF_AUTHENTICATED_PATHS = ["/api/companion/briefing", "/api/companion/reminder", "/api/companion/update", "/api/companion/task", "/api/companion/live", "/api/companion/timer", "/api/companion/timer/ops"];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname.startsWith(p)) || SELF_AUTHENTICATED_PATHS.includes(pathname);
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Which company this request is for comes only from its address: always overwrite the header,
  // so a browser can't choose a company by sending it.
  const slug = companySlugFromHost(request.headers.get("host"), process.env.APP_ROOT_DOMAIN, process.env.DEFAULT_COMPANY_SLUG);
  const requestHeaders = new Headers(request.headers);
  if (slug) requestHeaders.set(COMPANY_HEADER, slug);
  else requestHeaders.delete(COMPANY_HEADER);
  const proceed = () => NextResponse.next({ request: { headers: requestHeaders } });

  // Sign-in details must never stay in an address, where history and logs keep them.
  if (pathname === "/login" && (request.nextUrl.searchParams.has("password") || request.nextUrl.searchParams.has("email"))) {
    const clean = request.nextUrl.clone();
    clean.searchParams.delete("password");
    clean.searchParams.delete("email");
    return NextResponse.redirect(clean);
  }

  // Allow public paths always
  if (isPublicPath(pathname)) {
    return proceed();
  }

  // Cryptographically verify the session JWT (signature + expiry) without
  // touching the database, so this stays Edge Runtime-safe while actually
  // authenticating the request instead of trusting cookie presence alone.
  // Over HTTPS Auth.js names the cookie `__Secure-authjs.session-token` (and uses that name
  // as the encryption salt), so check the secure name first and fall back to the plain one.
  const secret = process.env.AUTH_SECRET;
  const token =
    (await getToken({ req: request, secret, secureCookie: true })) ??
    (await getToken({ req: request, secret, secureCookie: false }));

  // If authenticated for this company, allow through (with role-based module restrictions). All
  // companies share AUTH_SECRET, so a valid token from another company counts as signed out.
  if (token && token.company === slug) {
    if (token.role === "CLIENT") {
      const isAllowedForClient =
        pathname.startsWith("/projects") ||
        pathname.startsWith("/tasks") ||
        pathname.startsWith("/timer") ||
        pathname.startsWith("/time-entries") ||
        pathname.startsWith("/api/projects") ||
        pathname.startsWith("/api/tasks") ||
        pathname.startsWith("/api/timer") ||
        pathname.startsWith("/api/time-entries") ||
        pathname.startsWith("/api/notifications") ||
        pathname.startsWith("/api/attachments") ||
        pathname === "/account" ||
        pathname.startsWith("/account/") ||
        pathname.startsWith("/api/auth");

      if (!isAllowedForClient) {
        if (pathname.startsWith("/api/")) {
          return NextResponse.json(
            { error: "Forbidden: You do not have permission to access this resource." },
            { status: 403 }
          );
        }
        return NextResponse.redirect(new URL("/projects", request.url));
      }
    }

    return proceed();
  }

  // Not authenticated → redirect to login, preserving intended destination
  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("callbackUrl", pathname);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  // Match all routes except static files and Next.js internals. Only top-level files skip the proxy:
  // a deeper path like /tasks/x.png is a page or action, and needs the company header and sign-in.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|[^/]+\\.(?:png|svg|jpg|jpeg|webp|ico)$).*)",
  ],
};

