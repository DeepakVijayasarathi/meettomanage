import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export interface StatStripItem {
  label: string;
  value: ReactNode;
  detail?: string;
  icon?: LucideIcon;
  /** Makes the cell a button that opens whatever is behind the figure. */
  onClick?: () => void;
}

/** One card of headline figures split by hairlines: the standard opener for a dashboard or list page. */
export function StatStrip({ items, loading, className }: { items: StatStripItem[]; loading?: boolean; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-xl border border-border bg-card shadow-card", className)}>
      {/* The 1px gaps show the border colour through, so the rules stay right at any column count. */}
      <div className="grid grid-cols-2 gap-px bg-border lg:grid-cols-4">
        {items.map(({ label, value, detail, icon: Icon, onClick }) => {
          const body = (
            <>
              <span className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                {Icon && <Icon aria-hidden className="h-4 w-4 shrink-0" />}
                {label}
              </span>
              {loading ? <Skeleton className="mt-2 h-7 w-20" /> : <span className="tabular mt-1 block text-2xl font-semibold tracking-tight text-foreground">{value}</span>}
              {detail && <span className="mt-0.5 block text-xs text-muted-foreground">{detail}</span>}
            </>
          );
          return onClick ? (
            <button
              key={label}
              type="button"
              onClick={onClick}
              className="bg-card p-4 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:p-5"
            >
              {body}
            </button>
          ) : (
            <div key={label} className="bg-card p-4 sm:p-5">{body}</div>
          );
        })}
      </div>
    </div>
  );
}
