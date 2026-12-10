import { Link } from "react-router-dom";
import { ArrowUpRight, BarChart3, CalendarPlus2, Mic2, ReceiptIndianRupee, Sparkles, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useTenantAiEnabled } from "@/lib/tenantAi";

const actions = [
  { label: "Add students", detail: "People & access", to: "/admin/users", icon: Users, tone: "bg-blue-500/10 text-blue-600 dark:text-blue-400" },
  { label: "Schedule class", detail: "Sessions & delivery", to: "/admin/sessions", icon: CalendarPlus2, tone: "bg-violet-500/10 text-violet-600 dark:text-violet-400" },
  { label: "Collect fees", detail: "Billing & finance", to: "/admin/billing", icon: ReceiptIndianRupee, tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  { label: "Build a report", detail: "Live analytics", to: "/admin/reports", icon: BarChart3, tone: "bg-amber-500/10 text-amber-700 dark:text-amber-400" },
];

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function AdminCommandCenter({ academyName }: { academyName: string }) {
  const aiEnabled = useTenantAiEnabled();
  const openVoiceAgent = () => window.dispatchEvent(new Event("m2m:open-admin-voice"));

  return (
    <section className="relative mb-6 overflow-hidden rounded-[1.75rem] border border-primary/15 bg-[linear-gradient(125deg,hsl(var(--card))_0%,hsl(var(--card))_48%,hsl(var(--primary)/0.10)_100%)] shadow-[0_24px_70px_-42px_hsl(var(--primary)/0.65)]">
      <div aria-hidden className="absolute -right-20 -top-24 h-64 w-64 rounded-full bg-primary/10 blur-3xl" />
      <div aria-hidden className="absolute bottom-0 right-1/3 h-24 w-48 rounded-full bg-brand-accent/10 blur-3xl" />
      <div className="relative grid gap-6 p-5 sm:p-7 xl:grid-cols-[1.05fr_1.4fr] xl:items-center">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-primary">
            <span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-success" /></span>
            Academy command center
          </div>
          <h2 className="mt-3 font-display text-2xl font-extrabold tracking-[-0.035em] text-foreground sm:text-3xl">{greeting()}, your academy is ready.</h2>
          <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">Run {academyName} from one focused workspace. Start a daily workflow and move directly into the tools your team uses most.</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button asChild className="rounded-xl shadow-md shadow-primary/15"><Link to="/admin/operations"><Sparkles className="mr-2 h-4 w-4" />Open operations hub</Link></Button>
            {aiEnabled && <Button variant="outline" className="rounded-xl bg-background/70 backdrop-blur" onClick={openVoiceAgent}><Mic2 className="mr-2 h-4 w-4 text-primary" />Talk to Aira <span className="ml-2 hidden rounded-md border bg-muted/60 px-1.5 py-0.5 text-[10px] text-muted-foreground sm:inline">Alt + V</span></Button>}
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          {actions.map((action) => (
            <Link key={action.to} to={action.to} className="group flex items-center gap-3 rounded-2xl border border-border/70 bg-background/75 p-3.5 backdrop-blur transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:bg-background hover:shadow-lg hover:shadow-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", action.tone)}><action.icon className="h-5 w-5" /></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-foreground">{action.label}</span><span className="block text-xs text-muted-foreground">{action.detail}</span></span>
              <ArrowUpRight className="h-4 w-4 text-muted-foreground/50 transition-all group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary" />
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
