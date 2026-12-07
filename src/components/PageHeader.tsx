import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
  eyebrow?: string;
}

export function PageHeader({ title, description, actions, className, eyebrow }: PageHeaderProps) {
  return (
    <div className={cn("relative mb-7 flex flex-col gap-4 border-b border-border/70 pb-5 sm:flex-row sm:items-end sm:justify-between", className)}>
      <span aria-hidden="true" className="absolute -bottom-px left-0 h-0.5 w-14 rounded-full bg-primary" />
      <div className="min-w-0">
        {eyebrow && <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-primary">{eyebrow}</p>}
        <h1 className="font-display text-xl font-bold tracking-[-0.025em] text-foreground sm:text-2xl">{title}</h1>
        {description && <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-muted-foreground sm:text-sm">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 sm:justify-end">{actions}</div>}
    </div>
  );
}
