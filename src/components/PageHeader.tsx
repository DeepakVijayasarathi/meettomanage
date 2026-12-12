import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
  /** Short context above the title (e.g. today's date). Skip it when it would only repeat the breadcrumb. */
  eyebrow?: string;
}

/** The one page title block: every portal page starts with this, so titles and primary actions always sit in the same place. */
export function PageHeader({ title, description, actions, className, eyebrow }: PageHeaderProps) {
  return (
    <header className={cn("mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between", className)}>
      <div className="min-w-0">
        {eyebrow && <p className="mb-1 text-xs font-medium text-muted-foreground">{eyebrow}</p>}
        <h1 className="font-display text-xl font-bold leading-tight tracking-[-0.02em] text-foreground sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-pretty text-sm leading-relaxed text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">{actions}</div>}
    </header>
  );
}

/** Heading for a group of cards or a table inside a page. */
export function SectionHeader({ title, description, actions, className, id }: {
  title: string; description?: string; actions?: ReactNode; className?: string; id?: string;
}) {
  return (
    <div className={cn("mb-3 flex flex-wrap items-end justify-between gap-2", className)}>
      <div className="min-w-0">
        <h2 id={id} className="font-display text-base font-semibold tracking-[-0.01em] text-foreground">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions}
    </div>
  );
}
