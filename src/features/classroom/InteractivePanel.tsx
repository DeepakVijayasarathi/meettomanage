import { useCallback, useEffect, useRef, useState } from "react";
import { CloudOff, Hand, Loader2, PencilRuler, Presentation, Sparkles, Star, Trophy, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { CHART_PALETTE } from "@/lib/roles";
import { ClassroomHubClient, type ClassroomHubState, type HubGameTurn, type HubParticipant } from "@/lib/classroomHub";
import { parseGameState, type GameShare, type GameState } from "./gameTurn";
import { postEngagement } from "@/api/engagement";
import { getLeaderboard, postAward } from "@/api/gamification";
import { getQuizQuestionsForSession } from "@/api/quizQuestions";
import { getWhiteboardActivitiesForSession, type ApiWhiteboardActivity } from "@/api/whiteboardActivities";
import Whiteboard, { type BoardOp } from "./Whiteboard";
import { useToast } from "@/hooks/use-toast";
import PresentationViewer, { type PresentationViewerHandle } from "./PresentationViewer";
import { isSlideMarkOp, SlideMarksStore, type SlideMarkOp } from "./slideMarks";
import QuizOverlay from "./QuizOverlay";
import type { LeaderboardEntry, QuizQuestion } from "./classroomData";

type PanelTab = "board" | "slides" | "quiz" | "stars" | "people";

interface InteractivePanelProps {
  /** The panel is closed but still mounted: its games must not be heard. */
  hidden?: boolean;
  /** Goes up by one each time the header's Games button is pressed. */
  gamesRequest?: number;
  /** Whether this academy has the kids' games, so the header can offer the button. */
  onGamesAvailable?: (available: boolean) => void;
  sessionId: string;
  mode: "teacher" | "student";
  displayName: string;
  /** Set only by the Jibri recording-observer page (RecordingObserver.tsx via JitsiLive.tsx),
   *  whose anonymous session has no real access token — authenticates the hub connection with
   *  this short-lived CreateRecordingObserverHubToken instead. */
  hubToken?: string;
  /** Bubble a celebration up so it overlays the video, not just the panel. */
  onCelebrate: (message?: string) => void;
  /** Live leaderboard for the celebration overlay. */
  onLeaderboard: (entries: LeaderboardEntry[]) => void;
  /** Hands the host a class-wide celebrate sender (hub broadcast, local fallback), and a
   *  raise-hand sender the host can forward its own hand-raise UI (e.g. Jitsi's native
   *  toolbar button) into — this panel owns the hub connection, so it's the only place
   *  that can actually send "RaiseHand" and reach the rest of the class. */
  onReady?: (senders: {
    celebrateAll: (message?: string) => void;
    raiseHand: (raised: boolean) => void;
    /** Teacher-only: broadcasts one annotation op drawn over the video stage. */
    sendAnnotation: (opJson: string) => void;
    /** Teacher-only: broadcasts the participant she just pinned/spotlighted in her own
     *  Jitsi view (or null on unpin) so every student's view follows along. */
    setPinned: (participantId: string | null) => void;
    /** Teacher-only: asks every student's client to mute its own microphone. Returns false
     *  when the hub isn't connected, so the caller can fall back to Jitsi's own mute. */
    muteAll: () => boolean;
  }) => void;
  /** Fires for every annotation op relayed from the teacher over the hub, so the host
   *  (JitsiLive, which owns the video-stage overlay this panel has no access to) can
   *  paint it. This panel owns the hub connection, so it's the only place that can
   *  actually receive "Annotation" broadcasts. */
  onAnnotation?: (opJson: string) => void;
  /** Student side: the teacher gave or took back the pen (also used on slides and shared screens). */
  onBoardAccessChange?: (allowed: boolean) => void;
  /** Whiteboard full-screen state, so the host can float the video above the board. */
  onBoardMaximizedChange?: (maximized: boolean) => void;
  /** Fires whenever the teacher's pinned/spotlighted participant changes (or clears), so
   *  the host (JitsiLive, which owns the actual Jitsi iframe API this panel has no access
   *  to) can call `pinParticipant` on this viewer's own connection to match. This panel
   *  owns the hub connection, so it's the only place that can actually receive "Pinned"
   *  broadcasts. */
  onPinChanged?: (participantId: string | null) => void;
  /** Fires when the teacher asks everyone to mute - the host (JitsiLive) owns the Jitsi
   *  iframe API this panel has no access to, so it mutes this viewer's own microphone. */
  onMuteAllRequested?: () => void;
  /** Fires when an admin broadcasts a deploy notice over the hub (see
   *  MonitoringController.BroadcastReload) — the host (JitsiLive) owns the banner UI
   *  this panel has no space for. This panel owns the hub connection, so it's the only
   *  place that can actually receive "ReloadRequested" broadcasts. */
  onReloadRequested?: (message: string) => void;
  /** Fires when the backend authorizes an admin-team member to join this class (see
   *  SessionsController.GetJitsiJoin) — the host (JitsiLive) admits their lobby knock. */
  onStaffJoining?: (displayName: string, isTeacher?: boolean) => void;
  /** Fires when a parent/student is authorized to join and is about to wait at the door. */
  onParticipantArriving?: (displayName: string) => void;
  /** Student side: the teacher just started something the class should look at (a quiz, a
   *  slide change, the board, or board access for this student). The host keeps the panel
   *  closed by default, Meet/Zoom-style, and opens it on this. */
  onTeacherActivity?: (what: "quiz" | "slides" | "board") => void;
  /** This person is inside the call, not still on the join screen or in the waiting room. */
  inCall?: boolean;
  /** Seconds the class timer has run, from the server. */
  onClassTimer?: (elapsedSeconds: number) => void;
}

// Board ops replayed right after (re)connecting are history, not something happening now.
const BOARD_REPLAY_GRACE_MS = 5000;

/**
 * Real-time interactive layer beside the Jitsi call: shared whiteboard, live
 * quiz with a class leaderboard, roster with hand-raise, and teacher-granted
 * board access — all synced through the classroom SignalR hub. If the hub is
 * unreachable everything still renders locally (the call itself is unaffected).
 */
export default function InteractivePanel({ sessionId, mode, displayName, hubToken, onCelebrate, onLeaderboard, onReady, onAnnotation, onBoardAccessChange, onBoardMaximizedChange, onPinChanged, onMuteAllRequested, onReloadRequested, onStaffJoining, onParticipantArriving, onTeacherActivity, inCall, onClassTimer, gamesRequest, onGamesAvailable, hidden }: InteractivePanelProps) {
  const [tab, setTab] = useState<PanelTab>("board");
  const { toast } = useToast();
  const onTeacherActivityRef = useRef(onTeacherActivity);
  onTeacherActivityRef.current = onTeacherActivity;
  const connectedAtRef = useRef(0);
  // Set when the teacher starts presenting and this student hasn't looked yet.
  const [slidesWaiting, setSlidesWaiting] = useState(false);
  const slidesAnnounced = useRef(false);
  // Students follow the teacher to a quiz or the board she just started; the teacher picks her own
  // tab. Slides are never opened for them: they are told once, and open the tab when they want to.
  const followTeacher = (what: "quiz" | "slides" | "board") => {
    if (mode === "teacher") return;
    if (what === "slides") {
      setSlidesWaiting(true);
      if (!slidesAnnounced.current) {
        slidesAnnounced.current = true;
        toast({ title: "The teacher is presenting slides", description: "Open Interactive, then Slides, to see them." });
      }
      return;
    }
    setTab(what);
    onTeacherActivityRef.current?.(what);
  };
  const [hubState, setHubState] = useState<ClassroomHubState>("disconnected");
  const [hubDetail, setHubDetail] = useState<string | null>(null);
  // Bumping this re-runs the connect effect below, standing up a brand new hub connection.
  // Needed because an initial connect that fails (start() throwing) is never retried by
  // SignalR itself — only drops after a successful start are. Bumped by the Retry button in
  // the disconnected banner below, and automatically by the auto-retry effect further down.
  const [retryToken, setRetryToken] = useState(0);
  const [roster, setRoster] = useState<HubParticipant[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [quizActive, setQuizActive] = useState(false);
  const [syncedIndex, setSyncedIndex] = useState<number | null>(null);
  // This class's resolved quiz bank (this course's own questions, falling back to its
  // department's shared ones) — replaces what used to be one hardcoded set every class
  // shared regardless of subject. Empty until it loads, or if nothing's configured yet.
  const [questionBank, setQuestionBank] = useState<QuizQuestion[]>([]);
  // This class's resolved whiteboard activity bank, same course-then-department fallback as
  // the quiz bank above — replaces what used to be one hardcoded fruit/letter/hotspot set
  // every class shared regardless of subject.
  const [activityBank, setActivityBank] = useState<ApiWhiteboardActivity[]>([]);
  // Real per-option answer counts for the current question, built from the hub's own
  // QuizAnswer broadcasts — replaces a formula that fabricated plausible-looking numbers.
  const [quizTally, setQuizTally] = useState<Record<number, number[]>>({});
  // Students draw only when the teacher grants access; teachers always can.
  const [boardAllowed, setBoardAllowed] = useState(false);
  const onBoardAccessChangeRef = useRef(onBoardAccessChange);
  onBoardAccessChangeRef.current = onBoardAccessChange;
  useEffect(() => onBoardAccessChangeRef.current?.(boardAllowed), [boardAllowed]);
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const [grantedIds, setGrantedIds] = useState<Set<string>>(new Set());
  // Brief "Given!" confirmation on the button just clicked — giving a star is otherwise
  // fire-and-forget (postAward never throws; the hub send is a no-op while disconnected),
  // so without this the teacher has no feedback at all that the click did anything.
  const [justAwardedId, setJustAwardedId] = useState<string | null>(null);

  const hubRef = useRef<ClassroomHubClient | null>(null);
  const [gameTurn, setGameTurn] = useState<HubGameTurn | null>(null);
  const [gameState, setGameState] = useState<GameState | null>(null);
  // Off until the server says this academy has it.
  const [giveTurnEnabled, setGiveTurnEnabled] = useState(false);
  const [openGames, setOpenGames] = useState(false);
  useEffect(() => { onGamesAvailable?.(giveTurnEnabled); }, [giveTurnEnabled, onGamesAvailable]);
  useEffect(() => {
    if (!gamesRequest) return;
    setTab("board");
    hubRef.current?.setTeacherActivity("board");
    setOpenGames(true);
  }, [gamesRequest]);
  const boardHandlers = useRef(new Set<(op: BoardOp) => void>());
  const presentationRef = useRef<PresentationViewerHandle>(null);
  // Marks on presented slides live here, not in the Slides tab (which unmounts when another tab
  // is picked) -- see SlideMarksStore.
  const slideMarksRef = useRef<SlideMarksStore | null>(null);
  if (!slideMarksRef.current) slideMarksRef.current = new SlideMarksStore();
  const slideMarks = slideMarksRef.current;

  useEffect(() => {
    if (mode === "student" && inCall && hubState === "connected") hubRef.current?.studentEntered();
  }, [mode, inCall, hubState]);

  useEffect(() => {
    const client = new ClassroomHubClient(sessionId, hubToken);
    hubRef.current = client;
    let disposed = false;

    client
      .connect(displayName, {
        roster: (participants) => setRoster(participants),
        gameFeatures: (enabled) => setGiveTurnEnabled(enabled),
        gameState: (json) => setGameState(parseGameState(json)),
        gameTurn: (turn) => {
          setGameTurn(turn);
          if (!turn) setGameState(null);
          else followTeacher("board");
        },
        classTimer: (seconds) => onClassTimer?.(seconds),
        board: (opJson) => {
          try {
            const op = JSON.parse(opJson) as BoardOp | SlideMarkOp;
            // Slide marks share the Board channel (and its late-join replay) with the whiteboard.
            if (isSlideMarkOp(op)) slideMarks.apply(op);
            else {
              boardHandlers.current.forEach((handler) => handler(op));
              if (op.kind !== "reset" && Date.now() - connectedAtRef.current > BOARD_REPLAY_GRACE_MS) followTeacher("board");
            }
          } catch {
            /* malformed op from a stale client — ignore */
          }
        },
        quizStarted: (questionIndex) => {
          setSyncedIndex(questionIndex);
          setQuizActive(true);
          // Fresh tally for this question, even on a relaunch of the same index.
          setQuizTally((prev) => ({ ...prev, [questionIndex]: [] }));
          followTeacher("quiz");
        },
        quizEnded: () => setQuizActive(false),
        quizAnswer: (_name, questionIndex, selectedIndex) => {
          setQuizTally((prev) => {
            const counts = [...(prev[questionIndex] ?? [])];
            counts[selectedIndex] = (counts[selectedIndex] ?? 0) + 1;
            return { ...prev, [questionIndex]: counts };
          });
        },
        leaderboard: (entries) => {
          const mapped: LeaderboardEntry[] = entries.map((entry, i) => ({
            id: entry.name,
            name: entry.name,
            color: CHART_PALETTE[i % CHART_PALETTE.length],
            stars: entry.stars,
          }));
          setLeaderboard(mapped);
          onLeaderboard(mapped);
        },
        celebrate: (message) => onCelebrate(message ?? undefined),
        boardAccess: (allowed) => {
          setBoardAllowed(allowed);
          if (!allowed) return;
          toast({ title: "You have the pen", description: "You can draw on the board, the slides and the shared screen." });
          // Someone following the slides stays on them: that is what they were given the pen for.
          if (tabRef.current !== "slides") followTeacher("board");
        },
        annotation: (opJson) => onAnnotation?.(opJson),
        slide: (pageIndex) => {
          presentationRef.current?.applyRemoteSlide(pageIndex);
          followTeacher("slides");
        },
        teacherActivity: followTeacher,
        pinned: (participantId) => onPinChanged?.(participantId),
        muteAll: () => onMuteAllRequested?.(),
        reloadRequested: (message) => onReloadRequested?.(message),
        staffJoining: (name, isTeacher) => onStaffJoining?.(name, isTeacher),
        participantArriving: (name) => onParticipantArriving?.(name),
        resync: () => {
          // Sent again on re-join if a game is still being shared.
          setGameTurn(null);
          setGameState(null);
          boardHandlers.current.forEach((handler) => handler({ kind: "reset" }));
          // Rebuilt from the same Board history replay as the whiteboard.
          slideMarks.reset();
          // The server revokes a board grant when the old connection drops (grants are per
          // connection id), so don't keep showing drawing tools it will now silently ignore —
          // the teacher re-grants from the People tab against the new connection.
          setBoardAllowed(false);
        },
      }, (state, detail) => {
        if (!disposed) {
          setHubState(state);
          setHubDetail(detail ?? null);
        }
      })
      .then((ok) => {
        if (disposed) return;
        connectedAtRef.current = Date.now();
        setHubState(ok ? "connected" : "disconnected");
        // Broadcast when connected (the hub echoes back to the sender); local-only otherwise.
        onReady?.({
          celebrateAll: (message) => {
            if (client.connected) client.celebrate(message);
            else onCelebrate(message);
          },
          // No local fallback here (unlike celebrateAll) — a raised hand only means
          // anything once it's reached the roster the rest of the class actually sees.
          raiseHand: (raised) => {
            if (client.connected) client.raiseHand(raised);
          },
          sendAnnotation: (opJson) => {
            if (client.connected) client.sendAnnotation(opJson);
          },
          setPinned: (participantId) => {
            if (client.connected) client.setPinned(participantId);
          },
          muteAll: () => {
            if (!client.connected) return false;
            client.muteAll();
            return true;
          },
        });
      });

    return () => {
      disposed = true;
      hubRef.current = null;
      client.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, retryToken]);

  // Keep retrying a failed connect in the background instead of waiting on the Retry button:
  // a child on a tablet won't press it and the Jibri recording observer can't, so a hub that
  // was briefly unreachable at join time otherwise left the board and annotations missing for
  // them (and from the recording) for the whole class. hubDetail is only set once a connect
  // attempt has actually failed, so this never fires during the very first attempt; the two
  // failures a retry can't fix (no access, bad session id) are left to the banner.
  useEffect(() => {
    if (hubState !== "disconnected" || !hubDetail) return;
    if (hubDetail.includes("don't have access") || hubDetail.includes("id looks wrong")) return;
    const timer = setTimeout(() => {
      setHubState("reconnecting");
      setHubDetail(null);
      setRetryToken((t) => t + 1);
    }, 10000);
    return () => clearTimeout(timer);
  }, [hubState, hubDetail]);

  // Seed the leaderboard from persisted awards (covers rejoin/reconnect); the hub
  // stream overwrites it as new answers come in.
  useEffect(() => {
    let cancelled = false;
    getLeaderboard(sessionId)
      .then((entries) => {
        if (cancelled || entries.length === 0) return;
        setLeaderboard((current) => {
          if (current.length > 0) return current; // hub already delivered fresher state
          const mapped: LeaderboardEntry[] = entries.map((entry, i) => ({
            id: entry.participantName,
            name: entry.participantName,
            color: CHART_PALETTE[i % CHART_PALETTE.length],
            stars: entry.stars,
          }));
          onLeaderboard(mapped);
          return mapped;
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  // Resolved once per class: this course's own quiz questions, falling back to its
  // department's shared set (or empty if nothing's configured — QuizOverlay shows an
  // honest "no questions yet" state rather than crashing on an empty bank).
  useEffect(() => {
    let cancelled = false;
    getQuizQuestionsForSession(sessionId)
      .then((questions) => {
        if (cancelled) return;
        setQuestionBank(
          questions.map((q) => ({
            id: q.id,
            prompt: q.prompt,
            options: q.options.map((o) => o.text),
            correctIndex: q.options.findIndex((o) => o.isCorrect),
          }))
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  // Same resolution rule as the quiz bank above (or empty if nothing's configured yet —
  // WhiteboardActivity shows an honest "no activities yet" state rather than falling back
  // to hardcoded content).
  useEffect(() => {
    let cancelled = false;
    getWhiteboardActivitiesForSession(sessionId)
      .then((activities) => {
        if (!cancelled) setActivityBank(activities);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  const subscribeBoardOps = useCallback((handler: (op: BoardOp) => void) => {
    boardHandlers.current.add(handler);
    return () => {
      boardHandlers.current.delete(handler);
    };
  }, []);

  const sendSlideMark = useCallback(
    (op: SlideMarkOp) => {
      slideMarks.apply(op);
      hubRef.current?.sendBoard(JSON.stringify(op));
    },
    [slideMarks]
  );

  const broadcastBoardOp = useCallback((op: BoardOp) => {
    hubRef.current?.sendBoard(JSON.stringify(op));
  }, []);

  function launchQuiz() {
    setQuizActive(true);
    setSyncedIndex(0);
    hubRef.current?.startQuiz(0);
  }

  function endQuiz() {
    setQuizActive(false);
    hubRef.current?.endQuiz();
  }

  function toggleBoardAccess(participant: HubParticipant) {
    // send() itself silently no-ops while the hub is down (see ClassroomHubClient), so
    // without this check the button flips to "Board on" even though the grant never
    // reached the student — the "Working locally"/"Reconnecting" chip above the roster
    // already tells the teacher why nothing happened, so no separate error needed here.
    if (!hubRef.current?.connected) return;
    const next = !grantedIds.has(participant.connectionId);
    setGrantedIds((prev) => {
      const set = new Set(prev);
      if (next) set.add(participant.connectionId);
      else set.delete(participant.connectionId);
      return set;
    });
    hubRef.current.setBoardAccess(participant.connectionId, next);
  }

  /**
   * Manual, ad-hoc star for a named student — the counterpart to the automatic
   * quiz-correct-answer / whiteboard-mini-game-completion paths, for rewarding
   * participation that doesn't happen to run through either of those (answered well
   * verbally, helped a classmate, etc.). Same durable-record-then-live-bump order as
   * every other award in this panel: postAward persists it (and auto-grants a
   * milestone server-side if it crosses a threshold) independent of whether the hub
   * is even connected; awardStarTo only refreshes what the class sees live right now.
   */
  function giveStar(participant: HubParticipant) {
    postAward(sessionId, participant.name, "Star");
    hubRef.current?.awardStarTo(participant.name);
    setJustAwardedId(participant.connectionId);
    setTimeout(() => setJustAwardedId((current) => (current === participant.connectionId ? null : current)), 1500);
  }

  const canDraw = mode === "teacher" || boardAllowed;

  const gameShare: GameShare = {
    turn: gameTurn,
    state: gameState,
    myTurn: !!gameTurn?.connectionId && gameTurn.connectionId === hubRef.current?.connectionId,
    players: roster.filter((p) => p.role === "student"),
    connected: hubState === "connected",
    give: (connectionId, state) => {
      hubRef.current?.setGameTurn(true, connectionId);
      hubRef.current?.sendGameState(JSON.stringify(state));
      setGameState(state);
    },
    stop: () => hubRef.current?.setGameTurn(false, null),
    update: (state) => {
      setGameState(state);
      hubRef.current?.sendGameState(JSON.stringify(state));
    },
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Panel title bar: gives the Interactive panel its own identity (matching the
          rounded card it now sits inside) and a persistent, always-visible hub-status
          chip — previously that signal only appeared conditionally above the tab list,
          in the same spot the reconnecting/disconnected text still lives below it. */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-call-ink/10 bg-call-ink/[0.03] px-3 py-2.5">
        <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-call-ink/50">
          <Sparkles className="h-3.5 w-3.5 text-brand-orange-ink" /> Interactive
        </span>
        <span
          role="status"
          className={cn(
            "flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
            hubState === "connected" && "bg-brand-green/15 text-brand-green",
            hubState === "reconnecting" && "bg-brand-amber/15 text-call-warn",
            hubState === "disconnected" && "bg-call-ink/10 text-call-ink/60"
          )}
        >
          {hubState === "connected" && (
            <>
              <span className="h-1.5 w-1.5 rounded-full bg-brand-green" /> Live
            </>
          )}
          {hubState === "reconnecting" && (
            <>
              <Loader2 className="h-3 w-3 animate-spin" /> Reconnecting
            </>
          )}
          {hubState === "disconnected" && (
            <>
              <CloudOff className="h-3 w-3" /> Working locally
            </>
          )}
        </span>
      </div>
      <Tabs value={tab} onValueChange={(value) => {
        const next = value as PanelTab;
        setTab(next);
        if (next === "slides") setSlidesWaiting(false);
        if (mode === "teacher" && (next === "board" || next === "slides" || next === "quiz")) {
          hubRef.current?.setTeacherActivity(next);
        }
      }} className="flex h-full min-h-0 flex-col">
        <div className="shrink-0 border-b border-call-ink/10 bg-call-ink/[0.02] p-2">
          <TabsList className="w-full gap-1 rounded-full bg-call-ink/5 p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <TabsTrigger
              value="board"
              className="flex-1 gap-1 rounded-full px-2 text-xs text-call-ink/60 sm:text-sm lg:text-xs min-w-0 [&:not([data-state=active])>svg]:hidden data-[state=active]:bg-brand-orange-deep data-[state=active]:text-white data-[state=active]:shadow-md data-[state=active]:shadow-brand-orange/25"
            >
              <PencilRuler className="h-3.5 w-3.5" /> Board
            </TabsTrigger>
            <TabsTrigger
              value="slides"
              className="flex-1 gap-1 rounded-full px-2 text-xs text-call-ink/60 sm:text-sm lg:text-xs min-w-0 [&:not([data-state=active])>svg]:hidden data-[state=active]:bg-brand-orange-deep data-[state=active]:text-white data-[state=active]:shadow-md data-[state=active]:shadow-brand-orange/25"
            >
              <Presentation className="h-3.5 w-3.5" /> Slides
              {slidesWaiting && tab !== "slides" && <span className="h-2 w-2 rounded-full bg-brand-orange-deep" role="status" aria-label="The teacher is presenting" />}
            </TabsTrigger>
            <TabsTrigger
              value="quiz"
              className="flex-1 gap-1 rounded-full px-2 text-xs text-call-ink/60 sm:text-sm lg:text-xs min-w-0 [&:not([data-state=active])>svg]:hidden data-[state=active]:bg-brand-orange-deep data-[state=active]:text-white data-[state=active]:shadow-md data-[state=active]:shadow-brand-orange/25"
            >
              <Sparkles className="h-3.5 w-3.5" /> Quiz
            </TabsTrigger>
            <TabsTrigger
              value="stars"
              className="flex-1 gap-1 rounded-full px-2 text-xs text-call-ink/60 sm:text-sm lg:text-xs min-w-0 [&:not([data-state=active])>svg]:hidden data-[state=active]:bg-brand-orange-deep data-[state=active]:text-white data-[state=active]:shadow-md data-[state=active]:shadow-brand-orange/25"
            >
              <Trophy className="h-3.5 w-3.5" /> Stars
            </TabsTrigger>
            <TabsTrigger
              value="people"
              className="flex-1 gap-1 rounded-full px-2 text-xs text-call-ink/60 sm:text-sm lg:text-xs min-w-0 [&:not([data-state=active])>svg]:hidden data-[state=active]:bg-brand-orange-deep data-[state=active]:text-white data-[state=active]:shadow-md data-[state=active]:shadow-brand-orange/25"
            >
              <Users className="h-3.5 w-3.5" /> People
              {roster.length > 0 && (
                <span className="ml-0.5 rounded-full bg-call-ink/15 px-1.5 py-px text-[10px] font-bold leading-tight">{roster.length}</span>
              )}
            </TabsTrigger>
          </TabsList>
          {/* The status chip above is now the persistent signal; these keep only the
              extra detail text (what a degraded sync actually means for the class) so
              the two don't duplicate the same "reconnecting"/"offline" announcement. */}
          {hubState === "reconnecting" && (
            <p role="status" className="mt-1.5 px-1 text-[10px] text-call-ink/40">
              Board and quiz updates may not reach everyone yet.
            </p>
          )}
          {hubState === "disconnected" && (
            <div className="mt-1.5 flex items-center justify-between gap-2 px-1">
              <p role="status" className="text-[10px] text-call-ink/40">
                {hubDetail ?? "Live sync is unavailable — the class call is unaffected."}
              </p>
              <button
                type="button"
                onClick={() => {
                  setHubState("reconnecting");
                  setHubDetail(null);
                  setRetryToken((t) => t + 1);
                }}
                className="shrink-0 text-[10px] font-semibold text-brand-orange-ink underline decoration-brand-orange/50 underline-offset-2 hover:decoration-brand-orange"
              >
                Retry
              </button>
            </div>
          )}
        </div>

        {/* Dark, same as every other tab — the whiteboard's own light "paper" canvas
            provides the one intentional light surface inside this panel, framed by
            Whiteboard.tsx itself, instead of the whole tab flashing white around it. */}
        <TabsContent value="board" className="mt-0 min-h-0 flex-1 overflow-hidden bg-call-surface">
          <Whiteboard
            canDraw={canDraw}
            mode={mode}
            activities={activityBank}
            gameShare={giveTurnEnabled ? gameShare : undefined}
            onBoardOp={broadcastBoardOp}
            subscribeBoardOps={subscribeBoardOps}
            onMaximizedChange={onBoardMaximizedChange}
            hidden={hidden}
            inPanel={inCall === false}
            openGames={openGames}
            onGamesOpened={() => setOpenGames(false)}
            onInteraction={() => postEngagement(sessionId, displayName, "WhiteboardInteraction")}
            onActivityComplete={() => {
              onCelebrate();
              postEngagement(sessionId, displayName, "ActivityCompleted");
              // Whiteboard mini-games only fire this once every item is correctly placed —
              // "completed" already means "correct," same as the quiz's right-answer path.
              // Durable record first (StudentAward + server-side milestone check), then bump
              // everyone's live leaderboard view immediately.
              postAward(sessionId, displayName, "Star");
              hubRef.current?.awardStar();
            }}
          />
        </TabsContent>

        <TabsContent value="slides" className="mt-0 min-h-0 flex-1 overflow-hidden bg-call-surface">
          <PresentationViewer
            ref={presentationRef}
            sessionId={sessionId}
            canPresent={mode === "teacher"}
            onSlideChange={(pageIndex) => hubRef.current?.sendSlide(pageIndex)}
            canDraw={canDraw}
            marks={slideMarks}
            onMarkOp={sendSlideMark}
            onMaximizedChange={onBoardMaximizedChange}
          />
        </TabsContent>

        <TabsContent value="quiz" className="mt-0 min-h-0 flex-1 overflow-hidden">
          <div className="flex h-full flex-col">
            {mode === "teacher" && (
              <div className="flex shrink-0 items-center justify-between border-b border-call-ink/10 p-2.5">
                <p className="text-xs font-semibold text-call-ink/70">{quizActive ? "Quiz is live for the class" : "No quiz running"}</p>
                {quizActive ? (
                  <Button size="sm" variant="ghost" className="text-call-ink/70 hover:bg-call-ink/10 hover:text-call-ink" onClick={endQuiz}>
                    End quiz
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    className="gap-1 !bg-brand-orange-deep text-white hover:!bg-brand-orange-to"
                    onClick={launchQuiz}
                    disabled={questionBank.length === 0}
                    title={questionBank.length === 0 ? "Add questions for this course in Admin → Quiz Bank first" : undefined}
                  >
                    <Sparkles className="h-3.5 w-3.5" /> Launch quiz
                  </Button>
                )}
              </div>
            )}
            <div className="min-h-0 flex-1">
              <QuizOverlay
                active={quizActive}
                mode={mode}
                questions={questionBank}
                syncedIndex={mode === "student" ? syncedIndex : undefined}
                liveTally={syncedIndex != null ? quizTally[syncedIndex] : undefined}
                onLaunchQuestion={(index) => hubRef.current?.startQuiz(index)}
                onAnswered={(questionIndex, selectedIndex, correct) => {
                  hubRef.current?.answerQuiz(questionIndex, selectedIndex, correct);
                  postEngagement(sessionId, displayName, "QuizAttempt");
                  // Durable record: stars persist beyond the class (milestones auto-granted server-side)
                  if (correct) postAward(sessionId, displayName, "Star");
                }}
                onCorrectAnswer={() => {
                  postEngagement(sessionId, displayName, "QuizCorrect");
                  onCelebrate();
                }}
              />
            </div>
          </div>
        </TabsContent>

        <TabsContent value="stars" className="mt-0 min-h-0 flex-1 overflow-y-auto p-3">
          {leaderboard.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-call-ink/5 text-call-ink/40">
                <Trophy className="h-5 w-5" />
              </span>
              <p className="text-sm font-semibold text-call-ink/70">No stars yet</p>
              <p className="max-w-[220px] text-xs text-call-ink/40">Correct quiz answers earn stars — the class leaderboard fills up live.</p>
            </div>
          ) : (
            <ol className="space-y-2">
              {leaderboard.map((entry, i) => (
                <li
                  key={entry.id}
                  className="flex items-center gap-2.5 rounded-xl px-3 py-2"
                  style={{ backgroundColor: i < 3 ? `${entry.color}1F` : "rgba(255,255,255,0.05)" }}
                >
                  <span className="w-5 text-center text-xs font-bold text-call-ink/50">{i + 1}</span>
                  <span className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold text-white" style={{ backgroundColor: entry.color }}>
                    {entry.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-call-ink">{entry.name}</span>
                  <span className="flex items-center gap-1 text-xs font-bold text-call-warn">
                    <Star className="h-3.5 w-3.5 fill-brand-amber" /> {entry.stars}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </TabsContent>

        <TabsContent value="people" className="mt-0 min-h-0 flex-1 overflow-y-auto p-3">
          {roster.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-call-ink/5 text-call-ink/40">
                <Users className="h-5 w-5" />
              </span>
              <p className="max-w-[220px] text-xs text-call-ink/40">No one is connected to the interactive layer yet.</p>
            </div>
          ) : (
            <ul className="space-y-2">
              {roster.map((participant) => (
                <li key={participant.connectionId} className="flex items-center gap-2.5 rounded-xl bg-call-ink/5 px-3 py-2">
                  <span
                    className={cn(
                      "flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold text-white",
                      participant.role === "teacher" ? "bg-brand-orange-deep" : "bg-slate-400"
                    )}
                  >
                    {participant.name.slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-call-ink">{participant.name}</p>
                    <p className="text-[10px] uppercase tracking-wide text-call-ink/40">{participant.role}</p>
                  </div>
                  {participant.handRaised && (
                    <span role="img" aria-label={`${participant.name} has their hand raised`} title="Hand raised">
                      <Hand className="h-4 w-4 text-call-warn" aria-hidden="true" />
                    </span>
                  )}
                  {mode === "teacher" && participant.role === "student" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={justAwardedId === participant.connectionId}
                      className={cn(
                        "h-7 px-2 text-[11px]",
                        justAwardedId === participant.connectionId
                          ? "text-call-warn"
                          : "text-call-ink/50 hover:bg-call-ink/10 hover:text-call-ink"
                      )}
                      onClick={() => giveStar(participant)}
                      title={`Give ${participant.name} a star`}
                    >
                      <Star className={cn("h-3 w-3", justAwardedId === participant.connectionId && "fill-brand-amber")} />
                      {justAwardedId === participant.connectionId ? "Given!" : "Give star"}
                    </Button>
                  )}
                  {mode === "teacher" && participant.role === "student" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className={cn(
                        "h-7 px-2 text-[11px]",
                        grantedIds.has(participant.connectionId)
                          ? "text-brand-green hover:bg-call-ink/10"
                          : "text-call-ink/50 hover:bg-call-ink/10 hover:text-call-ink"
                      )}
                      onClick={() => toggleBoardAccess(participant)}
                      title="The pen: lets them draw on the board, the slides and a shared screen"
                    >
                      <PencilRuler className="h-3 w-3" />
                      {grantedIds.has(participant.connectionId) ? "Board on" : "Allow board"}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
