import type { Metadata } from "next";
import { connection } from "next/server";
import { Inter, Geist_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SessionProvider } from "next-auth/react";
import { ThemeProvider } from "next-themes";
import { BrandingProvider } from "@/components/layout/branding-provider";
import { brandThemeCss } from "@/lib/branding";
import { getBranding } from "@/lib/services/branding";
import "./globals.css";

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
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
  const branding = await getBranding();
  const themeCss = brandThemeCss(branding.brandColor);
  return (
    <html
      lang="en"
      className={`${inter.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col bg-background text-foreground">
        {/* The colour is validated by brandThemeCss, so only a hex value reaches this style. */}
        {themeCss && <style dangerouslySetInnerHTML={{ __html: themeCss }} />}
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <SessionProvider>
            <TooltipProvider delayDuration={200}>
              <BrandingProvider branding={branding}>{children}</BrandingProvider>
              <Toaster position="top-right" richColors closeButton />
            </TooltipProvider>
          </SessionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
