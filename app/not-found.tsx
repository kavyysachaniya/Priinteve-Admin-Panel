import Link from "next/link";
import { FileQuestion } from "lucide-react";

export default function RootNotFound() {
  return (
    <html lang="en">
      <body className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-white text-center font-sans text-foreground">
        <div className="flex size-12 items-center justify-center rounded-full bg-muted">
          <FileQuestion className="size-6 text-muted-foreground" strokeWidth={1.5} />
        </div>
        <div>
          <h1 className="text-lg font-semibold">Page not found</h1>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">This page doesn&apos;t exist.</p>
        </div>
        <Link href="/dashboard" className="text-sm font-medium text-chart-2 hover:underline">
          Back to Dashboard
        </Link>
      </body>
    </html>
  );
}
