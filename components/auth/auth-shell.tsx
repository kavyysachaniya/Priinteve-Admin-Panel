"use client";

import { useBranding } from "@/components/layout/branding-provider";
import { BrandLogo } from "@/components/shared/brand-logo";
import { AuthIllustration } from "@/components/auth/auth-illustration";

/**
 * The frame for sign-in, password reset and invites: the company's colour, name and an
 * illustration on one side, the form on the other. On phones the brand panel becomes a header.
 */
export function AuthShell({ children }: { children: React.ReactNode }) {
  const { name, tagline, logoUrl } = useBranding();
  const year = new Date().getFullYear();

  return (
    <div className="grid min-h-dvh w-full bg-surface-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <aside className="relative flex flex-col gap-10 overflow-hidden bg-primary px-6 py-6 text-primary-foreground sm:px-10 lg:min-h-dvh lg:px-14 lg:py-12">
        {/* Soft light from the top corner and a faint dot grid, so the colour isn't flat. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_80%_at_0%_0%,rgb(255_255_255/0.16),transparent_60%)]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.12] [background-image:radial-gradient(currentColor_1px,transparent_1px)] [background-size:22px_22px] [mask-image:linear-gradient(to_bottom,black,transparent_85%)]"
        />

        <div className="relative flex items-center gap-3">
          <BrandLogo
            src={logoUrl}
            alt={name}
            className="size-10 rounded-lg bg-primary-foreground text-lg text-primary"
          />
          <span className="text-base font-semibold tracking-tight">{name}</span>
        </div>

        <div className="relative hidden flex-1 items-center lg:flex xl:[&>*]:scale-115 2xl:[&>*]:scale-125">
          <AuthIllustration />
        </div>

        <div className="relative hidden lg:block">
          <p className="max-w-md font-serif text-[2.25rem] leading-[1.15] tracking-[-0.015em] text-balance">
            {tagline || "Every quote, job and payment, in one calm place."}
          </p>
          <div className="mt-6 flex items-center justify-between gap-4 text-xs opacity-75">
            <span>Customers · Production · Invoices · Accounts</span>
            <span>© {year} {name}</span>
          </div>
        </div>
      </aside>

      <main className="flex items-start justify-center px-4 py-10 sm:px-8 lg:items-center lg:py-16">
        <div className="w-full max-w-[420px]">{children}</div>
      </main>
    </div>
  );
}
