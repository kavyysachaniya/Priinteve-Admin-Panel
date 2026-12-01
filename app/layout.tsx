import type { Metadata } from "next";
import { connection } from "next/server";
import Script from "next/script";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SessionProvider } from "next-auth/react";
import { ThemeProvider } from "next-themes";
import { BrandingProvider } from "@/components/layout/branding-provider";
import { brandThemeCss } from "@/lib/branding";
import { currentCompanyOrNull } from "@/lib/company-context";
import { getBranding } from "@/lib/services/branding";
import "./globals.css";

const geist = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  const { name, faviconUrl } = await getBranding();
  return {
    title: { default: name, template: `%s · ${name}` },
    description: `${name} business workspace.`,
    ...(faviconUrl ? { icons: { icon: faviconUrl } } : {}),
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Every page shows the company's branding, so none may be frozen at build time.
  await connection();
  const company = await currentCompanyOrNull().catch(() => undefined); // A database error isn't "no company".
  const branding = await getBranding();
  const themeCss = brandThemeCss(branding.brandColor);
  return (
    <html
      lang="en"
      className={`${geist.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col bg-background text-foreground">
        {/* The colour is validated by brandThemeCss, so only a hex value reaches this style. */}
        {themeCss && <style dangerouslySetInnerHTML={{ __html: themeCss }} />}
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
          <SessionProvider>
            <TooltipProvider delayDuration={200}>
              {company === null ? (
                <main className="flex min-h-screen flex-1 items-center justify-center px-4 text-center">
                  <div>
                    <h1 className="text-xl font-semibold">This company isn&apos;t available</h1>
                    <p className="mt-2 text-sm text-muted-foreground">Check the web address, or contact whoever gave it to you.</p>
                  </div>
                </main>
              ) : (
                <BrandingProvider branding={branding}>{children}</BrandingProvider>
              )}
              <Toaster position="bottom-right" richColors closeButton />
            </TooltipProvider>
          </SessionProvider>
        </ThemeProvider>
        <Script id="google-analytics-init" strategy="beforeInteractive">
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){window.dataLayer.push(arguments);}
            gtag('js', new Date());
            gtag('config', 'G-XS3BS401HZ');
          `}
        </Script>
        <Script
          src="https://www.googletagmanager.com/gtag/js?id=G-XS3BS401HZ"
          strategy="afterInteractive"
        />
      </body>
    </html>
  );
}
