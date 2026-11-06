"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// Sign-in screens are often used on a phone, so fields and buttons are full tap size there.
export const AUTH_INPUT = "h-12 lg:h-10";
export const AUTH_BUTTON = "h-12 w-full text-base lg:h-10 lg:text-sm";

export function AuthHeading({ title, description }: { title: string; description?: string }) {
  return (
    <div>
      <h1 className="text-page-title">{title}</h1>
      {description && <p className="mt-2 text-body text-muted-foreground">{description}</p>}
    </div>
  );
}

export function PasswordInput({ className, ...props }: React.ComponentProps<"input">) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <Input {...props} type={visible ? "text" : "password"} className={cn(AUTH_INPUT, "pr-12", className)} />
      <button
        type="button"
        className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Hide password" : "Show password"}
      >
        {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}
