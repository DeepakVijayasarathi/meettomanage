import { Link } from "react-router-dom";
import { Smartphone } from "lucide-react";
import { isStandalone } from "@/lib/pwa";
import {
  Award,
  ArrowRight,
  BookOpen,
  CalendarCheck2,
  Flame,
  Info,
  Lock,
  Medal,
  PlayCircle,
  Sparkles,
  Star,
  Trophy,
  Video,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { InlineAlert } from "@/components/InlineAlert";
import { apiEnabled } from "@/lib/api";
import { useBrand } from "@/lib/branding";
import { useApiData } from "@/api/hooks";
import { sessionBelongsToChild } from "@/lib/sessionForChild";
import { useSession } from "@/state/session";
import { getParentDashboard, getParentResources, getParentSchedule } from "@/api/parentPortal";
import { toFrontendSession } from "@/api/sessions";
import { toFrontendResource } from "@/api/resources";
import { getLeaderboard, type ApiLeaderboardEntry } from "@/api/gamification";
import { CHART_PALETTE } from "@/lib/roles";
import { getChildById } from "@/data/children";
import { getSessionsForChild } from "@/data/sessions";
import { getResourcesForBatch } from "@/data/resources";
import { LEADERBOARD_SEED } from "@/features/classroom/classroomData";
import { isCurrent, isJoinable, isRejoin, joinHint } from "@/features/parent/utils";
import { formatDate, formatTimeLabel } from "@/lib/utils";
import { getMitoConfiguration, type MitoConfiguration } from "@/api/mito";
import { useTenantAiEnabled } from "@/lib/tenantAi";

const CHILD_ID = "c-1";
const TODAY = "2026-07-09";

// A true flame-red, not derived from CHART_PALETTE (which has no red) — the one
// deliberate exception among these badges, since "streak" is a fire icon and
// needs to actually read as fire, not as whichever chart color happened to be free.
const STREAK_FLAME_RED = "#DC2626";

const BADGES = [
  { label: "Phonics Star", icon: BookOpen, earned: true, color: CHART_PALETTE[3] },
  { label: "7-Day Streak", icon: Flame, earned: true, color: STREAK_FLAME_RED },
  { label: "Quiz Whiz", icon: Trophy, earned: true, color: CHART_PALETTE[6] },
  { label: "Reading Rocket", icon: Sparkles, earned: false, color: CHART_PALETTE[4] },
  { label: "Perfect Attendance", icon: CalendarCheck2, earned: false, color: CHART_PALETTE[2] },
];

export default function StudentDashboard() {
  // Called unconditionally, before the early return below, so this stays a valid hook order
  // regardless of which branch renders.
  const brand = useBrand();

  // API mode renders the real preview from the parent's own data (children,
  // schedule, leaderboard, resources); the mock learner below is demo-only.
  if (apiEnabled()) {
    return <ApiStudentDashboard />;
  }

  const child = getChildById(CHILD_ID);

  if (!child) return null;

  const firstName = child.name.split(" ")[0];
  const todaySession = getSessionsForChild(child.id).find((s) => s.date === TODAY);
  const totalClasses = child.classesCompleted + child.classesRemaining;
  const progressPercent = totalClasses > 0 ? Math.round((child.classesCompleted / totalClasses) * 100) : 0;

  const leaderboard = [...LEADERBOARD_SEED].sort((a, b) => b.stars - a.stars);
  const myStars = leaderboard.find((l) => l.id === child.id)?.stars ?? 0;
  const myRank = leaderboard.findIndex((l) => l.id === child.id) + 1;

  const resources = getResourcesForBatch(child.batchId).filter((r) => r.type === "book" || r.type === "worksheet");

  const ringCircumference = 2 * Math.PI * 42;
  const ringOffset = ringCircumference - (progressPercent / 100) * ringCircumference;

  return (
    <div className="font-display">
      <PageHeader
        eyebrow="Preview — what your child sees"
        title={`Hey ${firstName}!`}
        description={`This is a live look at the experience ${firstName} gets when he joins a class through your parent account — no separate student login needed.`}
      />

      <div className="mb-6 flex items-start gap-2.5 rounded-xl border border-dashed border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <p>
          Students don&apos;t have their own login at {brand.name} — they always learn through a parent&apos;s account. This screen is
          a demo of that kid-facing view, for sales calls and stakeholder walkthroughs.
        </p>
      </div>

      {!isStandalone() && (
        <Link
          to="/install"
          className="mb-6 flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm font-semibold text-foreground hover:bg-primary/10"
        >
          <Smartphone className="h-5 w-5 shrink-0 text-primary" />
          <span className="flex-1">Install the app on your phone</span>
          <span className="text-primary">Install →</span>
        </Link>
      )}

      {/* Today's class — big, friendly, hard to miss */}
      <Card className="overflow-hidden border-primary/20 bg-gradient-to-br from-primary/10 via-primary/5 to-transparent p-6 sm:p-8">
        {todaySession ? (
          <div className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
            <div className="flex items-start gap-4">
              <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-pop">
                <Video className="h-7 w-7" />
              </span>
              <div>
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-medium text-primary">
                  Today&apos;s Class
                </span>
                <h2 className="mt-2 text-xl font-bold text-foreground sm:text-2xl">{todaySession.title}</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  With {todaySession.teacherName} · {formatTimeLabel(todaySession.startTime)} · {todaySession.duration} minutes
                  {todaySession.childIds.length > 1 && " · with a friend from your batch"}
                </p>
              </div>
            </div>
            <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:items-end">
              {isJoinable(todaySession) ? (
                <Button size="lg" asChild className="w-full sm:w-auto">
                  <Link
                    to={`/parent/live/${todaySession.id}`}
                    state={todaySession.meetingRoomId ? { room: todaySession.meetingRoomId, title: todaySession.title } : undefined}
                  >
                    <Video className="h-4 w-4" />
                    {isRejoin(todaySession) ? "Rejoin" : "Join Class"}
                  </Link>
                </Button>
              ) : (
                <Tooltip>
                  <TooltipTrigger asChild>
                    {/* tabIndex: the Button inside is disabled (so browsers pull it out of
                        the tab order entirely) — without this, the join-hint tooltip a
                        mouse user gets on hover is unreachable by keyboard at all. */}
                    <span tabIndex={0} className="w-full sm:w-auto">
                      <Button size="lg" variant="outline" disabled className="w-full sm:w-auto">
                        <Video className="h-4 w-4" />
                        Join Class
                      </Button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{joinHint(todaySession)}</TooltipContent>
                </Tooltip>
              )}
              <p className="text-center text-xs text-muted-foreground sm:text-right">You can join 10 minutes before it starts</p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 py-4 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Sparkles className="h-7 w-7" />
            </span>
            <h2 className="text-xl font-bold text-foreground">No class today — enjoy the day off!</h2>
            <p className="max-w-md text-sm text-muted-foreground">Check back on your next scheduled day, or explore your books and worksheets below.</p>
          </div>
        )}
      </Card>

      {/* Progress, attendance & stars */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="flex items-center gap-4 p-5">
          <div className="relative h-24 w-24 shrink-0">
            <svg viewBox="0 0 96 96" className="h-24 w-24 -rotate-90">
              <circle cx="48" cy="48" r="42" fill="none" stroke="hsl(var(--muted))" strokeWidth="9" />
              <circle
                cx="48"
                cy="48"
                r="42"
                fill="none"
                stroke={child.avatarColor}
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xl font-bold text-foreground">{progressPercent}%</span>
            </div>
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">Term Progress</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {child.classesCompleted} of {totalClasses} classes done
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">{child.classesRemaining} classes to go</p>
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-foreground">Attendance</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-warning/20 text-warning-foreground">
              <Flame className="h-5 w-5" />
            </span>
          </div>
          <p className="mt-3 text-2xl font-bold text-foreground sm:text-3xl">
            {child.attendancePercent === undefined ? "—" : `${child.attendancePercent}%`}
          </p>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-warning" style={{ width: `${child.attendancePercent ?? 0}%` }} />
          </div>
          <p className="mt-2 text-xs font-medium text-muted-foreground">
            {child.attendancePercent === undefined
              ? "No classes completed yet"
              : child.attendancePercent >= 90
                ? "You're on fire — keep it up! 🔥"
                : "Nice work — every class counts!"}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-foreground">My Stars</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Star className="h-5 w-5" />
            </span>
          </div>
          <p className="mt-3 text-2xl font-bold text-foreground sm:text-3xl">{myStars} ⭐</p>
          <p className="mt-3 text-xs font-medium text-muted-foreground">
            {myRank > 0 ? `Ranked #${myRank} in your batch this month!` : "Earn stars by joining class and acing quizzes."}
          </p>
        </Card>
      </div>

      {/* Leaderboard + badges */}
      <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-4 flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Trophy className="h-[18px] w-[18px]" />
            </span>
            <div>
              <h3 className="text-base font-semibold text-foreground">Batch Leaderboard</h3>
              <p className="text-xs text-muted-foreground">Top stars earned this month</p>
            </div>
          </div>
          <div className="flex flex-col gap-2">
            {leaderboard.map((entry, i) => {
              const isMe = entry.id === child.id;
              const medal = i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : null;
              return (
                <div
                  key={entry.id}
                  className={
                    isMe
                      ? "flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2.5"
                      : "flex items-center gap-3 rounded-xl px-3 py-2.5"
                  }
                >
                  <span className="w-6 shrink-0 text-center text-sm font-bold text-muted-foreground">{medal ?? `#${i + 1}`}</span>
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                    style={{ backgroundColor: entry.color }}
                  >
                    {entry.name.charAt(0)}
                  </span>
                  <p className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">
                    {entry.name} {isMe && <span className="text-primary">(You)</span>}
                  </p>
                  <span className="flex items-center gap-1 text-sm font-bold text-foreground">
                    {entry.stars} <Star className="h-3.5 w-3.5 fill-current text-brand-amber" />
                  </span>
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="p-5">
          <div className="mb-4 flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Medal className="h-[18px] w-[18px]" />
            </span>
            <div>
              <h3 className="text-base font-semibold text-foreground">My Badges</h3>
              <p className="text-xs text-muted-foreground">Collect them all by showing up and joining in!</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {BADGES.map((badge) => (
              <div
                key={badge.label}
                className={
                  badge.earned
                    ? "flex flex-col items-center gap-2 rounded-xl border border-border bg-card px-3 py-4 text-center shadow-card"
                    : "flex flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-muted/30 px-3 py-4 text-center opacity-60"
                }
              >
                <span
                  className="relative flex h-11 w-11 items-center justify-center rounded-full"
                  style={{ backgroundColor: badge.earned ? `${badge.color}1A` : undefined, color: badge.earned ? badge.color : undefined }}
                >
                  {badge.earned ? <badge.icon className="h-5 w-5" /> : <Lock className="h-4 w-4 text-muted-foreground" />}
                </span>
                <p className="text-xs font-semibold leading-tight text-foreground">{badge.label}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Books & worksheets teaser */}
      <Card className="mt-6 p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <BookOpen className="h-[18px] w-[18px]" />
            </span>
            <div>
              <h3 className="text-base font-semibold text-foreground">My Books &amp; Worksheets</h3>
              <p className="text-xs text-muted-foreground">Fresh reading and practice, picked for {firstName}</p>
            </div>
          </div>
          <Button variant="ghost" size="sm" asChild>
            <Link to="/parent/resources">View all</Link>
          </Button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {resources.map((r) => (
            <div key={r.id} className="flex items-start gap-3 rounded-xl border border-border bg-muted/20 p-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-secondary-foreground">
                {r.type === "book" ? <BookOpen className="h-5 w-5" /> : <PlayCircle className="h-5 w-5" />}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground">{r.title}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {r.type === "book" ? "Storybook" : "Worksheet"} · Added {formatDate(r.uploadedOn)}
                </p>
              </div>
            </div>
          ))}
          <Link to="/parent/resources" className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-primary/30 bg-primary/5 p-4 text-center transition hover:border-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <BookOpen className="h-5 w-5 text-primary" />
            <p className="text-xs font-semibold text-primary">Browse the learning library</p>
            <span className="text-2xs text-muted-foreground">Open more books and worksheets</span>
          </Link>
        </div>
      </Card>
    </div>
  );
}

/**
 * The real student view: everything on screen comes from the signed-in parent's
 * own data — child progress from the parent dashboard, today's class from the
 * schedule, stars from the persisted leaderboard, resources from the library.
 * Badges are derived from those real numbers, never seeded.
 */
function ApiStudentDashboard() {
  const tenantAiEnabled = useTenantAiEnabled();
  const { data: mitoConfiguration } = useApiData<MitoConfiguration | null>(() => tenantAiEnabled ? getMitoConfiguration() : Promise.resolve(null), null, null);
  const { children, activeChildId } = useSession();
  const activeChild = children.find((c) => c.id === activeChildId) ?? children[0];

  const { data: dashboard, error: dashboardError } = useApiData(
    () => getParentDashboard(),
    null as Awaited<ReturnType<typeof getParentDashboard>> | null,
    null
  );
  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(dayStart.getTime() + 86400_000);
  const { data: todaySessions } = useApiData(
    () => getParentSchedule(dayStart.toISOString(), dayEnd.toISOString()).then((s) => s.map(toFrontendSession)),
    []
  );
  const { data: leaderboard } = useApiData<ApiLeaderboardEntry[]>(() => getLeaderboard(undefined, 10), []);
  const { data: resources } = useApiData(
    () =>
      getParentResources().then((items) =>
        items.map(toFrontendResource).filter((r) => r.type === "book" || r.type === "worksheet")
      ),
    []
  );

  if (!activeChild) {
    return (
      <div className="font-display">
        <PageHeader
          eyebrow="Preview — what your child sees"
          title="Student View"
          description="A live look at the experience your child gets when they join a class through your parent account."
        />
        <EmptyState
          icon={Sparkles}
          title="No enrolled child yet"
          description="Once your child's enrollment is approved, their classes, stars and badges appear here."
          className="mt-6"
        />
      </div>
    );
  }

  const firstName = activeChild.name.split(" ")[0];
  const summary = dashboard?.children.find((c) => c.childId === activeChild.id);
  const classesCompleted = summary?.classesCompleted ?? 0;
  const classesRemaining = summary?.classesRemaining ?? 0;
  // Undefined (not 0) when this child has no attendance-marked sessions yet -- distinct
  // from a real 0%, and from the vacuous 100% this used to default to server-side.
  const attendancePercent = summary?.attendancePercent == null ? undefined : Math.round(summary.attendancePercent);
  const totalClasses = classesCompleted + classesRemaining;
  const progressPercent = totalClasses > 0 ? Math.round((classesCompleted / totalClasses) * 100) : 0;

  // Demo sessions aren't tied to a specific enrolled child yet (childIds is empty for
  // them); regular batch sessions are scoped to whichever of the parent's children are
  // in that batch — otherwise a sibling's class would show as "today's class" here.
  const mine = todaySessions.filter((s) => sessionBelongsToChild(s, activeChild.id, children));
  // One still to attend comes first; otherwise the one just ended, so "Rejoin" is offered.
  const todaySession =
    mine.find((s) => s.status !== "completed" && isCurrent(s)) ??
    mine.find(isCurrent) ??
    mine.find((s) => s.status === "scheduled" || s.status === "demo");

  const sorted = [...leaderboard].sort((a, b) => b.stars - a.stars);
  const myIndex = sorted.findIndex(
    (e) =>
      e.participantName.toLowerCase() === activeChild.name.toLowerCase() ||
      e.participantName.toLowerCase().startsWith(firstName.toLowerCase())
  );
  const myStars = myIndex >= 0 ? sorted[myIndex].stars : 0;
  const myRank = myIndex + 1;
  // Badges a teacher actually granted live in class (GamificationOverlay/InteractivePanel) —
  // distinct from the fixed achievement grid below, which is derived from other stats and
  // never reflected a teacher's own custom awards.
  const myEarnedBadges = myIndex >= 0 ? sorted[myIndex].badges : [];

  const badges = [
    { label: "First Class", icon: Sparkles, earned: classesCompleted >= 1, color: CHART_PALETTE[4] },
    { label: "Reading Rocket", icon: BookOpen, earned: classesCompleted >= 10, color: CHART_PALETTE[3] },
    { label: "Star Collector", icon: Star, earned: myStars >= 10, color: CHART_PALETTE[6] },
    { label: "Super Streak", icon: Flame, earned: (attendancePercent ?? 0) >= 90 && classesCompleted >= 5, color: STREAK_FLAME_RED },
    { label: "Perfect Attendance", icon: CalendarCheck2, earned: (attendancePercent ?? 0) >= 95 && classesCompleted >= 1, color: CHART_PALETTE[2] },
  ];

  const ringColor = CHART_PALETTE[0];
  const ringCircumference = 2 * Math.PI * 42;
  const ringOffset = ringCircumference - (progressPercent / 100) * ringCircumference;

  return (
    <div className="font-display">
      <PageHeader
        eyebrow="Preview — what your child sees"
        title={`Hey ${firstName}! 👋`}
        description={`A live look at the experience ${firstName} gets when they join a class through your parent account — no separate student login needed.`}
      />

      {dashboardError && (
        <InlineAlert variant="warning" className="mb-4">
          Could not load {firstName}'s progress ({dashboardError}) — the stats below may be incomplete.
        </InlineAlert>
      )}

      {tenantAiEnabled && mitoConfiguration?.enabled !== false && <Link to="/student/mito" className="mb-6 block rounded-xl focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2">
        <div className="flex items-center gap-4 rounded-xl bg-primary p-5 text-primary-foreground transition-colors hover:bg-primary/90 sm:p-6">
          <span className="flex h-14 w-16 shrink-0 items-center justify-center rounded-xl bg-white/95 text-primary"><Sparkles className="h-7 w-7" /></span>
          <div className="min-w-0 flex-1"><p className="text-xl font-bold">Learn with {mitoConfiguration?.displayName || "Mito"}</p><p className="text-sm text-primary-foreground/90">{mitoConfiguration?.chatEnabled === false ? "Practise with approved quizzes." : "Ask a doubt, build today's plan, or review a mistake."}</p></div>
          <ArrowRight className="h-5 w-5 shrink-0" />
        </div>
      </Link>}

      {/* Today's class */}
      <Card className="overflow-hidden border-primary/20 bg-gradient-to-br from-primary/10 via-primary/5 to-transparent p-6 sm:p-8">
        {todaySession ? (
          <div className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
            <div className="flex items-start gap-4">
              <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-pop">
                <Video className="h-7 w-7" />
              </span>
              <div>
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-medium text-primary">
                  Today&apos;s Class
                </span>
                <h2 className="mt-2 text-xl font-bold text-foreground sm:text-2xl">{todaySession.title}</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  With {todaySession.teacherName} · {formatTimeLabel(todaySession.startTime)} · {todaySession.duration} minutes
                </p>
              </div>
            </div>
            <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:items-end">
              {isJoinable(todaySession) ? (
                <Button size="lg" asChild className="w-full sm:w-auto">
                  {/* Same /parent/live route + route-state shape the demo dashboard and
                      parent/Schedule.tsx use — LiveClassroom reads state.room to join
                      directly, so this no longer forces an extra trip through Schedule. */}
                  <Link
                    to={`/parent/live/${todaySession.id}`}
                    state={todaySession.meetingRoomId ? { room: todaySession.meetingRoomId, title: todaySession.title } : undefined}
                  >
                    <Video className="h-4 w-4" />
                    {isRejoin(todaySession) ? "Rejoin" : "Join Class"}
                  </Link>
                </Button>
              ) : (
                <Tooltip>
                  <TooltipTrigger asChild>
                    {/* tabIndex: the Button inside is disabled (so browsers pull it out of
                        the tab order entirely) — without this, the join-hint tooltip a
                        mouse user gets on hover is unreachable by keyboard at all. */}
                    <span tabIndex={0} className="w-full sm:w-auto">
                      <Button size="lg" variant="outline" disabled className="w-full sm:w-auto">
                        <Video className="h-4 w-4" />
                        Join Class
                      </Button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{joinHint(todaySession)}</TooltipContent>
                </Tooltip>
              )}
              <p className="text-center text-xs text-muted-foreground sm:text-right">You can join 10 minutes before it starts</p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 py-4 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Sparkles className="h-7 w-7" />
            </span>
            <h2 className="text-xl font-bold text-foreground">No class today — enjoy the day off!</h2>
            <p className="max-w-md text-sm text-muted-foreground">Check back on your next scheduled day, or explore your books and worksheets below.</p>
          </div>
        )}
      </Card>

      {/* Progress, attendance & stars */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="flex items-center gap-4 p-5">
          <div className="relative h-24 w-24 shrink-0">
            <svg viewBox="0 0 96 96" className="h-24 w-24 -rotate-90">
              <circle cx="48" cy="48" r="42" fill="none" stroke="hsl(var(--muted))" strokeWidth="9" />
              <circle
                cx="48"
                cy="48"
                r="42"
                fill="none"
                stroke={ringColor}
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xl font-bold text-foreground">{progressPercent}%</span>
            </div>
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">Term Progress</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {classesCompleted} of {totalClasses} classes done
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">{classesRemaining} classes to go</p>
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-foreground">Attendance</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-warning/20 text-warning-foreground">
              <Flame className="h-5 w-5" />
            </span>
          </div>
          <p className="mt-3 text-2xl font-bold text-foreground sm:text-3xl">
            {attendancePercent === undefined ? "—" : `${attendancePercent}%`}
          </p>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-warning" style={{ width: `${attendancePercent ?? 0}%` }} />
          </div>
          <p className="mt-2 text-xs font-medium text-muted-foreground">
            {attendancePercent === undefined
              ? "No classes completed yet"
              : attendancePercent >= 90
                ? "You're on fire — keep it up! 🔥"
                : "Nice work — every class counts!"}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-foreground">My Stars</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Star className="h-5 w-5" />
            </span>
          </div>
          <p className="mt-3 text-2xl font-bold text-foreground sm:text-3xl">{myStars} ⭐</p>
          <p className="mt-3 text-xs font-medium text-muted-foreground">
            {myRank > 0 ? `Ranked #${myRank} on the leaderboard!` : "Earn stars by joining class and acing quizzes."}
          </p>
        </Card>
      </div>

      {/* Leaderboard + badges */}
      <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-4 flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Trophy className="h-[18px] w-[18px]" />
            </span>
            <div>
              <h3 className="text-base font-semibold text-foreground">Leaderboard</h3>
              <p className="text-xs text-muted-foreground">Top stars earned in live classes</p>
            </div>
          </div>
          {sorted.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No stars awarded yet — they&apos;re earned live in class.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {sorted.map((entry, i) => {
                const isMe = i === myIndex;
                const medal = i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : null;
                return (
                  <div
                    key={`${entry.participantName}-${i}`}
                    className={
                      isMe
                        ? "flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2.5"
                        : "flex items-center gap-3 rounded-xl px-3 py-2.5"
                    }
                  >
                    <span className="w-6 shrink-0 text-center text-sm font-bold text-muted-foreground">{medal ?? `#${i + 1}`}</span>
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                      style={{ backgroundColor: CHART_PALETTE[i % CHART_PALETTE.length] }}
                    >
                      {entry.participantName.charAt(0)}
                    </span>
                    <p className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">
                      {entry.participantName} {isMe && <span className="text-primary">(You)</span>}
                    </p>
                    <span className="flex items-center gap-1 text-sm font-bold text-foreground">
                      {entry.stars} <Star className="h-3.5 w-3.5 fill-current text-brand-amber" />
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <div className="mb-4 flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Medal className="h-[18px] w-[18px]" />
            </span>
            <div>
              <h3 className="text-base font-semibold text-foreground">My Badges</h3>
              <p className="text-xs text-muted-foreground">Collect them all by showing up and joining in!</p>
            </div>
          </div>
          {myEarnedBadges.length > 0 && (
            <div className="mb-4 flex flex-wrap gap-2 border-b border-border pb-4">
              {myEarnedBadges.map((label) => (
                <span
                  key={label}
                  className="flex items-center gap-1.5 rounded-full bg-brand-amber/15 px-3 py-1.5 text-xs font-semibold text-brand-amber"
                >
                  <Award className="h-3.5 w-3.5" /> {label}
                </span>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {badges.map((badge) => (
              <div
                key={badge.label}
                className={
                  badge.earned
                    ? "flex flex-col items-center gap-2 rounded-xl border border-border bg-card px-3 py-4 text-center shadow-card"
                    : "flex flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-muted/30 px-3 py-4 text-center opacity-60"
                }
              >
                <span
                  className="relative flex h-11 w-11 items-center justify-center rounded-full"
                  style={{ backgroundColor: badge.earned ? `${badge.color}1A` : undefined, color: badge.earned ? badge.color : undefined }}
                >
                  {badge.earned ? <badge.icon className="h-5 w-5" /> : <Lock className="h-4 w-4 text-muted-foreground" />}
                </span>
                <p className="text-xs font-semibold leading-tight text-foreground">{badge.label}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Books & worksheets */}
      <Card className="mt-6 p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <BookOpen className="h-[18px] w-[18px]" />
            </span>
            <div>
              <h3 className="text-base font-semibold text-foreground">My Books &amp; Worksheets</h3>
              <p className="text-xs text-muted-foreground">Fresh reading and practice, picked for {firstName}</p>
            </div>
          </div>
          <Button variant="ghost" size="sm" asChild>
            <Link to="/parent/resources">View all</Link>
          </Button>
        </div>
        {resources.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No books or worksheets shared yet — they appear here as teachers add them.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {resources.slice(0, 5).map((r) => (
              <div key={r.id} className="flex items-start gap-3 rounded-xl border border-border bg-muted/20 p-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-secondary-foreground">
                  {r.type === "book" ? <BookOpen className="h-5 w-5" /> : <PlayCircle className="h-5 w-5" />}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">{r.title}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {r.type === "book" ? "Storybook" : "Worksheet"} · Added {formatDate(r.uploadedOn)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
