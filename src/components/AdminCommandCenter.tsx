import { Link } from "react-router-dom";
import { ArrowRight, BarChart3, CalendarPlus2, Mic2, ReceiptIndianRupee, Sparkles, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTenantAiEnabled } from "@/lib/tenantAi";

const actions = [
  { label: "Add students", detail: "People & access", to: "/admin/users", icon: Users },
  { label: "Schedule class", detail: "Sessions & delivery", to: "/admin/sessions", icon: CalendarPlus2 },
  { label: "Collect fees", detail: "Billing & finance", to: "/admin/billing", icon: ReceiptIndianRupee },
  { label: "Build a report", detail: "Live analytics", to: "/admin/reports", icon: BarChart3 },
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
  const today = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

  return (
    <section aria-labelledby="command-center-title" className="mb-6 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-7">
      <div className="grid gap-7 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] xl:items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{today}</p>
          <h2 id="command-center-title" className="mt-2 font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">{greeting()}, welcome back.</h2>
          <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">Run {academyName} from one workspace. Pick a daily task below, or open the operations hub for everything in one place.</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button asChild><Link to="/admin/operations"><Sparkles className="mr-2 h-4 w-4" />Open operations hub</Link></Button>
            {aiEnabled && <Button variant="outline" onClick={openVoiceAgent}><Mic2 className="mr-2 h-4 w-4 text-primary" />Talk to Aira <span className="ml-2 hidden rounded border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground sm:inline">Alt + V</span></Button>}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {actions.map((action) => (
            <Link key={action.to} to={action.to} className="group flex items-center gap-3 rounded-xl border border-border bg-background p-4 transition-colors hover:border-primary/40 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><action.icon className="h-5 w-5" /></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-foreground">{action.label}</span><span className="block text-xs text-muted-foreground">{action.detail}</span></span>
              <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
