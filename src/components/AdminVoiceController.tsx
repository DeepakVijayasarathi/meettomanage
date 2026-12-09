import { useEffect, useRef, useState } from "react";
import { AudioLines, Bot, CheckCircle2, Gauge, History, Languages, Mic, MicOff, Navigation, Send, ShieldCheck, Sparkles, Trash2, UserRound, Volume2, VolumeX, WandSparkles } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { askBusinessCopilot } from "@/api/chatbot";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InlineAlert } from "@/components/InlineAlert";
import { resolveAdminVoiceCommand } from "@/components/adminVoiceCommands";
import { bestVoice, inferredVoiceProfile, speechText, VOICE_LANGUAGES, voicesForLanguage, type VoiceProfile } from "@/lib/speech";

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
interface VoiceHistoryItem { command: string; kind: "navigate" | "query" | "blocked" | "help"; createdAt: string; }
const HISTORY_KEY = "m2m.admin.voice-history.v1";
const VOICE_SETTINGS_KEY = "m2m.admin.voice-settings.v1";
function loadHistory(): VoiceHistoryItem[] { try { const items = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]") as VoiceHistoryItem[]; return Array.isArray(items) ? items.slice(0, 8) : []; } catch { return []; } }
function loadVoiceSettings() { try { return JSON.parse(localStorage.getItem(VOICE_SETTINGS_KEY) ?? "{}") as { language?: string; voiceUri?: string; rate?: number; profile?: VoiceProfile }; } catch { return {}; } }

function recognitionConstructor() {
  const browser = window as typeof window & { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike };
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

export function AdminVoiceController() {
  const initialVoiceSettings = loadVoiceSettings();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [working, setWorking] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [speechEnabled, setSpeechEnabled] = useState(true);
  const [language, setLanguage] = useState(initialVoiceSettings.language ?? "en-IN");
  const [voiceUri, setVoiceUri] = useState(initialVoiceSettings.voiceUri ?? "");
  const [voiceProfile, setVoiceProfile] = useState<VoiceProfile>(initialVoiceSettings.profile ?? "automatic");
  const [speechRate, setSpeechRate] = useState(initialVoiceSettings.rate ?? 0.96);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [transcript, setTranscript] = useState("");
  const [answer, setAnswer] = useState("Say “open billing” or ask “what needs my attention today?”");
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<VoiceHistoryItem[]>(loadHistory);
  const recognition = useRef<SpeechRecognitionLike | null>(null);
  const supported = typeof window !== "undefined" && Boolean(recognitionConstructor());
  const canSpeak = typeof window !== "undefined" && "speechSynthesis" in window;
  const matchingVoices = voicesForLanguage(voices, language);
  const agentState = listening ? "Listening" : working ? "Thinking" : speaking ? "Speaking" : "Ready";
  function remember(command: string, kind: VoiceHistoryItem["kind"]) {
    const next = [{ command, kind, createdAt: new Date().toISOString() }, ...history.filter((item) => item.command !== command)].slice(0, 8);
    setHistory(next); localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  }

  function stopSpeaking() {
    if (canSpeak) window.speechSynthesis.cancel();
    setSpeaking(false);
  }

  function speak(text: string) {
    if (!speechEnabled || !canSpeak) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(speechText(text));
    const selectedVoice = bestVoice(voices, language, voiceUri, voiceProfile);
    utterance.lang = selectedVoice?.lang ?? language;
    if (selectedVoice) utterance.voice = selectedVoice;
    utterance.rate = speechRate;
    utterance.pitch = 1.02;
    utterance.onstart = () => setSpeaking(true);
    utterance.onend = utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utterance);
  }

  async function execute(value = transcript) {
    let text = value.trim();
    if (!text || working) return;
    if (/^(repeat|repeat last|do that again)$/i.test(text) && history[0]) { text = history[0].command; setTranscript(text); }
    setError(null);
    const command = resolveAdminVoiceCommand(text);
    setAnswer(command.response);
    if (command.kind === "navigate") {
      remember(text, command.kind);
      speak(command.response);
      window.setTimeout(() => { navigate(command.path); setOpen(false); }, 450);
      return;
    }
    if (command.kind === "blocked" || command.kind === "help") {
      remember(text, command.kind);
      speak(command.response);
      return;
    }
    setWorking(true);
    try {
      const result = await askBusinessCopilot(`[Voice controller on ${location.pathname}] ${command.prompt}`, []);
      setAnswer(result.answer);
      remember(text, command.kind);
      speak(result.answer);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "The voice assistant could not answer.";
      setError(message);
      setAnswer("I could not complete that analysis. You can still use voice navigation.");
    } finally {
      setWorking(false);
    }
  }

  function toggleListening() {
    if (listening) { recognition.current?.stop(); setListening(false); return; }
    const Recognition = recognitionConstructor();
    if (!Recognition) { setError("Voice input needs Chrome, Edge, or Safari. You can type a command below."); return; }
    stopSpeaking();
    setOpen(true);
    setError(null);
    const next = new Recognition();
    next.lang = language;
    next.interimResults = true;
    next.continuous = false;
    next.onresult = (event) => {
      let value = "";
      let final = false;
      for (let index = 0; index < event.results.length; index += 1) {
        value += event.results[index][0].transcript;
        final ||= event.results[index].isFinal;
      }
      setTranscript(value.trim());
      if (final && value.trim()) { next.stop(); void execute(value); }
    };
    next.onerror = (event) => {
      setListening(false);
      setError(event.error === "not-allowed" || event.error === "service-not-allowed" ? "Microphone access is blocked. Allow it in your browser or type a command." : event.error === "no-speech" ? "No speech was detected. Try again or type a command." : "Voice input stopped. Please try again.");
    };
    next.onend = () => setListening(false);
    recognition.current = next;
    try { next.start(); setListening(true); } catch { setError("Voice input could not start. Please try again."); }
  }

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (event.altKey && event.key.toLowerCase() === "v") { event.preventDefault(); setOpen(true); }
    };
    const openFromDashboard = () => setOpen(true);
    window.addEventListener("keydown", shortcut);
    window.addEventListener("m2m:open-admin-voice", openFromDashboard);
    return () => { window.removeEventListener("keydown", shortcut); window.removeEventListener("m2m:open-admin-voice", openFromDashboard); recognition.current?.abort(); stopSpeaking(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!canSpeak) return;
    const loadVoices = () => setVoices(window.speechSynthesis.getVoices());
    loadVoices();
    window.speechSynthesis.addEventListener?.("voiceschanged", loadVoices);
    return () => window.speechSynthesis.removeEventListener?.("voiceschanged", loadVoices);
  }, [canSpeak]);

  useEffect(() => {
    localStorage.setItem(VOICE_SETTINGS_KEY, JSON.stringify({ language, voiceUri, rate: speechRate, profile: voiceProfile }));
  }, [language, voiceUri, speechRate, voiceProfile]);

  return <>
    <button type="button" onClick={() => setOpen(true)} className="group fixed bottom-[140px] left-4 z-50 flex h-12 items-center gap-2 overflow-hidden rounded-full border border-primary/25 bg-card/95 px-3.5 text-sm font-semibold text-primary shadow-[0_10px_35px_-12px_hsl(var(--primary)/0.65)] backdrop-blur transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:bottom-6 sm:left-auto sm:right-[8.5rem]" aria-label="Open Admin Voice Controller" title="Admin Voice Controller (Alt+V)">
      <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-primary/10 to-transparent transition-transform duration-700 group-hover:translate-x-full" /><span className="relative grid h-7 w-7 place-items-center rounded-full bg-primary text-primary-foreground"><Mic className="h-3.5 w-3.5" /></span><span className="relative hidden md:inline">Ask admin AI</span><span className="relative hidden rounded border bg-muted/70 px-1.5 py-0.5 text-[9px] font-medium text-muted-foreground lg:inline">Alt V</span>
    </button>
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) { recognition.current?.abort(); setListening(false); stopSpeaking(); } }}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto border-primary/20 p-0 shadow-2xl">
        <div className="relative overflow-hidden border-b bg-gradient-to-br from-primary/15 via-background to-accent/30 px-6 pb-5 pt-6"><div className="pointer-events-none absolute -right-16 -top-20 h-52 w-52 rounded-full bg-primary/10 blur-3xl" /><DialogHeader className="relative"><div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/25"><Bot className="h-5 w-5" /></span><div><DialogTitle className="text-xl">Aira · Admin Voice Agent</DialogTitle><p className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-success"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-success" />Secure operational copilot</p></div></div><DialogDescription className="mt-3 max-w-xl">Speak naturally to navigate the portal or understand live academy performance. Sensitive actions always require human confirmation.</DialogDescription></DialogHeader></div>
        <div className="space-y-4 p-5 sm:p-6">
        <div className="flex flex-col items-center rounded-3xl border border-primary/15 bg-gradient-to-b from-primary/[0.06] to-background px-5 py-6 text-center shadow-sm">
          <button type="button" onClick={toggleListening} disabled={working || !supported} className="group relative grid h-24 w-24 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60" aria-label={listening ? "Stop listening" : "Start listening"}><span className={`absolute inset-0 rounded-full bg-primary/15 ${listening || speaking ? "animate-ping" : "animate-pulse"}`} /><span className={`absolute inset-2 rounded-full bg-gradient-to-br shadow-xl transition-all ${listening ? "from-destructive to-destructive/70 shadow-destructive/25" : working ? "from-primary/70 to-primary shadow-primary/25" : speaking ? "from-success to-primary shadow-success/20" : "from-primary to-primary/70 shadow-primary/25 group-hover:scale-105"}`} /><span className="relative text-primary-foreground">{listening ? <MicOff className="h-8 w-8" /> : working ? <Sparkles className="h-8 w-8 animate-pulse" /> : speaking ? <AudioLines className="h-8 w-8" /> : <Mic className="h-8 w-8" />}</span></button>
          <p className="mt-3 text-base font-bold">{agentState}</p><p className="mt-1 text-xs text-muted-foreground">{listening ? "Speak now — I’ll respond when you finish" : working ? "Reviewing live academy information" : speaking ? "Delivering your answer" : "Tap the microphone or type a command"}</p>
          {(listening || speaking) && <div className="mt-3 flex h-5 items-center gap-1" aria-hidden="true">{[10, 18, 13, 20, 9, 16, 12].map((height, index) => <span key={index} className="w-1 animate-pulse rounded-full bg-primary" style={{ height, animationDelay: `${index * 90}ms` }} />)}</div>}
        </div>
        <div className="rounded-2xl border bg-gradient-to-br from-muted/50 to-background p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" onClick={() => { setSpeechEnabled((value) => !value); stopSpeaking(); }} disabled={!canSpeak}>{speechEnabled ? <Volume2 className="mr-2 h-4 w-4" /> : <VolumeX className="mr-2 h-4 w-4" />}{speechEnabled ? "Voice replies on" : "Voice replies off"}</Button>
            <label className="flex items-center gap-2 rounded-md border bg-background px-2 text-sm"><Languages className="h-4 w-4 text-primary" /><select value={language} onChange={(event) => { setLanguage(event.target.value); setVoiceUri(""); }} className="h-9 min-w-0 bg-transparent outline-none" aria-label="Voice language">{VOICE_LANGUAGES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          </div>
          {speechEnabled && canSpeak && <div className="mt-3 overflow-hidden rounded-2xl border bg-background/75 shadow-sm"><div className="flex items-center justify-between border-b bg-muted/25 px-4 py-3"><div><p className="flex items-center gap-2 text-sm font-semibold"><WandSparkles className="h-4 w-4 text-primary" />Voice studio</p><p className="mt-0.5 text-[11px] text-muted-foreground">Personalise how Aira sounds</p></div><span className="rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-semibold text-primary">{matchingVoices.length} voices available</span></div><div className="space-y-4 p-4"><fieldset><legend className="mb-2 text-xs font-semibold text-muted-foreground">Voice personality</legend><div className="grid grid-cols-3 gap-2">{([{ value: "automatic", label: "Best match", icon: WandSparkles }, { value: "female", label: "Female", icon: UserRound }, { value: "male", label: "Male", icon: UserRound }] as const).map(({ value, label, icon: Icon }) => <button key={value} type="button" onClick={() => { setVoiceProfile(value); setVoiceUri(""); }} aria-pressed={voiceProfile === value} className={`flex min-h-16 flex-col items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-semibold transition-all ${voiceProfile === value ? "border-primary bg-primary/10 text-primary shadow-sm ring-1 ring-primary/15" : "bg-background text-muted-foreground hover:border-primary/30 hover:text-foreground"}`}><Icon className="h-4 w-4" />{label}</button>)}</div></fieldset><div className="grid gap-4 sm:grid-cols-[1fr_auto]"><label className="grid gap-1.5 text-xs font-semibold text-muted-foreground">Installed voice<select value={voiceUri} onChange={(event) => setVoiceUri(event.target.value)} className="h-10 min-w-0 rounded-lg border bg-background px-3 text-xs outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"><option value="">Use {voiceProfile === "automatic" ? "best available voice" : `${voiceProfile} preference`}</option>{matchingVoices.map((voice) => { const profile = inferredVoiceProfile(voice); return <option key={voice.voiceURI} value={voice.voiceURI}>{voice.name}{profile !== "unknown" ? ` · ${profile === "female" ? "Female" : "Male"}` : ""}{/natural|neural|online|enhanced|premium/i.test(voice.name) ? " · Natural" : ""}</option>; })}</select></label><Button type="button" className="h-10 self-end" variant="outline" onClick={() => speak("Hello. I am Aira, your academy operations assistant.")}><Volume2 className="mr-1.5 h-4 w-4" />Preview voice</Button></div><fieldset><legend className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><Gauge className="h-3.5 w-3.5" />Speaking pace</legend><div className="grid grid-cols-3 rounded-xl bg-muted/50 p-1">{[{ value: 0.85, label: "Calm" }, { value: 0.96, label: "Natural" }, { value: 1.08, label: "Quick" }].map((option) => <button key={option.value} type="button" onClick={() => setSpeechRate(option.value)} aria-pressed={speechRate === option.value} className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${speechRate === option.value ? "bg-background text-primary shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>{option.label}</button>)}</div></fieldset><p className="text-[10px] leading-4 text-muted-foreground">Female and male profiles are inferred from common system voice names because browsers do not publish voice gender. Select a named voice for exact control.</p></div></div>}
          {speechEnabled && canSpeak && matchingVoices.length === 0 && <p className="mt-2 text-xs text-warning-foreground">No installed voice exactly matches this language. Your browser will use its closest available voice.</p>}
          {!supported && <p className="mt-2 text-xs text-warning-foreground">Speech recognition is unavailable in this browser. Typed commands still work.</p>}
          <div className="mt-3 flex gap-2 rounded-2xl border bg-background p-1.5 shadow-inner focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/10"><input value={transcript} onChange={(event) => setTranscript(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void execute(); } }} maxLength={1000} placeholder={listening ? "Listening…" : "Ask Aira or say ‘open billing’"} className="h-10 min-w-0 flex-1 bg-transparent px-2 text-sm outline-none" disabled={working} /><Button className="h-10 rounded-xl px-4" type="button" onClick={() => void execute()} disabled={working || !transcript.trim()}><Send className="mr-2 h-4 w-4" />{working ? "Thinking…" : "Ask Aira"}</Button></div>
        </div>
        {error && <InlineAlert variant="error">{error}</InlineAlert>}
        <div className="relative overflow-hidden rounded-2xl border border-primary/15 bg-primary/[0.035] p-4" aria-live="polite"><div className="absolute left-0 top-0 h-full w-1 bg-gradient-to-b from-primary to-primary/20" /><div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{working ? <Sparkles className="h-4 w-4 animate-pulse text-primary" /> : <CheckCircle2 className="h-4 w-4 text-success" />}Controller response</div><p className="mt-2 whitespace-pre-wrap text-sm leading-6">{answer}</p>{speaking && <button type="button" onClick={stopSpeaking} className="mt-2 text-xs font-medium text-primary hover:underline">Stop speaking</button>}</div>
        <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-lg border p-3"><p className="flex items-center gap-2 text-sm font-semibold"><Navigation className="h-4 w-4 text-primary" />Navigation examples</p><p className="mt-1 text-xs leading-5 text-muted-foreground">“Open billing” · “Go to users” · “Show reports” · “Open AI insights”</p></div><div className="rounded-lg border p-3"><p className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="h-4 w-4 text-primary" />Analysis examples</p><p className="mt-1 text-xs leading-5 text-muted-foreground">“What needs attention today?” · “Analyze overdue fees” · “Which students are at risk?”</p></div></div>
        <div><p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Try a quick command</p><div className="grid gap-2 sm:grid-cols-3">{[{ icon: <Navigation className="h-4 w-4" />, label: "Open billing" }, { icon: <Sparkles className="h-4 w-4" />, label: "What needs attention?" }, { icon: <AudioLines className="h-4 w-4" />, label: "Analyze overdue fees" }].map((item) => <button key={item.label} type="button" onClick={() => { setTranscript(item.label); void execute(item.label); }} disabled={working} className="flex items-center gap-2 rounded-xl border bg-card p-3 text-left text-xs font-semibold transition hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-sm disabled:opacity-50"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">{item.icon}</span>{item.label}</button>)}</div></div>
        <div className="rounded-lg border p-3"><div className="flex items-center justify-between gap-2"><p className="flex items-center gap-2 text-sm font-semibold"><History className="h-4 w-4 text-primary" />Recent voice commands</p>{history.length > 0 && <button type="button" onClick={() => { setHistory([]); localStorage.removeItem(HISTORY_KEY); }} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" />Clear</button>}</div>{history.length === 0 ? <p className="mt-2 text-xs text-muted-foreground">Commands stay in this browser so you can repeat them quickly.</p> : <div className="mt-2 flex flex-wrap gap-2">{history.slice(0, 5).map((item) => <button key={`${item.createdAt}-${item.command}`} type="button" onClick={() => { setTranscript(item.command); void execute(item.command); }} disabled={working} className="max-w-full truncate rounded-full border bg-background px-3 py-1.5 text-xs hover:border-primary hover:text-primary">{item.command}</button>)}</div>}</div>
        <div className="flex items-start gap-2 rounded-lg border border-success/30 bg-success/5 p-3 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" /><span>Safety boundary: voice can navigate and analyze. Sending messages, payments, refunds, approvals, deletion, suspension, enrollment, and account changes require the normal portal screen and human confirmation.</span></div></div>
      </DialogContent>
    </Dialog>
  </>;
}
