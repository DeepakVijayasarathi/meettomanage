import {
  HubConnection,
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
} from "@microsoft/signalr";
import { apiEnabled, getAccessToken } from "@/lib/api";
import { hubTransportOptions } from "@/lib/hubTransport";

/** One roster row as broadcast by the hub. */
export interface HubParticipant {
  connectionId: string;
  name: string;
  role: "teacher" | "student";
  handRaised: boolean;
}

export interface HubLeaderboardEntry {
  name: string;
  stars: number;
}

/** A learning game being played together; a null holder means no child has the turn yet. */
export interface HubGameTurn {
  connectionId: string | null;
  name: string | null;
}

export interface ClassroomHubEvents {
  /** The teacher shared a game, moved the turn, or (null) went back to everyone playing their own. */
  gameTurn: (turn: HubGameTurn | null) => void;
  gameState: (stateJson: string) => void;
  /** Sent on every join: whether this academy has "Give turn" switched on. */
  gameFeatures: (giveTurnEnabled: boolean) => void;
  /** How long the class timer has run, counted from the first student's join (negative until
   *  the scheduled start). Not sent while no student has joined. */
  classTimer?: (elapsedSeconds: number) => void;
  roster: (participants: HubParticipant[]) => void;
  board: (opJson: string) => void;
  annotation: (opJson: string) => void;
  slide: (pageIndex: number) => void;
  teacherActivity: (activity: "board" | "slides" | "quiz") => void;
  chat: (author: string, text: string) => void;
  quizStarted: (questionIndex: number) => void;
  quizEnded: () => void;
  quizAnswer: (name: string, questionIndex: number, selectedIndex: number, correct: boolean) => void;
  leaderboard: (entries: HubLeaderboardEntry[]) => void;
  celebrate: (message: string | null) => void;
  boardAccess: (allowed: boolean) => void;
  /** Whichever participant the teacher has pinned/spotlighted in her own view (Jitsi endpoint
   *  id), or null when she unpins — see ClassroomHub.SetPinned's own doc comment. */
  pinned: (participantId: string | null) => void;
  /** The teacher asked everyone to mute their microphone - see ClassroomHub.MuteAll. */
  muteAll: () => void;
  /** Admin-triggered, app-wide (not scoped to this session) — see MonitoringController's
   *  BroadcastReload. Deliberately just a signal to show a dismissible prompt, not an
   *  automatic reload — see that endpoint's own comment on why an unannounced refresh
   *  mid-class would be worse than the deploy it's trying to deliver. */
  reloadRequested: (message: string) => void;
  /** An admin-team member was just authorized to join (GET jitsi-join) — the host admits their lobby knock. */
  staffJoining: (displayName: string, isTeacher?: boolean) => void;
  /** A parent/student was just authorized to join (GET jitsi-join) and is about to wait at the door. */
  participantArriving: (displayName: string) => void;
  /** Fired after an automatic reconnect, just before re-joining the session. JoinSession
   *  replays the whole board history to a (re)joining connection, and not every board op is
   *  idempotent (strokeAppend re-appends points, removePage removes another page), so the
   *  board must be wiped first and rebuilt from that replay rather than replayed on top of. */
  resync: () => void;
}

/**
 * "connected" — live sync is up. "reconnecting" — SignalR is mid-retry after a
 * drop (whiteboard/quiz ops sent during this window are silently lost, since
 * `send()` no-ops while disconnected). "disconnected" — no live sync at all,
 * either never connected or reconnection gave up.
 */
export type ClassroomHubState = "connected" | "reconnecting" | "disconnected";

/**
 * Turns a raw SignalR/negotiate error into a short, teacher-facing reason instead
 * of the generic "Working locally" badge that used to hide "you don't have access
 * to this session" behind the same wording as an actual network outage. HubException
 * messages thrown from JoinSession (see ClassroomHub.cs) come through verbatim, so
 * those are shown as-is; everything else is a transport/auth failure, bucketed by
 * what SignalR's own error text says.
 */
function describeHubError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  if (message.includes("You do not have access to this session")) return "You don't have access to this session.";
  if (message.includes("Invalid session id")) return "This session's id looks wrong — live sync can't attach to it.";
  if (message.includes("Unauthorized") || message.includes("Status code '401'")) return "Your session token was rejected — try signing in again.";
  // Transport-level: negotiate succeeded but the follow-up connect couldn't find that
  // connection id — classically a load-balanced backend without sticky sessions routing
  // the two requests to different instances. Raw text like "No Connection with that ID:
  // Status code '404'" is meaningless to a teacher mid-class; the class call itself is fine.
  if (message.includes("No Connection with that ID") || message.includes("Status code '404'")) return "Couldn't reach the live-sync server.";
  if (message.includes("Failed to fetch") || message.includes("Failed to complete negotiation")) return "Couldn't reach the live-sync server.";
  return message;
}

/**
 * Live-classroom hub client: joins the session group and exposes typed send/on
 * wrappers over the SignalR connection. All sends are safe no-ops while
 * disconnected so a hub outage never breaks the class (Jitsi carries the call).
 */
export class ClassroomHubClient {
  private connection: HubConnection | null = null;
  private disposed = false;
  private readonly sessionId: string;
  private readonly hubTokenOverride?: string;

  /** hubTokenOverride is set only by the Jibri recording-observer page (RecordingObserver.tsx),
   *  whose anonymous session has no real access token in localStorage — it authenticates with
   *  its own short-lived CreateRecordingObserverHubToken instead of getAccessToken(). */
  constructor(sessionId: string, hubTokenOverride?: string) {
    this.sessionId = sessionId;
    this.hubTokenOverride = hubTokenOverride;
  }

  async connect(
    displayName: string,
    handlers: Partial<ClassroomHubEvents>,
    onStateChange?: (state: ClassroomHubState, detail?: string) => void
  ): Promise<boolean> {
    if (!apiEnabled()) return false;
    const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

    const connection = new HubConnectionBuilder()
      .withUrl(`${baseUrl}/hubs/classroom`, {
        accessTokenFactory: () => this.hubTokenOverride ?? getAccessToken() ?? "",
        ...hubTransportOptions(),
      })
      // Never give up. The default policy stops after 4 tries (~42s) and lands on
      // "disconnected" for good — the teacher can press Retry, but a child on a tablet
      // won't, and the Jibri recording observer can't, so one blip left the board and
      // annotations invisible to them (and missing from the recording) for the rest of
      // the class. Jitsi carries the call meanwhile, so retrying forever costs nothing.
      .withAutomaticReconnect({
        nextRetryDelayInMilliseconds: ({ previousRetryCount }) =>
          [0, 2000, 5000, 10000][previousRetryCount] ?? 15000,
      })
      .configureLogging(LogLevel.Warning)
      .build();

    if (handlers.roster) connection.on("Roster", handlers.roster);
    if (handlers.gameTurn) connection.on("GameTurn", handlers.gameTurn);
    if (handlers.gameState) connection.on("GameState", handlers.gameState);
    if (handlers.gameFeatures) connection.on("GameFeatures", handlers.gameFeatures);
    if (handlers.classTimer) connection.on("ClassTimer", handlers.classTimer);
    if (handlers.board) connection.on("Board", handlers.board);
    if (handlers.annotation) connection.on("Annotation", handlers.annotation);
    if (handlers.slide) connection.on("Slide", handlers.slide);
    if (handlers.teacherActivity) connection.on("TeacherActivity", handlers.teacherActivity);
    if (handlers.chat) connection.on("Chat", handlers.chat);
    if (handlers.quizStarted) connection.on("QuizStarted", handlers.quizStarted);
    if (handlers.quizEnded) connection.on("QuizEnded", handlers.quizEnded);
    if (handlers.quizAnswer) connection.on("QuizAnswer", handlers.quizAnswer);
    if (handlers.leaderboard) connection.on("Leaderboard", handlers.leaderboard);
    if (handlers.celebrate) connection.on("Celebrate", handlers.celebrate);
    if (handlers.boardAccess) connection.on("BoardAccess", handlers.boardAccess);
    if (handlers.pinned) connection.on("Pinned", handlers.pinned);
    if (handlers.muteAll) connection.on("MuteAll", handlers.muteAll);
    if (handlers.reloadRequested) connection.on("ReloadRequested", handlers.reloadRequested);
    if (handlers.staffJoining) connection.on("StaffJoining", handlers.staffJoining);
    if (handlers.participantArriving) connection.on("ParticipantArriving", handlers.participantArriving);

    // SignalR's own retry loop — surface it so the UI can stop pretending sync
    // is healthy the instant it isn't, instead of only knowing "connected" once
    // at startup and never again.
    connection.onreconnecting((err) => {
      if (err) console.warn("Classroom hub reconnecting after a drop:", err);
      onStateChange?.("reconnecting");
    });
    connection.onclose((err) => {
      if (err) console.error("Classroom hub connection closed:", err);
      onStateChange?.("disconnected", err ? describeHubError(err) : undefined);
    });

    // Re-join the session group after an automatic reconnect (new connection id).
    connection.onreconnected(() => {
      handlers.resync?.();
      connection.invoke("JoinSession", this.sessionId, displayName).catch(() => undefined);
      onStateChange?.("connected");
    });

    // Exposed immediately (before start()/JoinSession even resolve), not only on success.
    // React StrictMode (dev) mounts, cleans up and remounts every component once — the
    // cleanup's disconnect() can fire while this connect() is still mid-flight. If
    // `this.connection` stayed unset until after a successful join, that early disconnect()
    // found nothing to stop, so the first (StrictMode-discarded) connection kept connecting
    // and joined the room anyway, orphaned — leaving a duplicate "ghost" participant beside
    // the real one until the server's own connection-timeout eventually cleaned it up.
    this.connection = connection;

    try {
      await connection.start();
      if (this.disposed) {
        await connection.stop().catch(() => undefined);
        return false;
      }
      await connection.invoke("JoinSession", this.sessionId, displayName);
      if (this.disposed) {
        // Joined after disconnect() already ran and moved on — leave immediately
        // rather than linger in the roster as a duplicate of a later connection.
        await connection.invoke("LeaveSession", this.sessionId).catch(() => undefined);
        await connection.stop().catch(() => undefined);
        return false;
      }
      onStateChange?.("connected");
      return true;
    } catch (err) {
      // Hub unavailable — the classroom still works, just without real-time sync.
      // Logged (not swallowed): the only way to tell "WebSocket blocked by a
      // proxy", "negotiate timed out", "401 from a stale token" and "hub simply
      // down" apart is this exact error — silence made every one of those look
      // identical from the UI's "disconnected" state alone.
      console.error("Classroom hub connection failed:", err);
      onStateChange?.("disconnected", describeHubError(err));
      return false;
    }
  }

  get connected(): boolean {
    return this.connection?.state === HubConnectionState.Connected;
  }

  /** This connection's id, as it appears in the roster. */
  get connectionId(): string | null {
    return this.connection?.connectionId ?? null;
  }

  setGameTurn(shared: boolean, connectionId: string | null): void {
    this.send("SetGameTurn", shared, connectionId);
  }

  sendGameState(stateJson: string): void {
    this.send("SendGameState", stateJson);
  }

  private send(method: string, ...args: unknown[]): void {
    if (!this.connected) return;
    this.connection!.invoke(method, this.sessionId, ...args).catch(() => undefined);
  }

  /** A student is inside the call: starts the class timer if they are the first. */
  studentEntered(): void {
    this.send("StudentEntered");
  }

  sendBoard(opJson: string): void {
    this.send("SendBoard", opJson);
  }

  /** Teacher-only live mark drawn over the video stage (e.g. pointing something out on a
   *  shared screen) — the server enforces the teacher-only rule and never keeps history for it. */
  sendAnnotation(opJson: string): void {
    this.send("SendAnnotation", opJson);
  }

  /** Teacher-only: broadcasts the current slide of a presented deck (Next/Previous) — the
   *  server remembers it so a student who joins mid-class lands on the right page. */
  sendSlide(pageIndex: number): void {
    this.send("SendSlide", pageIndex);
  }

  /** Teacher-only: tells students and the recorder which teaching surface is in use even
   * when opening a blank/existing board produces no board operation of its own. */
  setTeacherActivity(activity: "board" | "slides" | "quiz"): void {
    this.send("SetTeacherActivity", activity);
  }

  sendChat(text: string): void {
    this.send("SendChat", text);
  }

  startQuiz(questionIndex: number): void {
    this.send("StartQuiz", questionIndex);
  }

  endQuiz(): void {
    this.send("EndQuiz");
  }

  answerQuiz(questionIndex: number, selectedIndex: number, correct: boolean): void {
    this.send("AnswerQuiz", questionIndex, selectedIndex, correct);
  }

  /** Live-leaderboard bump for a whiteboard mini-game completion (see postAward for the durable half). */
  awardStar(): void {
    this.send("AwardStar");
  }

  /** Teacher-only: live-leaderboard bump for a star manually given to a named student
   *  (see postAward for the durable half — this only refreshes what everyone sees live). */
  awardStarTo(participantName: string): void {
    this.send("AwardStarToParticipant", participantName);
  }

  celebrate(message?: string): void {
    this.send("Celebrate", message ?? null);
  }

  raiseHand(raised: boolean): void {
    this.send("RaiseHand", raised);
  }

  setBoardAccess(connectionId: string, allowed: boolean): void {
    this.send("SetBoardAccess", connectionId, allowed);
  }

  /** Teacher-only: broadcasts which participant she just pinned/spotlighted (or null on
   *  unpin) so every student's own Jitsi view follows along — see ClassroomHub.SetPinned. */
  setPinned(participantId: string | null): void {
    this.send("SetPinned", participantId);
  }

  /** Teacher-only: asks every student's client to mute its own microphone (works without
   *  Jitsi moderator rights) - see ClassroomHub.MuteAll. */
  muteAll(): void {
    this.send("MuteAll");
  }

  async disconnect(): Promise<void> {
    this.disposed = true;
    const connection = this.connection;
    this.connection = null;
    if (!connection) return;
    try {
      await connection.invoke("LeaveSession", this.sessionId);
    } catch {
      /* already gone */
    }
    await connection.stop().catch(() => undefined);
  }
}
