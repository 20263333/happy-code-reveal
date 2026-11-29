import * as React from "react";
import { cn } from "@/lib/utils";

export interface NewBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** Санаи илова шудани функсия (ISO string ё YYYY-MM-DD). Агар гузаронида нашавад, ҳамеша намоиш дода мешавад */
  since?: string | Date | number;
  /** Мӯҳлати эътибор бо соат (бо нобаёнӣ 24 соат) */
  durationHours?: number;
  /** Варианти намоиш: "pill" (муқаррарӣ бо матн), "dot" (нуқтаи пулсатсиядор), "corner" (дар кунҷи болоӣ) */
  variant?: "pill" | "dot" | "corner";
  /** Ранг */
  color?: "emerald" | "blue" | "violet" | "amber";
}

/** Санҷиши он, ки оё функсия ҳанӯз нав аст ё мӯҳлати он (24 соат) гузаштааст */
export function isFeatureNew(since?: string | Date | number, durationHours = 24): boolean {
  if (!since) return true;
  try {
    const sinceTime = new Date(since).getTime();
    if (isNaN(sinceTime)) return true;
    const now = Date.now();
    const diffHours = (now - sinceTime) / (1000 * 60 * 60);
    return diffHours >= 0 && diffHours <= durationHours;
  } catch {
    return true;
  }
}

export function NewBadge({
  since,
  durationHours = 24,
  variant = "pill",
  color = "emerald",
  className,
  children,
  ...props
}: NewBadgeProps) {
  // Агар аз вақти баромад бештар аз 24 соат гузашта бошад, худкор пинҳон мешавад
  if (!isFeatureNew(since, durationHours)) {
    return null;
  }

  if (variant === "dot") {
    return (
      <span className={cn("relative inline-flex h-2 w-2 items-center justify-center", className)} {...props}>
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
        <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
      </span>
    );
  }

  if (variant === "corner") {
    return (
      <span
        className={cn(
          "absolute -top-2 -right-2 z-10 flex items-center select-none pointer-events-none",
          className
        )}
        {...props}
      >
        <span className="relative flex items-center">
          <span className="absolute -inset-0.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 opacity-70 blur-[1px] animate-pulse" />
          <span className="relative rounded-full bg-gradient-to-r from-emerald-600 to-teal-500 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-white shadow-sm ring-1 ring-white/30">
            {children || "NEW"}
          </span>
        </span>
      </span>
    );
  }

  return (
    <span
      className={cn(
        "relative inline-flex items-center select-none align-middle ml-1.5",
        className
      )}
      {...props}
    >
      <span className="relative flex items-center">
        {/* Аниматсияи мулоими нур / пулсатсия */}
        <span className="absolute -inset-0.5 rounded-full bg-emerald-500/30 blur-[2px] animate-pulse" />
        <span className="relative inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-500 px-1.5 py-0.5 text-[9px] font-extrabold tracking-wider text-white shadow-sm ring-1 ring-emerald-400/40">
          <span className="h-1 w-1 rounded-full bg-white animate-ping" />
          {children || "NEW"}
        </span>
      </span>
    </span>
  );
}

export default NewBadge;
