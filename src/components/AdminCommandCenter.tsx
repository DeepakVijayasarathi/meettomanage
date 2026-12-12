import { Link } from "react-router-dom";
import { BarChart3, CalendarPlus2, ReceiptIndianRupee, Users, Workflow } from "lucide-react";

const actions = [
  { label: "Add students", to: "/admin/users", icon: Users },
  { label: "Schedule a class", to: "/admin/sessions", icon: CalendarPlus2 },
  { label: "Collect fees", to: "/admin/billing", icon: ReceiptIndianRupee },
  { label: "Build a report", to: "/admin/reports", icon: BarChart3 },
  { label: "Operations hub", to: "/admin/operations", icon: Workflow },
];

/** The admin's everyday jobs, one click from the dashboard. */
export function AdminCommandCenter() {
  return (
    <nav aria-label="Quick actions" className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
      {actions.map((action) => (
        <Link
          key={action.to}
          to={action.to}
          className="group flex h-11 items-center gap-2.5 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground shadow-soft transition-colors hover:border-primary/40 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <action.icon aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />
          <span className="truncate">{action.label}</span>
        </Link>
      ))}
    </nav>
  );
}
