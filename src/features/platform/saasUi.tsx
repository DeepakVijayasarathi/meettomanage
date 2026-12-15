import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AlertCircle, CheckCircle2, type LucideIcon } from "lucide-react";

/**
 * Shared building blocks for the Tenant Admin console. Everything reads the theme tokens (see the platform theme in
 * index.css), so there are no hard-coded colours here.
 */

export const inputClass = "w-full rounded-lg border border-input bg-card px-3.5 py-2 text-sm shadow-soft outline-none transition placeholder:text-muted-foreground/70 read-only:bg-muted/50 read-only:text-muted-foreground focus:border-primary focus:ring-4 focus:ring-primary/15";
export const labelClass = "space-y-1.5 text-sm font-medium text-foreground";
export const smallButton = "inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground shadow-soft transition hover:border-primary/50 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-50";
export const primaryButton = "inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-soft transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-60";
export const panel = "rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(15,23,42,0.05)]";
export const th = "px-5 py-3 text-2xs font-medium";
export const td = "px-5 py-4";
export const tableHead = "border-b border-border bg-muted/70 text-muted-foreground";

export function ConsoleHeader({ title, description, actions, className = "" }: {
  title: string; description?: string; actions?: ReactNode; className?: string;
}) {
  return <header className={`flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between ${className}`}>
    <div className="min-w-0">
      <h1 className="console-heading text-xl font-bold leading-tight text-foreground sm:text-2xl">{title}</h1>
      {description && <p className="mt-1 max-w-3xl text-pretty text-sm leading-relaxed text-muted-foreground">{description}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </header>;
}

/** Back-compat alias used by the billing pages. */
export function Hero({ title, text }: { title: string; text: string }) {
  return <ConsoleHeader title={title} description={text} />;
}

/** A single bordered strip of figures separated by hairlines, the classic alternative to a row of big cards. */
export function StatStrip({ items }: { items: { label: string; value: ReactNode; hint?: string; tone?: "default" | "good" | "warn" | "bad" }[] }) {
  const tone = { default: "text-foreground", good: "text-success", warn: "text-warning-foreground", bad: "text-destructive" } as const;
  return <dl className={`${panel} grid grid-cols-2 divide-border sm:grid-cols-4 sm:divide-x [&>div:nth-child(n+3)]:border-t [&>div:nth-child(n+3)]:border-border sm:[&>div:nth-child(n+3)]:border-t-0`}>
    {items.map(item => <div key={item.label} className="px-6 py-5">
      <dt className="text-xs font-medium text-muted-foreground">{item.label}</dt>
      <dd className={`console-heading mt-1.5 text-2xl font-semibold ${tone[item.tone ?? "default"]}`}>{item.value}</dd>
      {item.hint && <dd className="mt-1 text-xs text-muted-foreground">{item.hint}</dd>}
    </div>)}
  </dl>;
}

export function StatCard({ label, value, hint, tone = "text-foreground", icon: Icon }: { label: string; value: ReactNode; hint?: string; tone?: string; icon?: LucideIcon }) {
  return <div className={`${panel} p-5`}>
    <div className="flex min-w-0 items-center gap-3">
      {Icon && <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary"><Icon className="h-4 w-4" aria-hidden="true" /></span>}
      <span className="text-xs font-semibold text-muted-foreground">{label}</span>
    </div>
    <p className={`console-heading mt-3 break-words text-2xl font-semibold ${tone}`}>{value}</p>
    {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
  </div>;
}

const pillTone: Record<string, string> = {
  Active: "bg-success/10 text-success ring-success/20", Paid: "bg-success/10 text-success ring-success/20", Sent: "bg-success/10 text-success ring-success/20",
  Trialing: "bg-primary/10 text-primary ring-primary/20", Open: "bg-primary/10 text-primary ring-primary/20", Pending: "bg-primary/10 text-primary ring-primary/20", Provisioning: "bg-primary/10 text-primary ring-primary/20",
  PastDue: "bg-warning/10 text-warning-foreground ring-warning/30", Skipped: "bg-warning/10 text-warning-foreground ring-warning/30", Overdue: "bg-warning/10 text-warning-foreground ring-warning/30",
  Suspended: "bg-orange-50 text-orange-800 ring-orange-600/25",
  Expired: "bg-destructive/10 text-destructive ring-destructive/20", Failed: "bg-destructive/10 text-destructive ring-destructive/20",
  Todo: "bg-primary/10 text-primary ring-primary/20", InProgress: "bg-warning/10 text-warning-foreground ring-warning/30", Done: "bg-success/10 text-success ring-success/20",
  Closed: "bg-muted text-muted-foreground ring-border", High: "bg-warning/10 text-warning-foreground ring-warning/30", Critical: "bg-destructive/10 text-destructive ring-destructive/20", Bug: "bg-destructive/10 text-destructive ring-destructive/20",
  Void: "bg-muted text-muted-foreground ring-border", Cancelled: "bg-muted text-muted-foreground ring-border",
};
export function Pill({ value, label }: { value: string; label?: string }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${pillTone[value] ?? "bg-muted text-muted-foreground ring-border"}`}>{label ?? value.replace(/([a-z])([A-Z])/g, "$1 $2")}</span>;
}

export function Notices({ error, notice }: { error: string; notice: string }) {
  return <>
    {error && <p role="alert" className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</p>}
    {notice && <p role="status" className="flex items-start gap-3 rounded-xl border border-success/30 bg-success/10 p-4 text-sm text-success"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />{notice}</p>}
  </>;
}

/** Loads data once and again on demand; errors surface through the returned message. */
export function useLoader<T>(load: () => Promise<T>, initial: T) {
  const [data, setData] = useState<T>(initial);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    try { setData(await load()); setError(""); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not load data."); }
    finally { setLoaded(true); }
  }, [load]);
  useEffect(() => { void reload(); }, [reload]);
  return { data, loaded, error, reload, setError };
}

/** Underlined tabs: the classic pattern, quieter than filled pills. */
export function TabBar<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string }[]; value: T; onChange: (id: T) => void }) {
  return <div role="tablist" className="flex gap-6 border-b border-border">
    {tabs.map(tab => <button key={tab.id} role="tab" aria-selected={value === tab.id} onClick={() => onChange(tab.id)}
      className={`-mb-px border-b-2 px-0.5 pb-3 pt-1 text-sm font-medium transition ${value === tab.id ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>{tab.label}</button>)}
  </div>;
}

/** Segmented control for short filters (All / Active / ...). */
export function Segmented<T extends string>({ label, options, value, onChange }: { label: string; options: { id: T; label: string }[]; value: T; onChange: (id: T) => void }) {
  return <div role="group" aria-label={label} className="inline-flex rounded-lg border border-border bg-muted/50 p-0.5">
    {options.map(option => <button key={option.id} type="button" aria-pressed={value === option.id} onClick={() => onChange(option.id)}
      className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition ${value === option.id ? "bg-card text-foreground shadow-soft ring-1 ring-border" : "text-muted-foreground hover:text-foreground"}`}>{option.label}</button>)}
  </div>;
}

export function describeLimit(value: number, unit: string): string {
  if (value === -1) return "Unlimited";
  if (unit === "MB" && value >= 1024) return `${(value / 1024).toLocaleString("en-IN", { maximumFractionDigits: 1 })} GB`;
  return `${value.toLocaleString("en-IN")} ${unit}`.trim();
}
