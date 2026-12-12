import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Clock, Search, Users } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { useApiData } from "@/api/hooks";
import { apiEnabled } from "@/lib/api";
import { listTeacherLoginTimings, type TeacherLoginTiming } from "@/api/teacherLogins";

const RANGES = [{ days: 1, label: "Today" }, { days: 7, label: "7 days" }, { days: 30, label: "30 days" }] as const;
const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const timeText = (d: Date) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** Groups sign-ins by local calendar day: the first and last sign-in and how many. Newest day first. */
function summariseDays(logins: string[]) {
  const days = new Map<string, Date[]>();
  for (const iso of logins) {
    const d = new Date(iso);
    const key = dayKey(d);
    days.set(key, [...(days.get(key) ?? []), d]);
  }
  return [...days.entries()].map(([key, list]) => {
    const sorted = list.sort((a, b) => a.getTime() - b.getTime());
    return { key, date: sorted[0], first: sorted[0], last: sorted[sorted.length - 1], count: sorted.length };
  }).sort((a, b) => b.key.localeCompare(a.key));
}

export default function TeacherLogins() {
  const [days, setDays] = useState<number>(7);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const { data, loading, error } = useApiData<TeacherLoginTiming[]>(() => {
    if (!apiEnabled()) return Promise.resolve([]);
    const to = new Date();
    const from = new Date(to);
    from.setDate(from.getDate() - (days - 1));
    from.setHours(0, 0, 0, 0);
    return listTeacherLoginTimings(from, to);
  }, [], [], { cacheKey: `teacher-logins-${days}` });
  const shown = useMemo(() => data.filter((t) => `${t.name} ${t.email}`.toLowerCase().includes(query.trim().toLowerCase())), [data, query]);
  const active = data.filter((t) => t.loginCount > 0).length;

  return <div>
    <PageHeader eyebrow="Directory" title="Teacher login timings"
      description="When each teacher signed in: first and last sign-in of the day and how many times. Times are shown in your time zone."
      actions={<Link to="../users" relative="path" className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-semibold hover:bg-muted"><Users className="h-4 w-4" />All users</Link>} />
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <div role="tablist" aria-label="Period" className="inline-flex rounded-full bg-muted p-1">
        {RANGES.map((r) => <button key={r.days} role="tab" aria-selected={days === r.days} onClick={() => setDays(r.days)}
          className={`rounded-full px-4 py-1.5 text-xs font-semibold ${days === r.days ? "bg-card text-primary shadow-sm" : "text-muted-foreground"}`}>{r.label}</button>)}
      </div>
      <label className="relative min-w-[14rem] flex-1 sm:max-w-xs">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search teachers by name or email" aria-label="Search teachers"
          className="w-full rounded-full border border-border bg-background py-2 pl-9 pr-3 text-sm" />
      </label>
      <p className="text-sm text-muted-foreground">{active} of {data.length} teachers signed in</p>
    </div>
    {error && <p role="alert" className="mb-4 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">Login timings could not be loaded. Try again in a moment.</p>}
    <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
      {loading && data.length === 0 && <li className="p-6 text-sm text-muted-foreground">Loading…</li>}
      {!loading && shown.length === 0 && <li className="p-6 text-center text-sm text-muted-foreground">No teachers match.</li>}
      {shown.map((t) => {
        const perDay = summariseDays(t.logins);
        const isOpen = open === t.id;
        return <li key={t.id}>
          <button onClick={() => setOpen(isOpen ? null : t.id)} aria-expanded={isOpen} className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-muted/50">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><Clock className="h-4 w-4" /></span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{t.name}{t.status !== "Active" && <span className="ml-2 text-xs font-medium text-muted-foreground">{t.status}</span>}</span>
              <span className="block truncate text-xs text-muted-foreground">{t.email}</span>
            </span>
            <span className="hidden text-right text-xs text-muted-foreground sm:block">
              Last sign-in<br /><span className="font-semibold text-foreground">{t.lastLoginAtUtc ? new Date(t.lastLoginAtUtc).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "Never"}</span>
            </span>
            <span className="w-16 text-right text-sm font-bold tabular-nums">{t.loginCount}<span className="block text-[10px] font-medium text-muted-foreground">sign-ins</span></span>
          </button>
          {isOpen && <div className="border-t border-border bg-muted/30 px-4 py-3">
            {perDay.length === 0 ? <p className="text-sm text-muted-foreground">No sign-ins in this period.</p> : <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1 font-medium">Day</th><th className="font-medium">First</th><th className="font-medium">Last</th><th className="text-right font-medium">Sign-ins</th></tr></thead>
              <tbody>{perDay.map((d) => <tr key={d.key} className="border-t border-border/60">
                <td className="py-1.5">{d.date.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" })}</td>
                <td>{timeText(d.first)}</td><td>{timeText(d.last)}</td><td className="text-right tabular-nums">{d.count}</td></tr>)}</tbody>
            </table>}
          </div>}
        </li>;
      })}
    </ul>
  </div>;
}
