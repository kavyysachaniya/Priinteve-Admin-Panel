"use client";

import { createContext, useContext } from "react";
import type { Branding } from "@/lib/services/branding";

const BrandingContext = createContext<Branding>({ name: "Business OS", tagline: null, brandColor: null, logoUrl: null, faviconUrl: null });

export function BrandingProvider({ branding, children }: { branding: Branding; children: React.ReactNode }) {
  return <BrandingContext.Provider value={branding}>{children}</BrandingContext.Provider>;
}

export const useBranding = () => useContext(BrandingContext);
