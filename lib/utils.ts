import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

// Our type scale (`text-caption` and friends, in globals.css) sets a font size. Without this,
// tailwind-merge reads those names as text colours and drops them next to `text-muted-foreground`.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": ["text-hero", "text-page-title", "text-figure", "text-section-title", "text-card-title", "text-body", "text-body-sm", "text-label", "text-caption"],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
