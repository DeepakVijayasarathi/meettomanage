/* eslint-disable @typescript-eslint/no-explicit-any */
import { VirtualBackgroundEffect, type BackgroundChoice } from "./virtualBackground";
import { ShareAudioEffect } from "./shareAudio";
import {
  loadLibJitsiMeet,
  serviceUrlFor,
  type JitsiConference,
  type JitsiConnection,
  type JitsiDeploymentConfig,
  type JitsiMeetJSGlobal,
  type JitsiParticipant,
  type JitsiRecordingSession,
  type JitsiTrack,
} from "./libJitsi";

/**
 * The classroom's own video engine, built on lib-jitsi-meet instead of Jitsi's embedded iframe.
 *
 * It deliberately speaks the same surface as `JitsiMeetExternalAPI` — `executeCommand(...)`,
 * `addListener(event, ...)` with the same event names and payloads, `getParticipantsInfo()`,
 * `isVideoMuted()`, `dispose()` — so every behaviour JitsiLive.tsx has built up around the
 * iframe (recording retries, lobby defaults, staff auto-admit, reconnect budgets, engagement
 * tracking, share-layout rules) runs unchanged on top of it. What changes is rendering: instead
 * of Jitsi drawing the room inside an iframe, `store` exposes participants and tracks for our
 * own React tiles (NativeStage.tsx).
 */

export interface NativeParticipant {
  id: string;
  name: string;
  role: string;
  isLocal: boolean;
  audioMuted: boolean;
  videoMuted: boolean;
  handRaised: boolean;
  /** When the hand went up (ms since epoch), so raised hands can be answered in order. */
  raisedAt?: number;
  /** Last time this person was the active speaker, so recent speakers stay on the first gallery page. */
  lastSpokeAt?: number;
  /** Connection quality bucket from the library's stats; undefined until the first report. */
  quality?: ConnectionQuality;
  /**
   * On this app's own call screen (not Jitsi's embedded page), so it understands the class-only
   * signals (ask to unmute, spotlight). Hands and reactions work for everyone.
   */
  nativeClient?: boolean;
  /**
   * Joined as the class's teacher (a signed-in teacher/admin), as announced by their own client.
   * Not the same as Jitsi's moderator role, which this server hands to whoever walks in first.
   */
  isTeacher?: boolean;
  /** Recording the class in their own browser (Jitsi Meet's "localRecording" flag). */
  recordingLocally?: boolean;
  audioTrack?: JitsiTrack;
  videoTrack?: JitsiTrack;
  desktopTrack?: JitsiTrack;
}

export interface NativeChatMessage {
  id: string;
  from: string;
  name: string;
  text: string;
  at: number;
  self: boolean;
}

export type NativePhase = "prejoin" | "connecting" | "lobby" | "joined" | "ended" | "failed";

/** Your own camera and mic before joining (the "Ready to join?" screen). */
export interface LocalPreview {
  audioTrack?: JitsiTrack;
  videoTrack?: JitsiTrack;
  audioMuted: boolean;
  videoMuted: boolean;
}

/**
 * Rooms whose pre-join check was already passed in this tab. A dropped call is re-created from
 * scratch (JitsiLive's self-heal), and that must reconnect straight away, not ask again.
 */
const prejoinPassed = new Set<string>();

export interface NativeState {
  phase: NativePhase;
  localId: string | null;
  /** Local participant first, then everyone else in join order. */
  participants: NativeParticipant[];
  dominantId: string | null;
  pinnedId: string | null;
  tileView: boolean;
  knocking: { id: string; name: string }[];
  membersOnly: boolean;
  isModerator: boolean;
  recording: boolean;
  messages: NativeChatMessage[];
  /** Why the local camera/mic couldn't be opened, if they couldn't. */
  deviceError: string | null;
  /** We are presenting, but nothing from the shared tab/screen can be heard by the others. */
  shareSilent: boolean;
  /** True while the media connection has dropped and the library is trying to restore it. */
  reconnecting: boolean;
  /** Recent emoji reactions (kept a few seconds for the floating animation). */
  reactions: NativeReaction[];
  /** Someone the teacher put on everyone's main screen; null when no one is spotlighted. */
  spotlightId: string | null;
  /** When the teacher last asked this participant to unmute (they decide; nothing unmutes them). */
  unmuteRequestAt: number | null;
  /** Set while phase is "prejoin". */
  preview: LocalPreview | null;
  /** This person is recording the class in their own browser (see recording/browserRecorder). */
  localRecording: boolean;
  /** Devices picked in Settings (null = browser default). */
  cameraId: string | null;
  /** What is behind you on your own camera (blur / picture); "none" = your real room. */
  background: BackgroundChoice;
  micId: string | null;
  speakerId: string | null;
}

export type ConnectionQuality = "good" | "fair" | "poor";

/** lib-jitsi-meet reports connectionQuality as a 0-100 percentage. */
export function qualityBucket(percent: unknown): ConnectionQuality | undefined {
  if (typeof percent !== "number" || !Number.isFinite(percent)) return undefined;
  return percent >= 70 ? "good" : percent >= 30 ? "fair" : "poor";
}

export interface NativeReaction {
  id: string;
  from: string;
  emoji: string;
  at: number;
}

/** Reactions anyone can send. Anything else is ignored, so a crafted message can't inject text. */
export const REACTIONS = ["👍", "❤️", "⭐", "🍫", "👏", "🎉"] as const;

/** Messages sent between participants over the bridge's data channel. */
type CallSignal =
  | { m2m: 1; type: "reaction"; emoji: string }
  | { m2m: 1; type: "lowerHand"; id: string }
  | { m2m: 1; type: "lowerAllHands" }
  | { m2m: 1; type: "askUnmute"; id: string }
  | { m2m: 1; type: "spotlight"; id: string | null };
const MODERATOR_ONLY = new Set(["lowerHand", "lowerAllHands", "askUnmute", "spotlight"]);

type Listener = (payload: any) => void;

/** Full HD at 15 frames a second: sharp slides without flooding a home connection. */
export const SHARE_CAPTURE = { width: { max: 1920 }, height: { max: 1080 }, frameRate: { max: 15 } };

/**
 * lib-jitsi-meet asks the browser to capture a screen at 99999 x 99999. Chrome takes that at its
 * word when a shared tab goes full screen (Google Slides "Present"): the slide reached students
 * as a cut-off square in a black frame. Ask for a real size while the library makes its request.
 *
 * Also never offer the whole computer's sound, or this classroom tab: both contain the voices of
 * the others in the call, who would then hear themselves echoed back. A tab's own sound is kept.
 */
export async function withShareCaptureSize<T>(run: () => Promise<T>): Promise<T> {
  const media = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
  const original = media?.getDisplayMedia;
  if (!media || !original) return run();
  media.getDisplayMedia = (options) => original.call(media, { ...options, video: SHARE_CAPTURE, systemAudio: "exclude", selfBrowserSurface: "exclude" } as DisplayMediaStreamOptions);
  try {
    return await run();
  } finally {
    media.getDisplayMedia = original;
  }
}

export interface NativeJitsiOptions {
  roomName: string;
  jwt?: string;
  userInfo?: { displayName?: string };
  configOverwrite?: {
    startWithAudioMuted?: boolean;
    constraints?: Record<string, unknown>;
    audioQuality?: Record<string, unknown>;
    desktopSharingFrameRate?: { min?: number; max?: number };
    lobby?: { autoKnock?: boolean };
    [key: string]: unknown;
  };
  /** Show a camera/mic check before connecting (once per room per tab). */
  prejoin?: boolean;
  /** This client is the class's teacher: announce it so everyone labels them correctly. */
  teacher?: boolean;
  [key: string]: unknown;
}

/**
 * Who the call screen calls "Teacher": someone who announced themselves as one, or, for a client that
 * can't announce (Jitsi's embedded page), the moderator. A native-client moderator who never said they
 * are a teacher is just whoever got in first, so they are not labelled one.
 */
export function isTeacherLike(p: Pick<NativeParticipant, "role" | "isTeacher" | "nativeClient"> | undefined): p is NativeParticipant {
  return !!p && (p.isTeacher === true || (p.role === "moderator" && !p.nativeClient));
}

let libInitialised = false;

/** The raisedHand property carries the raise time as a string; older clients send "true". */
/**
 * The "raisedHand" presence property, read the way jitsi-meet itself reads it: a timestamp while
 * the hand is up, and 0 / "0" / "" / "false" / missing once it's lowered (Jitsi's embedded page
 * lowers a hand by setting 0, which arrives as the string "0"). Returns 0 for a lowered hand.
 */
export function parseRaisedHand(value: unknown): number {
  if (value === undefined || value === null || value === "" || value === false || value === "false") return 0;
  if (value === true || value === "true") return Date.now();
  const n = typeof value === "number" ? value : parseInt(String(value), 10);
  if (!Number.isFinite(n) || n <= 0) return 0;
  // Older clients sent a small counter rather than a time; it still means "up".
  return n > 1_000_000_000_000 ? n : Date.now();
}

/** Presence flags arrive as text; "", "false" and missing all mean off. */
function isFlagOn(value: unknown) {
  return value === true || (typeof value === "string" && value !== "" && value !== "false");
}

/** When a chat message was sent: the history stamp (ms or ISO text) if there is one, else now. */
export function messageTime(ts: unknown): number {
  if (typeof ts === "number" && Number.isFinite(ts) && ts > 1_000_000_000_000) return ts;
  if (typeof ts === "string" && ts) {
    const parsed = /^\d+$/.test(ts) ? Number(ts) : Date.parse(ts);
    if (Number.isFinite(parsed) && parsed > 1_000_000_000_000) return parsed;
  }
  return Date.now();
}

/** Jitsi Meet's own reaction names (its "endpoint-reaction" message), mapped to what we show. */
// Jitsi's smiley reactions (from someone on the older embedded page) show here as a star or a chocolate.
const JITSI_REACTIONS: Record<string, string> = { like: "👍", love: "❤️", laugh: "⭐", surprised: "🍫", clap: "👏", boo: "🍫", silence: "⭐" };
// Only the reactions both screens draw the same way are sent in Jitsi's format; a star or chocolate
// sent as "laugh" would reach the embedded page as a smiley.
const JITSI_REACTION_FOR: Record<string, string> = { "👍": "like", "❤️": "love", "👏": "clap" };
/** Jitsi Meet's moderator "lower your hand" message (honoured only from a moderator). */
const JITSI_LOWER_HAND = "lower-hand-message";
/** Presence property marking participants on this app's own call screen. */
const NATIVE_CLIENT_PROP = "m2mNative";
const TEACHER_PROP = "m2mTeacher";
/**
 * "<tab>.<when it joined>". After a dropped connection the server keeps the old session in the room
 * until it times out; this lets everyone drop that ghost (and its frozen share) the moment the
 * same tab is back.
 */
const CLIENT_PROP = "m2mClient";
const TAB_ID = Math.random().toString(36).slice(2, 10);
/**
 * "1" while presenting, "0" after. The video server doesn't always pass on that a share ended
 * (seen when the browser's own "Stop sharing" ends it: students kept a black "is presenting"
 * screen), so the presenter says so as well.
 */
const SHARE_PROP = "m2mShare";

export class NativeJitsiApi {
  readonly engine = "native" as const;
  private listeners = new Map<string, Set<Listener>>();
  private subscribers = new Set<() => void>();
  private state: NativeState = {
    phase: "connecting",
    localId: null,
    participants: [],
    dominantId: null,
    pinnedId: null,
    tileView: true,
    knocking: [],
    membersOnly: false,
    isModerator: false,
    recording: false,
    messages: [],
    deviceError: null,
    shareSilent: false,
    reconnecting: false,
    reactions: [],
    spotlightId: null,
    unmuteRequestAt: null,
    preview: null,
    localRecording: false,
    cameraId: null,
    background: { kind: "none" },
    micId: null,
    speakerId: null,
  };

  private lib!: JitsiMeetJSGlobal;
  private deploymentConfig: JitsiDeploymentConfig = {};
  private connection: JitsiConnection | null = null;
  private conference: JitsiConference | null = null;
  private localAudio: JitsiTrack | null = null;
  private localVideo: JitsiTrack | null = null;
  private bgEffect: VirtualBackgroundEffect | null = null;
  private localDesktop: JitsiTrack | null = null;
  /** The shared tab/screen's sound, when the teacher ticked "Share tab audio". */
  private shareAudio: JitsiTrack | null = null;
  /** How that sound is being sent: mixed into this mic, or on its own when there is no mic. */
  private shareMix: JitsiTrack | null = null;
  private shareAlone: JitsiTrack | null = null;
  private shareAudioQueue: Promise<void> = Promise.resolve();
  /** True while a share is being started (the browser's picker is open). */
  private shareStarting = false;
  /** Weak-connection saver: true while we are sending and asking for small video only. */
  private lowBandwidth = false;
  private bandwidthTimer: ReturnType<typeof setTimeout> | null = null;
  private bandwidthTimerWants: boolean | null = null;
  /** Older single-stream servers: the share took the camera's place instead of going beside it. */
  private shareReplacedCamera = false;
  private recordingSessionId: string | null = null;
  private sharingIds: string[] = [];
  /** Old sessions of people who have since rejoined, and each remote's "<tab>.<when>" tag. */
  private ghosts = new Set<string>();
  private clientTags = new Map<string, string>();
  /** Tile key (participant id, or "<id>:screen") -> max height the UI is actually showing it at. */
  private qualityTargets: Record<string, number> | null = null;
  private disposed = false;
  private joined = false;
  private tracksReady: Promise<void> = Promise.resolve();
  private displayName: string;

  private constructor(private domain: string, private options: NativeJitsiOptions) {
    this.displayName = options.userInfo?.displayName ?? "Guest";
  }

  /**
   * Loads the library and starts opening camera/mic. Call `join()` once every listener is
   * attached — connecting here could report a fast failure (or even the join) before anyone listens.
   */
  static async create(domain: string, options: NativeJitsiOptions): Promise<NativeJitsiApi> {
    const api = new NativeJitsiApi(domain, options);
    await api.start();
    return api;
  }

  // ---- External-API-compatible surface -------------------------------------------------

  addListener(event: string, listener: Listener) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(listener);
  }

  removeListener(event: string, listener: Listener) {
    this.listeners.get(event)?.delete(listener);
  }

  executeCommand(command: string, ...args: unknown[]) {
    if (this.disposed) return;
    switch (command) {
      case "toggleAudio":
        void this.toggleLocal("audio");
        break;
      case "toggleVideo":
        void this.toggleLocal("video");
        break;
      case "toggleShareScreen":
        void (this.localDesktop ? this.stopScreenShare() : this.startScreenShare());
        break;
      case "toggleRaiseHand":
        this.setRaisedHand(!this.local()?.handRaised);
        break;
      case "toggleLobby":
        void this.setLobby(Boolean(args[0]));
        break;
      case "answerKnockingParticipant":
        this.answerKnock(String(args[0]), Boolean(args[1]));
        break;
      case "kickParticipant":
        this.conference?.kickParticipant(String(args[0]));
        break;
      case "muteEveryone":
        for (const p of this.remotes()) this.conference?.muteParticipant(p.id, (args[0] as "audio" | "video") ?? "audio");
        break;
      case "muteRemoteParticipant":
        this.conference?.muteParticipant(String(args[0]), (args[1] as "audio" | "video") ?? "audio");
        break;
      case "startRecording":
        this.startRecording();
        break;
      case "stopRecording":
        if (this.recordingSessionId) this.conference?.stopRecording(this.recordingSessionId).catch(() => undefined);
        break;
      case "pinParticipant":
        this.setPinned((args[0] as string | null) ?? null);
        break;
      case "sendReaction":
        this.sendReaction(String(args[0]));
        break;
      // Teacher-only class controls. Every receiver re-checks that the sender is a moderator.
      // Jitsi Meet's own message, so it works on the embedded page too (and on ours, see handleSignal).
      case "lowerHand":
        if (this.state.isModerator) this.endpointMessage(String(args[0]), { name: JITSI_LOWER_HAND });
        break;
      case "lowerAllHands":
        if (this.state.isModerator) this.endpointMessage("", { name: JITSI_LOWER_HAND });
        break;
      case "askToUnmute":
        if (this.state.isModerator) this.signal({ m2m: 1, type: "askUnmute", id: String(args[0]) });
        break;
      case "setSpotlight":
        if (this.state.isModerator) {
          const id = (args[0] as string | null) ?? null;
          this.update({ spotlightId: id });
          this.signal({ m2m: 1, type: "spotlight", id });
        }
        break;
      case "setLocalRecording": {
        // Jitsi Meet's own "localRecording" presence flag: everyone on its embedded page gets
        // "<name> has started a local recording" (and a recording badge), so nobody is recorded
        // without being told. It reads any non-empty value as "on", so off is "".
        const on = Boolean(args[0]);
        this.update({ localRecording: on });
        this.conference?.setLocalParticipantProperty("localRecording", on ? "true" : "");
        break;
      }
      case "confirmJoin":
        this.confirmJoin();
        break;
      case "setVideoQuality":
        // The call screen says what is on screen and how big; everything else isn't received.
        this.qualityTargets = (args[0] as Record<string, number> | null) ?? null;
        this.updateReceiverConstraints();
        break;
      case "setCameraDevice":
        void this.switchDevice("video", String(args[0] ?? ""));
        break;
      case "setMicrophoneDevice":
        void this.switchDevice("audio", String(args[0] ?? ""));
        break;
      case "setAudioOutputDevice":
        // Remote audio plays through the call screen's own <audio> elements, which apply this.
        this.update({ speakerId: (args[0] as string | null) || null });
        break;
      case "dismissUnmuteRequest":
        this.update({ unmuteRequestAt: null });
        break;
      case "setTileView":
        this.update({ tileView: Boolean(args[0]) });
        this.emit("tileViewChanged", { enabled: Boolean(args[0]) });
        break;
      case "displayName":
        this.displayName = String(args[0] ?? this.displayName);
        this.conference?.setDisplayName(this.displayName);
        this.patchParticipant(this.state.localId, { name: this.displayName });
        break;
      case "hangup":
        this.emit("readyToClose", {});
        break;
      // The iframe build's noise filter and virtual backgrounds are jitsi-meet app features,
      // not part of lib-jitsi-meet; the browser's own noise suppression stays on (constraints).
      case "setNoiseSuppressionEnabled":
        break;
      case "setVirtualBackground": {
        const a = args[0];
        const choice: BackgroundChoice = a && typeof a === "object" && "kind" in (a as object) ? (a as BackgroundChoice) : { kind: "none" };
        void this.applyBackground(choice);
        break;
      }
      default:
        break;
    }
  }

  getParticipantsInfo() {
    return this.remotes().map((p) => ({ participantId: p.id, displayName: p.name }));
  }

  /** Answers immediately while the engine is alive — JitsiLive uses it as a heartbeat. */
  isVideoMuted(): Promise<boolean> {
    return Promise.resolve(!this.localVideo || this.localVideo.isMuted());
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.bandwidthTimer) clearTimeout(this.bandwidthTimer);
    for (const t of [this.localAudio, this.localVideo, this.localDesktop, this.shareAudio]) t?.dispose?.().catch(() => undefined);
    this.conference?.leave().catch(() => undefined);
    Promise.resolve(this.connection?.disconnect()).catch(() => undefined);
    navigator.mediaDevices?.removeEventListener?.("devicechange", this.onDeviceChange);
    this.listeners.clear();
    this.subscribers.clear();
  }

  // ---- Store for the React view ---------------------------------------------------------

  subscribe = (fn: () => void) => {
    this.subscribers.add(fn);
    return () => this.subscribers.delete(fn);
  };

  getSnapshot = (): NativeState => this.state;

  sendChatMessage(text: string) {
    const body = text.trim();
    if (!body || !this.conference) return;
    if (this.conference.sendTextMessage) this.conference.sendTextMessage(body);
    else this.conference.sendMessage?.(body);
    this.update({
      messages: [
        ...this.state.messages,
        { id: `${Date.now()}-${Math.random()}`, from: this.state.localId ?? "me", name: this.displayName, text: body, at: Date.now(), self: true },
      ],
    });
  }

  // ---- Class signals (reactions and teacher controls) -------------------------------------

  private lastReactionAt = 0;

  private sendReaction(emoji: string) {
    if (!(REACTIONS as readonly string[]).includes(emoji) || !this.state.localId) return;
    // Meet throttles reactions too: one a second is plenty and keeps the bridge quiet.
    const now = Date.now();
    if (now - this.lastReactionAt < 1000) return;
    this.lastReactionAt = now;
    this.addReaction(this.state.localId, emoji);
    const key = JITSI_REACTION_FOR[emoji];
    // Jitsi Meet's format where it has the reaction, so people on the embedded page see it too.
    if (key) this.endpointMessage("", { name: "endpoint-reaction", reactions: [key], timestamp: now });
    else this.signal({ m2m: 1, type: "reaction", emoji });
  }

  private addReaction(from: string, emoji: string) {
    const now = Date.now();
    const reaction = { id: `${from}-${now}-${Math.random()}`, from, emoji, at: now };
    this.update({ reactions: [...this.state.reactions.filter((r) => now - r.at < 5000), reaction].slice(-30) });
    this.emit("reactionReceived", { id: from, emoji });
    window.setTimeout(() => {
      if (!this.disposed) this.update({ reactions: this.state.reactions.filter((r) => r.id !== reaction.id) });
    }, 4000);
  }

  private signal(payload: CallSignal) {
    this.endpointMessage("", payload);
  }

  /** Data-channel message to one participant, or to everyone with "". Best-effort. */
  private endpointMessage(to: string, payload: unknown) {
    const conf = this.conference;
    if (!conf) return;
    try {
      if (!to && conf.broadcastEndpointMessage) conf.broadcastEndpointMessage(payload);
      else conf.sendEndpointMessage?.(to, payload);
    } catch {
      // The data channel can be briefly unavailable (e.g. while reconnecting); these are best-effort.
    }
  }

  /** Applies a message from another participant, after checking it's well-formed and allowed. */
  handleSignal(fromId: string, raw: unknown) {
    if (!raw || typeof raw !== "object") return;
    const sender = this.state.participants.find((p) => p.id === fromId);
    if (!sender || sender.isLocal) return;
    // Jitsi Meet's own messages (from people on the embedded page, and our own reactions/hands).
    const jitsi = raw as { name?: unknown; reactions?: unknown };
    if (jitsi.name === "endpoint-reaction") {
      const keys = Array.isArray(jitsi.reactions) ? jitsi.reactions : [];
      for (const k of [...new Set(keys)].slice(0, 3)) if (typeof k === "string" && JITSI_REACTIONS[k]) this.addReaction(fromId, JITSI_REACTIONS[k]);
      return;
    }
    if (jitsi.name === JITSI_LOWER_HAND) {
      if (sender.role === "moderator" && this.local()?.handRaised) this.setRaisedHand(false);
      return;
    }
    if ((raw as { m2m?: unknown }).m2m !== 1) return;
    const msg = raw as CallSignal;
    if (MODERATOR_ONLY.has(msg.type) && sender.role !== "moderator") return;
    const me = this.state.localId;
    switch (msg.type) {
      case "reaction":
        if ((REACTIONS as readonly string[]).includes(msg.emoji)) this.addReaction(fromId, msg.emoji);
        break;
      case "lowerHand":
        if (msg.id === me && this.local()?.handRaised) this.setRaisedHand(false);
        break;
      case "lowerAllHands":
        if (this.local()?.handRaised) this.setRaisedHand(false);
        break;
      case "askUnmute":
        if (msg.id === me && this.local()?.audioMuted) this.update({ unmuteRequestAt: Date.now() });
        break;
      case "spotlight":
        this.update({ spotlightId: typeof msg.id === "string" || msg.id === null ? msg.id : null });
        break;
    }
  }

  // ---- Internals --------------------------------------------------------------------------

  private emit(event: string, payload: unknown) {
    this.listeners.get(event)?.forEach((fn) => {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[classroom] listener for ${event} failed`, err);
      }
    });
  }

  private update(patch: Partial<NativeState>) {
    this.state = { ...this.state, ...patch };
    this.subscribers.forEach((fn) => fn());
  }

  private local() {
    return this.state.participants.find((p) => p.isLocal);
  }

  private remotes() {
    return this.state.participants.filter((p) => !p.isLocal);
  }

  private patchParticipant(id: string | null | undefined, patch: Partial<NativeParticipant>) {
    if (!id) return;
    this.update({ participants: this.state.participants.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  }

  /** Whether this id is (or turns out to be) a leftover session that a newer one has replaced. */
  private isGhost(id: string, tag: unknown): boolean {
    if (this.ghosts.has(id)) return true;
    if (typeof tag !== "string" || !tag || id === this.state.localId) return false;
    this.clientTags.set(id, tag);
    const [tab, joined] = tag.split(".");
    if (tab === TAB_ID) {
      this.dropGhost(id);
      return true;
    }
    for (const [other, otherTag] of this.clientTags) {
      const [otherTab, otherJoined] = otherTag.split(".");
      if (other === id || otherTab !== tab || this.ghosts.has(other)) continue;
      const older = Number(joined) < Number(otherJoined) ? id : other;
      this.dropGhost(older);
      if (older === id) return true;
    }
    return false;
  }

  private dropGhost(id: string) {
    this.ghosts.add(id);
    if (!this.state.participants.some((p) => p.id === id)) return;
    this.update({
      participants: this.state.participants.filter((p) => p.id !== id),
      dominantId: this.state.dominantId === id ? null : this.state.dominantId,
    });
    // "replaced": the same person is still here, so nobody should be told they left.
    this.emit("participantLeft", { id, replaced: true });
    if (this.state.pinnedId === id) this.setPinned(null);
    this.recomputeSharing();
  }

  private upsertParticipant(id: string, base: Partial<NativeParticipant>) {
    if (this.ghosts.has(id)) return;
    const existing = this.state.participants.find((p) => p.id === id);
    if (existing) {
      this.patchParticipant(id, base);
      return;
    }
    const p: NativeParticipant = {
      id,
      name: "Student",
      role: "participant",
      isLocal: false,
      audioMuted: true,
      videoMuted: true,
      handRaised: false,
      ...base,
    };
    const participants = p.isLocal ? [p, ...this.state.participants] : [...this.state.participants, p];
    this.update({ participants });
  }

  private async start() {
    const { lib, config } = await loadLibJitsiMeet(this.domain);
    this.lib = lib;
    this.deploymentConfig = config;
    if (!libInitialised) {
      lib.init({ ...config, disableAudioLevels: false });
      if (lib.setLogLevel && lib.logLevels?.ERROR) lib.setLogLevel(lib.logLevels.ERROR);
      libInitialised = true;
    }
    if (this.disposed) return;
    // Open camera/mic now, so they're ready by the time the connection is.
    this.tracksReady = this.createLocalTracks();
    navigator.mediaDevices?.addEventListener?.("devicechange", this.onDeviceChange);
  }

  /** Connects and joins the room. Safe to call once; later calls are ignored. */
  join() {
    if (this.joined || this.disposed) return;
    this.joined = true;
    if (this.options.prejoin && !prejoinPassed.has(this.options.roomName.toLowerCase())) {
      // Nothing connects until the person confirms; their camera/mic are already opening.
      this.update({ phase: "prejoin" });
      this.refreshPreview();
      void this.tracksReady.then(() => this.refreshPreview());
      return;
    }
    this.connect();
  }

  private confirmJoin() {
    if (this.state.phase !== "prejoin" || this.disposed) return;
    prejoinPassed.add(this.options.roomName.toLowerCase());
    this.update({ phase: "connecting", preview: null });
    this.connect();
  }

  private refreshPreview() {
    if (this.state.phase !== "prejoin" || this.disposed) return;
    this.update({
      preview: {
        audioTrack: this.localAudio ?? undefined,
        videoTrack: this.localVideo ?? undefined,
        audioMuted: !this.localAudio || this.localAudio.isMuted(),
        videoMuted: !this.localVideo || this.localVideo.isMuted(),
      },
    });
  }

  /** Live microphone level (0-1) for a level meter; returns an unsubscribe function. */
  watchAudioLevel(track: JitsiTrack, onLevel: (level: number) => void): () => void {
    const ev = this.lib?.events?.track?.TRACK_AUDIO_LEVEL_CHANGED;
    if (!ev) return () => undefined;
    const handler = (level: unknown) => onLevel(typeof level === "number" ? Math.max(0, Math.min(1, level)) : 0);
    track.addEventListener(ev, handler);
    return () => track.removeEventListener?.(ev, handler);
  }

  /**
   * Re-joins the room after the network dropped, without rebuilding the call: the same camera, mic
   * and shared screen are sent again, mute choices and chat are kept, and nothing asks for
   * permission again (a new screen share would need another click from the teacher).
   */
  async reconnect() {
    if (this.disposed || !this.joined) return;
    this.rejoinedAt = Date.now();
    const conference = this.conference;
    const connection = this.connection;
    this.conference = null;
    this.connection = null;
    this.sharingIds = [];
    this.ghosts.clear();
    this.clientTags.clear();
    this.recordingSessionId = null;
    this.update({
      reconnecting: true,
      phase: this.state.phase === "joined" ? "joined" : "connecting",
      participants: this.state.participants.filter((p) => p.isLocal),
      dominantId: null,
      knocking: [],
      recording: false,
    });
    this.emit("contentSharingParticipantsChanged", { data: [] });
    // Leaving a dead connection can hang for a long time; don't let it hold up the new one.
    const leaving = Promise.resolve(conference?.leave())
      .catch(() => undefined)
      .then(() => connection?.disconnect())
      .catch(() => undefined);
    await Promise.race([leaving, new Promise((r) => setTimeout(r, 3000))]);
    // A track keeps the name it had in the old room (which carries our old id), and others can't
    // match that to the new us: their picture of our camera and screen stayed blank.
    for (const t of [this.localAudio, this.localVideo, this.localDesktop, this.shareAudio]) t?.setSourceName?.(null);
    this.shareAlone = null;
    if (!this.disposed && !this.connection) this.connect();
  }

  /** Just rebuilt by reconnect(), which re-sends a running share itself. */
  rejoinedRecently() {
    return Date.now() - this.rejoinedAt < 60_000;
  }

  private rejoinedAt = 0;

  private connect() {
    const lib = this.lib;
    const config = this.deploymentConfig;
    const tracksReady = this.tracksReady;
    const hosts = config.hosts ?? { domain: this.domain, muc: `conference.${this.domain}` };
    const connection = new lib.JitsiConnection(null, this.options.jwt ?? null, {
      ...config,
      hosts,
      serviceUrl: serviceUrlFor(this.domain, config, this.options.roomName),
    });
    this.connection = connection;
    const ev = lib.events.connection;

    connection.addEventListener(ev.CONNECTION_ESTABLISHED, () => {
      if (this.connection !== connection) return;
      void tracksReady.then(() => {
        if (this.connection === connection) this.joinConference();
      });
    });
    connection.addEventListener(ev.CONNECTION_FAILED, (error: string) => {
      // A connection we've already replaced has nothing more to tell us.
      if (this.disposed || this.connection !== connection) return;
      // In a call that was already running, keep the screen up under "Trying to reconnect".
      this.update(this.state.phase === "joined" ? { reconnecting: true } : { phase: "failed" });
      // Token rejections go through the same bounded retry as the iframe's
      // conference.authenticationRequired; anything else is a dropped connection.
      if (error === lib.errors.connection.PASSWORD_REQUIRED || error === "connection.passwordRequired") {
        this.emit("conferenceFailed", { error: "conference.authenticationRequired" });
      } else {
        this.emit("connectionFailed", { error });
      }
    });
    connection.connect();
  }

  private async createLocalTracks() {
    const cfg = this.options.configOverwrite ?? {};
    const attempts: string[][] = [["audio", "video"], ["audio"], ["video"]];
    for (const devices of attempts) {
      try {
        const tracks = await this.lib.createLocalTracks({ devices, constraints: cfg.constraints });
        for (const t of tracks) {
          if (t.getType() === "audio") this.localAudio = t;
          else this.localVideo = t;
        }
        if (this.localAudio && cfg.startWithAudioMuted) await this.localAudio.mute?.();
        if (devices.length < 2) {
          this.update({ deviceError: devices[0] === "audio" ? "Your camera couldn't be opened — you're joining with audio only." : "Your microphone couldn't be opened." });
        }
        return;
      } catch {
        /* try the next, smaller set of devices */
      }
    }
    this.update({ deviceError: "Your camera and microphone couldn't be opened. Others can't see or hear you." });
  }

  private joinConference() {
    if (this.disposed || !this.connection) return;
    const cfg = this.options.configOverwrite ?? {};
    const conf = this.connection.initJitsiConference(this.options.roomName.toLowerCase(), {
      ...this.deploymentConfig,
      p2p: { enabled: false },
      ...(cfg.audioQuality ? { audioQuality: cfg.audioQuality } : {}),
    });
    this.conference = conf;
    this.wireConference(conf);
    void this.publishLocalTracks(conf);
    conf.setDisplayName(this.displayName);
    conf.setLocalParticipantProperty(NATIVE_CLIENT_PROP, "1");
    conf.setLocalParticipantProperty(CLIENT_PROP, `${TAB_ID}.${Date.now()}`);
    if (this.options.teacher) conf.setLocalParticipantProperty(TEACHER_PROP, "1");
    if (this.state.localRecording) conf.setLocalParticipantProperty("localRecording", "true");
    conf.join();
  }

  private async publishLocalTracks(conf: JitsiConference) {
    const report = (what: string) => (err: unknown) => console.warn(`[classroom] couldn't send the ${what}`, err);
    const audio = this.localAudio && conf.addTrack(this.localAudio).catch(report("microphone"));
    // One video at a time: the library names the second from what the room already holds.
    const video = this.localVideo && conf.addTrack(this.localVideo).catch(report("camera"));
    // Still presenting from before a reconnect: send the screen again. (Read now, before any wait.)
    const share = this.localDesktop;
    if (!share) return;
    void Promise.all([audio, video]).then(() => this.sendShareAudio());
    conf.setLocalParticipantProperty(SHARE_PROP, "1");
    await Promise.all([audio, video]);
    if (this.conference !== conf || this.localDesktop !== share) return;
    await conf.addTrack(share).catch(async (err: unknown) => {
      report("shared screen")(err);
      await conf.replaceTrack(this.localVideo, share).catch(() => undefined);
      this.shareReplacedCamera = true;
    });
  }

  private wireConference(conference: JitsiConference) {
    // After a reconnect, late events from the old room (it "leaving", people "going") are ignored.
    const conf = conference;
    const listen = (event: string, handler: (...args: any[]) => void) =>
      conference.on(event, (...args: any[]) => {
        if (this.conference === conference) handler(...args);
      });
    const E = this.lib.events.conference;
    const Err = this.lib.errors.conference;

    listen(E.CONFERENCE_JOINED, () => {
      const id = conf.myUserId();
      // After a reconnect we come back under a new id: drop the old "You".
      this.update({ participants: this.state.participants.filter((p) => !p.isLocal || p.id === id), reconnecting: false });
      this.upsertParticipant(id, {
        isLocal: true,
        name: this.displayName,
        role: conf.isModerator() ? "moderator" : "participant",
        audioTrack: this.localAudio ?? this.shareAudio ?? undefined,
        videoTrack: this.localVideo ?? undefined,
        audioMuted: !this.localAudio || this.localAudio.isMuted(),
        videoMuted: !this.localVideo || this.localVideo.isMuted(),
        desktopTrack: this.localDesktop ?? undefined,
      });
      // Anyone already in the room before we joined.
      for (const p of conf.getParticipants()) this.addRemote(p);
      this.update({ phase: "joined", localId: id, isModerator: conf.isModerator(), membersOnly: Boolean(conf.isMembersOnly?.()) });
      this.emit("videoConferenceJoined", { id });
      this.emit("audioMuteStatusChanged", { muted: !this.localAudio || this.localAudio.isMuted() });
      this.emit("videoMuteStatusChanged", { muted: !this.localVideo || this.localVideo.isMuted() });
      if (conf.isModerator()) this.emit("participantRoleChanged", { id, role: "moderator" });
      this.recomputeSharing();
      this.updateReceiverConstraints();
      if (this.lowBandwidth) void conf.setSenderVideoConstraint?.(180)?.catch(() => undefined);
    });

    listen(E.CONFERENCE_FAILED, (code: string) => {
      if (this.disposed) return;
      if (code === Err.MEMBERS_ONLY_ERROR || code === "conference.connectionError.membersOnly") {
        // Waiting room: knock automatically (lobby.autoKnock) and wait to be admitted.
        this.update({ phase: "lobby" });
        if (this.options.configOverwrite?.lobby?.autoKnock !== false) conf.joinLobby?.(this.displayName).catch(() => undefined);
        return;
      }
      if (code === Err.CONFERENCE_ACCESS_DENIED || code === "conference.connectionError.accessDenied") {
        this.update({ phase: "ended" });
        this.emit("conferenceFailed", { error: "conference.connectionError.accessDenied" });
        return;
      }
      this.update({ phase: "failed" });
      const authLike = code === Err.AUTHENTICATION_REQUIRED || code === Err.NOT_ALLOWED_ERROR;
      this.emit("conferenceFailed", { error: authLike ? "conference.authenticationRequired" : code });
    });

    listen(E.CONFERENCE_LEFT, () => this.emit("videoConferenceLeft", {}));

    listen(E.USER_JOINED, (id: string, user: JitsiParticipant) => this.addRemote(user, id));

    listen(E.USER_LEFT, (id: string) => {
      this.clientTags.delete(id);
      // A ghost timing out: it was already taken off the screen.
      if (this.ghosts.delete(id)) return;
      const leaver = this.state.participants.find((p) => p.id === id);
      this.update({
        participants: this.state.participants.filter((p) => p.id !== id),
        dominantId: this.state.dominantId === id ? null : this.state.dominantId,
      });
      if (this.state.spotlightId === id) this.update({ spotlightId: null });
      this.emit("participantLeft", { id });
      // The host walking out leaves everyone else in a silent, empty-looking call: say so.
      if (isTeacherLike(leaver) && !leaver.isLocal) {
        this.emit("hostLeft", { id, name: leaver.name });
      }
      if (this.state.pinnedId === id) this.setPinned(null);
      this.recomputeSharing();
    });

    listen(E.DISPLAY_NAME_CHANGED, (id: string, name: string) => this.patchParticipant(id, { name: name?.trim() || "Student" }));

    listen(E.TRACK_ADDED, (track: JitsiTrack) => {
      if (track.isLocal()) return;
      const id = track.getParticipantId();
      // A track can arrive after its owner has left (seen live when a class was ended): don't
      // resurrect them as a ghost tile.
      const user = conf.getParticipantById?.(id);
      if (!user && !this.state.participants.some((p) => p.id === id)) return;
      this.upsertParticipant(id, { ...(user ? { name: user.getDisplayName()?.trim() || "Student" } : {}), ...this.trackPatch(track, false) });
      this.recomputeSharing();
      this.updateReceiverConstraints();
    });

    listen(E.TRACK_REMOVED, (track: JitsiTrack) => {
      if (track.isLocal()) return;
      this.patchParticipant(track.getParticipantId(), this.trackPatch(track, true));
      this.recomputeSharing();
    });

    listen(E.TRACK_MUTE_CHANGED, (track: JitsiTrack) => {
      const muted = track.isMuted();
      if (track.isLocal()) {
        if (track.getType() === "audio") {
          this.patchParticipant(this.state.localId, { audioMuted: muted });
          this.emit("audioMuteStatusChanged", { muted });
        } else if (track.getVideoType?.() !== "desktop") {
          this.patchParticipant(this.state.localId, { videoMuted: muted });
          this.emit("videoMuteStatusChanged", { muted });
        }
        return;
      }
      const isAudio = track.getType() === "audio";
      if (isAudio) this.patchParticipant(track.getParticipantId(), { audioMuted: muted });
      else if (track.getVideoType?.() !== "desktop") this.patchParticipant(track.getParticipantId(), { videoMuted: muted });
      else {
        // Jitsi ends a screen share by muting its source on viewers' side (and unmutes it if the
        // same person presents again) rather than removing the track — verified on a live server.
        this.patchParticipant(track.getParticipantId(), { desktopTrack: muted ? undefined : track });
        this.recomputeSharing();
      }
    });

    listen(E.DOMINANT_SPEAKER_CHANGED, (id: string) => {
      this.update({ dominantId: id });
      this.patchParticipant(id, { lastSpokeAt: Date.now() });
      this.emit("dominantSpeakerChanged", { id });
    });

    listen(E.USER_ROLE_CHANGED, (id: string, role: string) => {
      this.patchParticipant(id, { role });
      if (id === this.state.localId) this.update({ isModerator: role === "moderator" });
      this.emit("participantRoleChanged", { id, role });
    });

    listen(E.PARTICIPANT_PROPERTY_CHANGED, (participant: JitsiParticipant, name: string, _old: unknown, value: unknown) => {
      const id = participant.getId();
      if (name === CLIENT_PROP) {
        this.isGhost(id, value);
        return;
      }
      if (name === NATIVE_CLIENT_PROP) {
        this.patchParticipant(id, { nativeClient: value === "1" });
        return;
      }
      if (name === TEACHER_PROP) {
        this.patchParticipant(id, { isTeacher: value === "1" });
        return;
      }
      if (name === SHARE_PROP) {
        if (value === "0") this.patchParticipant(id, { desktopTrack: undefined });
        else if (!this.state.participants.find((p) => p.id === id)?.desktopTrack) {
          const track = participant.getTracks?.().filter((t) => t.getVideoType?.() === "desktop" && !t.isMuted()).pop();
          if (track) this.patchParticipant(id, { desktopTrack: track });
        }
        this.recomputeSharing();
        return;
      }
      if (name === "localRecording") {
        const on = isFlagOn(value);
        const before = this.state.participants.find((p) => p.id === id)?.recordingLocally ?? false;
        this.patchParticipant(id, { recordingLocally: on });
        if (on !== before) this.emit("localRecordingChanged", { id, on });
        return;
      }
      if (name !== "raisedHand") return;
      const at = parseRaisedHand(value);
      const handRaised = at > 0;
      const before = this.state.participants.find((p) => p.id === id);
      // Same state again (e.g. a re-sent presence): keep the original time so the queue order holds.
      if (before && before.handRaised === handRaised) return;
      this.patchParticipant(id, { handRaised, raisedAt: handRaised ? at : undefined });
      this.emit("raiseHandUpdated", { id, handRaised });
    });

    if (E.LOBBY_USER_JOINED) {
      listen(E.LOBBY_USER_JOINED, (id: string, name: string) => {
        if (this.state.knocking.some((k) => k.id === id)) return;
        const knock = { id, name: name || "Guest" };
        this.update({ knocking: [...this.state.knocking, knock] });
        this.emit("knockingParticipant", { participant: knock });
      });
    }
    if (E.LOBBY_USER_LEFT) {
      listen(E.LOBBY_USER_LEFT, (id: string) => {
        this.update({ knocking: this.state.knocking.filter((k) => k.id !== id) });
        this.emit("knockAnswered", { id });
      });
    }
    if (E.MEMBERS_ONLY_CHANGED) {
      listen(E.MEMBERS_ONLY_CHANGED, (enabled: boolean) => this.update({ membersOnly: Boolean(enabled) }));
    }

    listen(E.RECORDER_STATE_CHANGED, (session: JitsiRecordingSession) => {
      if (session.getMode?.() === "stream") return;
      const status = session.getStatus();
      if (status === "pending") return;
      const on = status === "on";
      this.recordingSessionId = on ? session.getID() : null;
      this.update({ recording: on });
      this.emit("recordingStatusChanged", { on, error: session.getError() });
    });

    listen(E.CONNECTION_INTERRUPTED, () => {
      this.update({ reconnecting: true });
      this.emit("connectionInterrupted", {});
    });
    listen(E.CONNECTION_RESTORED, () => {
      this.update({ reconnecting: false });
      this.emit("connectionRestored", {});
    });

    // Connection quality: only bucket changes reach the UI, so stats every few seconds don't re-render.
    const Q = this.lib.events.connectionQuality;
    if (Q?.LOCAL_STATS_UPDATED) {
      listen(Q.LOCAL_STATS_UPDATED, (stats: { connectionQuality?: number }) => this.setQuality(this.state.localId, stats?.connectionQuality));
    }
    if (Q?.REMOTE_STATS_UPDATED) {
      listen(Q.REMOTE_STATS_UPDATED, (id: string, stats: { connectionQuality?: number }) => this.setQuality(id, stats?.connectionQuality));
    }

    listen(E.KICKED, () => {
      // The teacher's "End the class" removes everyone (see completeAndLeave).
      this.update({ phase: "ended" });
      this.emit("readyToClose", {});
    });

    if (E.ENDPOINT_MESSAGE_RECEIVED) {
      listen(E.ENDPOINT_MESSAGE_RECEIVED, (participant: JitsiParticipant, payload: unknown) => this.handleSignal(participant?.getId?.(), payload));
    }

    // (id, text, ts, displayName): ts is set only for history the room replays to a late joiner.
    listen(E.MESSAGE_RECEIVED, (id: string, text: string, ts?: number | string, displayName?: string) => {
      if (id === this.state.localId) return;
      const name = this.state.participants.find((p) => p.id === id)?.name ?? (displayName?.trim() || "Someone");
      const at = messageTime(ts);
      const messages = [...this.state.messages, { id: `${id}-${at}-${Math.random()}`, from: id, name, text, at, self: false }];
      if (ts !== undefined) messages.sort((a, b) => a.at - b.at);
      this.update({ messages });
    });
  }

  private addRemote(user: JitsiParticipant, idArg?: string) {
    const id = idArg ?? user.getId();
    if (id === this.state.localId || this.isGhost(id, user.getProperty?.(CLIENT_PROP))) return;
    const known = this.state.participants.some((p) => p.id === id);
    const patch: Partial<NativeParticipant> = {
      name: user.getDisplayName()?.trim() || "Student",
      role: user.getRole?.() ?? "participant",
      handRaised: parseRaisedHand(user.getProperty?.("raisedHand")) > 0,
      raisedAt: parseRaisedHand(user.getProperty?.("raisedHand")) || undefined,
      nativeClient: user.getProperty?.(NATIVE_CLIENT_PROP) === "1",
      isTeacher: user.getProperty?.(TEACHER_PROP) === "1",
      recordingLocally: isFlagOn(user.getProperty?.("localRecording")),
    };
    for (const t of user.getTracks?.() ?? []) Object.assign(patch, this.trackPatch(t, false));
    if (user.getProperty?.(SHARE_PROP) === "0") patch.desktopTrack = undefined;
    this.upsertParticipant(id, patch);
    if (!known) {
      this.emit("participantJoined", { id, displayName: patch.name });
      // Someone joining mid-class learns who the teacher has spotlighted.
      if (this.state.isModerator && this.state.spotlightId) this.signal({ m2m: 1, type: "spotlight", id: this.state.spotlightId });
    }
    this.recomputeSharing();
  }

  private trackPatch(track: JitsiTrack, removed: boolean): Partial<NativeParticipant> {
    if (track.getType() === "audio") return removed ? { audioTrack: undefined, audioMuted: true } : { audioTrack: track, audioMuted: track.isMuted() };
    // A muted desktop source is a share that has stopped (see TRACK_MUTE_CHANGED).
    if (track.getVideoType?.() === "desktop") return { desktopTrack: removed || track.isMuted() ? undefined : track };
    return removed ? { videoTrack: undefined, videoMuted: true } : { videoTrack: track, videoMuted: track.isMuted() };
  }

  /** Mirrors the iframe's contentSharingParticipantsChanged. */
  private recomputeSharing() {
    const ids = this.state.participants.filter((p) => p.desktopTrack).map((p) => p.id);
    if (ids.join(",") === this.sharingIds.join(",")) return;
    this.sharingIds = ids;
    this.emit("contentSharingParticipantsChanged", { data: ids });
    this.updateReceiverConstraints();
  }

  private async toggleLocal(kind: "audio" | "video") {
    if (kind === "audio" && this.state.unmuteRequestAt) this.update({ unmuteRequestAt: null });
    let track = kind === "audio" ? this.localAudio : this.localVideo;
    if (!track) {
      // No device on join (blocked or missing) — try again now the user has asked.
      try {
        const [created] = await this.lib.createLocalTracks({ devices: [kind], constraints: this.options.configOverwrite?.constraints });
        track = created;
        // A shared video's sound may be holding the one audio slot: free it for the mic.
        if (kind === "audio") await this.releaseShareAudio();
        if (kind === "audio") this.localAudio = created;
        else this.localVideo = created;
        await this.conference?.addTrack(created);
        this.patchParticipant(this.state.localId, kind === "audio" ? { audioTrack: created, audioMuted: false } : { videoTrack: created, videoMuted: false });
        this.emit(kind === "audio" ? "audioMuteStatusChanged" : "videoMuteStatusChanged", { muted: false });
        if (kind === "audio") await this.sendShareAudio();
        this.update({ deviceError: null });
        this.refreshPreview();
        if (kind === "video") void this.reapplyBackground();
      } catch {
        this.update({ deviceError: kind === "audio" ? "Your microphone couldn't be opened — check the browser's site permissions." : "Your camera couldn't be opened — check the browser's site permissions." });
      }
      return;
    }
    const nowMuted = !track.isMuted();
    await (nowMuted ? track.mute?.() : track.unmute?.());
    this.refreshPreview();
    // TRACK_MUTE_CHANGED normally reports this; patch directly too in case it doesn't fire.
    this.patchParticipant(this.state.localId, kind === "audio" ? { audioMuted: nowMuted } : { videoMuted: nowMuted });
  }

  private async startScreenShare() {
    // A second click while the picker is still open must not start a second share.
    if (this.shareStarting) return;
    this.shareStarting = true;
    const fps = this.options.configOverwrite?.desktopSharingFrameRate;
    let desktop: JitsiTrack;
    let sound: JitsiTrack | undefined;
    try {
      const tracks = await withShareCaptureSize(() => this.lib.createLocalTracks({ devices: ["desktop"], desktopSharingFrameRate: fps }));
      desktop = tracks.find((t) => t.getType() === "video") ?? tracks[0];
      sound = tracks.find((t) => t.getType() === "audio");
      // The library then sets its own frame-rate rule, which replaces ours: put the size back.
      await (desktop as any)?.getTrack?.()?.applyConstraints?.(SHARE_CAPTURE)?.catch?.(() => undefined);
    } catch {
      // Cancelled picker or OS permission off — JitsiLive's share hint covers the latter.
      return;
    } finally {
      this.shareStarting = false;
    }
    if (!desktop || this.disposed) {
      void desktop?.dispose?.().catch(() => undefined);
      void sound?.dispose?.().catch(() => undefined);
      return;
    }
    this.localDesktop = desktop;
    this.shareAudio = sound ?? null;
    this.update({ shareSilent: !sound });
    desktop.addEventListener(this.lib.events.track.LOCAL_TRACK_STOPPED, () => void this.stopScreenShare());
    try {
      // Multi-stream (current Jitsi): the share is a second video source beside the camera.
      await this.conference?.addTrack(desktop);
      this.shareReplacedCamera = false;
    } catch {
      // Older single-stream servers: the share replaces the camera while it runs.
      await this.conference?.replaceTrack(this.localVideo, desktop).catch(() => undefined);
      this.shareReplacedCamera = true;
    }
    this.conference?.setLocalParticipantProperty(SHARE_PROP, "1");
    this.patchParticipant(this.state.localId, { desktopTrack: desktop });
    this.recomputeSharing();
    this.emit("screenSharingStatusChanged", { on: true });
    await this.sendShareAudio();
  }

  /** Makes the shared sound part of what this person sends. */
  private sendShareAudio() {
    return this.queueShareAudio(() => this.routeShareAudio(this.shareAudio));
  }

  /** Takes it out again, leaving the mic as it was (before the mic changes, or the share ends). */
  private releaseShareAudio() {
    return this.queueShareAudio(() => this.routeShareAudio(null));
  }

  private queueShareAudio(step: () => Promise<void>) {
    this.shareAudioQueue = this.shareAudioQueue.then(step).catch((err: unknown) => {
      console.warn("[classroom] couldn't send the shared sound", err);
      if (this.shareAudio) this.update({ shareSilent: true });
    });
    return this.shareAudioQueue;
  }

  private async routeShareAudio(sound: JitsiTrack | null) {
    const mic = this.localAudio;
    if (this.shareMix && (this.shareMix !== mic || !sound)) {
      const mixed = this.shareMix;
      this.shareMix = null;
      await mixed.setEffect?.(undefined);
    }
    if (this.shareAlone && (mic || this.shareAlone !== sound)) {
      const alone = this.shareAlone;
      this.shareAlone = null;
      await this.conference?.removeTrack(alone);
      this.patchParticipant(this.state.localId, { audioTrack: mic ?? undefined });
    }
    const source = sound?.getTrack?.();
    if (!sound || !source) return;
    if (mic) {
      if (this.shareMix) return;
      if (!mic.setEffect) throw new Error("This video server can't mix in shared sound.");
      await mic.setEffect(new ShareAudioEffect(source));
      this.shareMix = mic;
      // Same track object, new sound inside it: tell anyone reading it (the recorder).
      this.patchParticipant(this.state.localId, { audioTrack: mic });
    } else if (this.conference && !this.shareAlone) {
      await this.conference.addTrack(sound);
      this.shareAlone = sound;
      this.patchParticipant(this.state.localId, { audioTrack: sound });
    }
  }

  private async stopScreenShare() {
    const desktop = this.localDesktop;
    if (!desktop) return;
    this.localDesktop = null;
    const sound = this.shareAudio;
    this.shareAudio = null;
    this.update({ shareSilent: false });
    this.conference?.setLocalParticipantProperty(SHARE_PROP, "0");
    await this.releaseShareAudio();
    await sound?.dispose?.().catch(() => undefined);
    if (this.shareReplacedCamera) {
      // Put the (possibly newly chosen) camera back where the share was.
      await this.conference?.replaceTrack(desktop, this.localVideo).catch(() => undefined);
    } else {
      try {
        await this.conference?.removeTrack(desktop);
      } catch {
        await this.conference?.replaceTrack(desktop, this.localVideo).catch(() => undefined);
      }
    }
    this.shareReplacedCamera = false;
    await desktop.dispose?.().catch(() => undefined);
    this.patchParticipant(this.state.localId, { desktopTrack: undefined });
    this.recomputeSharing();
    this.emit("screenSharingStatusChanged", { on: false });
  }

  private setRaisedHand(raised: boolean) {
    const at = Date.now();
    this.conference?.setLocalParticipantProperty("raisedHand", raised ? String(at) : "");
    this.patchParticipant(this.state.localId, { handRaised: raised, raisedAt: raised ? at : undefined });
    this.emit("raiseHandUpdated", { id: this.state.localId, handRaised: raised });
  }

  private async setLobby(enabled: boolean) {
    try {
      await (enabled ? this.conference?.enableLobby?.() : this.conference?.disableLobby?.());
      this.update({ membersOnly: enabled });
    } catch {
      // Not the host yet (JitsiLive retries the default once the role lands) or this server has no
      // waiting room. Say so, so the "Waiting Room: On" chip never claims protection that isn't there.
      this.emit("lobbyChangeFailed", { enabled });
    }
  }

  private answerKnock(id: string, approve: boolean) {
    if (approve) this.conference?.lobbyApproveAccess?.(id);
    else this.conference?.lobbyDenyAccess?.(id);
    this.update({ knocking: this.state.knocking.filter((k) => k.id !== id) });
    // The page keeps its own waiting-room list; tell it this person has been dealt with.
    this.emit("knockAnswered", { id, approve });
  }

  private startRecording() {
    const mode = this.lib.constants?.recording?.mode?.FILE ?? "file";
    this.conference
      ?.startRecording({ mode })
      .then((session) => {
        this.recordingSessionId = session?.getID?.() ?? this.recordingSessionId;
      })
      .catch((err: unknown) => {
        // Same shape as the iframe's rejection: off + reason, which arms JitsiLive's watchdog retry.
        this.emit("recordingStatusChanged", { on: false, error: err instanceof Error ? err.message : String(err ?? "recording-failed") });
      });
  }

  private setQuality(id: string | null | undefined, percent: unknown) {
    const quality = qualityBucket(percent);
    const p = id ? this.state.participants.find((x) => x.id === id) : undefined;
    if (!quality || !p) return;
    if (p.isLocal) this.adaptBandwidth(quality);
    if (p.quality === quality) return;
    this.patchParticipant(id, { quality });
  }

  /**
   * On a weak link, picture gives way so voice and the lesson survive (what Meet and Zoom do):
   * after 8 seconds of "poor" our camera is sent small and others' cameras are asked for small.
   * It comes back after 20 good seconds, so a flapping link doesn't flip back and forth.
   */
  private adaptBandwidth(quality: ConnectionQuality) {
    const want = quality === "poor" ? true : quality === "good" ? false : null;
    if (want === null || want === this.lowBandwidth) {
      if (this.bandwidthTimer) clearTimeout(this.bandwidthTimer);
      this.bandwidthTimer = null;
      return;
    }
    if (this.bandwidthTimer && this.bandwidthTimerWants === want) return;
    if (this.bandwidthTimer) clearTimeout(this.bandwidthTimer);
    this.bandwidthTimerWants = want;
    this.bandwidthTimer = setTimeout(() => {
      this.bandwidthTimer = null;
      if (this.disposed) return;
      this.lowBandwidth = want;
      // 2160 is lib-jitsi-meet's "no limit of my own".
      void this.conference?.setSenderVideoConstraint?.(want ? 180 : 2160)?.catch(() => undefined);
      this.updateReceiverConstraints();
    }, want ? 8000 : 20000);
  }

  /** Swaps the camera or microphone for another device without leaving the call. */
  /**
   * A headset or webcam was unplugged: the track on it goes silent/black for good. Move to
   * whatever the browser now picks, and say so.
   */
  private onDeviceChange = () => {
    if (this.disposed || !navigator.mediaDevices?.enumerateDevices) return;
    void navigator.mediaDevices.enumerateDevices().then((devices) => {
      if (this.disposed) return;
      for (const [kind, track, deviceKind] of [["audio", this.localAudio, "audioinput"], ["video", this.localVideo, "videoinput"]] as const) {
        const id = track?.getDeviceId?.();
        // "default"/"" follow the system choice already; only a specific, now-missing device needs moving.
        if (!id || id === "default" || devices.some((d) => d.kind === deviceKind && d.deviceId === id)) continue;
        if (!devices.some((d) => d.kind === deviceKind)) {
          this.update({ deviceError: kind === "audio" ? "Your microphone was disconnected." : "Your camera was disconnected." });
          continue;
        }
        void this.switchDevice(kind, null, kind === "audio" ? "Your microphone was disconnected, so another one is being used." : "Your camera was disconnected, so another one is being used.");
      }
    }).catch(() => undefined);
  };

  /** Swaps the camera or microphone without leaving the call; null = the browser's default. */
  private async switchDevice(kind: "audio" | "video", deviceId: string | null, notice?: string) {
    if (deviceId === "") return;
    const old = kind === "audio" ? this.localAudio : this.localVideo;
    let created: JitsiTrack;
    try {
      [created] = await this.lib.createLocalTracks({
        devices: [kind],
        constraints: this.options.configOverwrite?.constraints,
        ...(deviceId ? (kind === "audio" ? { micDeviceId: deviceId } : { cameraDeviceId: deviceId }) : {}),
      });
    } catch {
      this.update({ deviceError: kind === "audio" ? "That microphone couldn't be opened." : "That camera couldn't be opened." });
      return;
    }
    if (this.disposed) {
      void created.dispose?.().catch(() => undefined);
      return;
    }
    // Keep the mute state: switching device must never switch someone's mic on.
    const wasMuted = old ? old.isMuted() : false;
    if (wasMuted) await created.mute?.();
    if (kind === "audio") await this.releaseShareAudio();
    if (this.conference) {
      // On an older server the share took the camera's place: swap the camera quietly and put it
      // back when the share stops. On current servers the camera is sent beside the share.
      if (kind === "video" && this.localDesktop && this.shareReplacedCamera) {
        /* picked up again when the share stops */
      } else if (old) {
        await this.conference.replaceTrack(old, created).catch(() => undefined);
      } else {
        await this.conference.addTrack(created).catch(() => undefined);
      }
    }
    // Adopt the new track before disposing the old one, so nothing reacting to the old track
    // ending can mistake it for the current device.
    if (kind === "audio") this.localAudio = created;
    else this.localVideo = created;
    void old?.dispose?.().catch(() => undefined);
    if (kind === "video") void this.reapplyBackground();
    else await this.sendShareAudio();
    this.patchParticipant(this.state.localId, kind === "audio" ? { audioTrack: created, audioMuted: wasMuted } : { videoTrack: created, videoMuted: wasMuted });
    this.update(kind === "audio" ? { micId: deviceId, deviceError: notice ?? null } : { cameraId: deviceId, deviceError: notice ?? null });
    this.refreshPreview();
  }

  /** Blur or replace what is behind the person on the local camera (see virtualBackground.ts). */
  private bgQueue: Promise<void> = Promise.resolve();
  private applyBackground(choice: BackgroundChoice): Promise<void> {
    // lib-jitsi-meet refuses a second setEffect while one is still switching the stream, which used to
    // drop a quick second pick back to "no background". Run the picks one after the other instead.
    this.update({ background: choice });
    this.bgQueue = this.bgQueue.then(() => this.runBackground(this.state.background)).catch(() => undefined);
    return this.bgQueue;
  }

  private async runBackground(choice: BackgroundChoice) {
    const track = this.localVideo as (JitsiTrack & { setEffect?: (e: unknown) => Promise<void> }) | null;
    if (!track?.setEffect) return;
    try {
      if (choice.kind === "none") {
        await track.setEffect(undefined);
        this.bgEffect = null;
      } else {
        if (this.bgEffect) this.bgEffect.setChoice(choice);
        else {
          const effect = new VirtualBackgroundEffect(choice);
          // The engine loads in the background; if it can't (blocked WebAssembly, offline), say so
          // instead of silently showing the plain camera.
          effect.onError = () => {
            if (this.bgEffect !== effect) return;
            this.bgEffect = null;
            void track.setEffect?.(undefined).catch(() => undefined);
            this.update({ background: { kind: "none" }, deviceError: "Background effects couldn't start on this device or network. Your normal camera is being used." });
            this.refreshPreview();
          };
          this.bgEffect = effect;
          await track.setEffect(effect);
        }
      }
    } catch {
      this.bgEffect = null;
      this.update({ background: { kind: "none" }, deviceError: "Your background couldn't be changed on this device." });
    }
    this.refreshPreview();
  }

  private async reapplyBackground() {
    const choice = this.state.background;
    this.bgEffect = null;
    if (choice.kind !== "none") await this.applyBackground(choice);
  }

  private setPinned(id: string | null) {
    this.update({ pinnedId: id });
    this.emit("pinnedEndpointChanged", { id });
    this.updateReceiverConstraints();
  }

  /** Ask the bridge for HD only for what's on the main stage; the grid gets small layers. */
  private updateReceiverConstraints() {
    const conf = this.conference;
    if (!conf?.setReceiverConstraints) return;
    const targets = this.qualityTargets;
    const stageIds = new Set([this.state.pinnedId, ...this.sharingIds].filter(Boolean) as string[]);
    const onStageSources: string[] = [];
    const constraints: Record<string, { maxHeight: number }> = {};
    for (const p of this.remotes()) {
      for (const t of [p.videoTrack, p.desktopTrack]) {
        const source = t?.getSourceName?.();
        if (!source) continue;
        let maxHeight: number;
        if (targets) {
          // Exactly what the screen shows; 0 stops video for tiles that are off-page or hidden.
          maxHeight = targets[t === p.desktopTrack ? `${p.id}:screen` : p.id] ?? 0;
        } else {
          const onStage = stageIds.has(p.id) && (t === p.desktopTrack || !p.desktopTrack);
          maxHeight = onStage ? 720 : 360;
        }
        // Weak link: small cameras. The shared screen is the lesson, so it keeps its size.
        if (this.lowBandwidth && t !== p.desktopTrack) maxHeight = Math.min(maxHeight, 180);
        constraints[source] = { maxHeight };
        if (maxHeight >= 720) onStageSources.push(source);
      }
    }
    try {
      // New sources (before the screen reports them) get a small layer rather than nothing.
      conf.setReceiverConstraints({ lastN: -1, defaultConstraints: { maxHeight: targets ? 180 : 360 }, constraints, onStageSources });
    } catch {
      /* older bridge without source-name constraints */
    }
  }
}
