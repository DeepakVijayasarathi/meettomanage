import { NavLink } from "react-router-dom";
import { BookOpenCheck, CalendarClock, LayoutDashboard, Menu, Sparkles, Trophy, Users, Gamepad2, type LucideIcon } from "lucide-react";
import type { NavSection } from "@/lib/nav";
import { cn } from "@/lib/utils";

const TABS: Record<string, { to: string; label: string; icon: LucideIcon }[]> = {
  parent: [
    { to: "/parent", label: "Home", icon: LayoutDashboard },
    { to: "/parent/schedule", label: "Classes", icon: CalendarClock },
    { to: "/parent/homework", label: "Homework", icon: BookOpenCheck },
  ],
  teacher: [
    { to: "/teacher", label: "Home", icon: LayoutDashboard },
    { to: "/teacher/classes", label: "Classes", icon: CalendarClock },
    { to: "/teacher/students", label: "Students", icon: Users },
  ],
  student: [
    { to: "/student", label: "Learn", icon: Sparkles },
    { to: "/student/games", label: "Games", icon: Gamepad2 },
    { to: "/student/leaderboard", label: "Ranks", icon: Trophy },
  ],
};

/** The tabs a role gets, limited to pages its menu actually offers (plan and permissions apply). */
export function appTabs(role: string, sections: NavSection[]) {
  const allowed = new Set(sections.flatMap((s) => s.items.map((i) => i.to)));
  return (TABS[role] ?? []).filter((t) => allowed.has(t.to));
}

/** Phone-style bottom navigation, shown in the installed app only. */
export function AppTabBar({ tabs, onMore }: { tabs: ReturnType<typeof appTabs>; onMore: () => void }) {
  const item = "flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium";
  return (
    <nav aria-label="App tabs" className="fixed inset-x-0 bottom-0 z-30 flex border-t bg-card pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden">
      {tabs.map(({ to, label, icon: Icon }) => (
        <NavLink key={to} to={to} end className={({ isActive }) => cn(item, isActive ? "text-primary" : "text-muted-foreground")}>
          <Icon className="h-5 w-5" /> {label}
        </NavLink>
      ))}
      <button type="button" onClick={onMore} className={cn(item, "text-muted-foreground")}>
        <Menu className="h-5 w-5" /> Menu
      </button>
    </nav>
  );
}
