import { useEffect, useRef, useState } from "react";
import { Bot, CheckCircle2, History, Mic, MicOff, Navigation, Send, ShieldCheck, Sparkles, Trash2, Volume2, VolumeX } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { askBusinessCopilot } from "@/api/chatbot";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InlineAlert } from "@/components/InlineAlert";
import { resolveAdminVoiceCommand } from "@/components/adminVoiceCommands";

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
function loadHistory(): VoiceHistoryItem[] { try { const items = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]") as VoiceHistoryItem[]; return Array.isArray(items) ? items.slice(0, 8) : []; } catch { return []; } }

function recognitionConstructor() {
  const browser = window as typeof window & { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike };
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

export function AdminVoiceController() {
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [working, setWorking] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [speechEnabled, setSpeechEnabled] = useState(true);
  const [language, setLanguage] = useState("en-IN");
  const [transcript, setTranscript] = useState("");
  const [answer, setAnswer] = useState("Say “open billing” or ask “what needs my attention today?”");
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<VoiceHistoryItem[]>(loadHistory);
  const recognition = useRef<SpeechRecognitionLike | null>(null);
  const supported = typeof window !== "undefined" && Boolean(recognitionConstructor());
  const canSpeak = typeof window !== "undefined" && "speechSynthesis" in window;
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
    const utterance = new SpeechSynthesisUtterance(text.replace(/[*#_`]/g, "").slice(0, 1800));
    utterance.lang = language;
    utterance.rate = 0.97;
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
    window.addEventListener("keydown", shortcut);
    return () => { window.removeEventListener("keydown", shortcut); recognition.current?.abort(); stopSpeaking(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <>
    <button type="button" onClick={() => setOpen(true)} className="group fixed bottom-[140px] left-4 z-50 flex h-12 items-center gap-2 overflow-hidden rounded-full border border-primary/25 bg-card/95 px-3.5 text-sm font-semibold text-primary shadow-[0_10px_35px_-12px_hsl(var(--primary)/0.65)] backdrop-blur transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:bottom-6 sm:left-auto sm:right-[8.5rem]" aria-label="Open Admin Voice Controller" title="Admin Voice Controller (Alt+V)">
      <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-primary/10 to-transparent transition-transform duration-700 group-hover:translate-x-full" /><span className="relative grid h-7 w-7 place-items-center rounded-full bg-primary text-primary-foreground"><Mic className="h-3.5 w-3.5" /></span><span className="relative hidden md:inline">Ask admin AI</span><span className="relative hidden rounded border bg-muted/70 px-1.5 py-0.5 text-[9px] font-medium text-muted-foreground lg:inline">Alt V</span>
    </button>
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) { recognition.current?.abort(); setListening(false); stopSpeaking(); } }}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto border-primary/20 shadow-2xl">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><Bot className="h-5 w-5 text-primary" />Admin Voice Controller</DialogTitle><DialogDescription>Navigate the portal and ask Ollama for live operational analysis. Record-changing actions remain manual.</DialogDescription></DialogHeader>
        <div className="rounded-2xl border bg-gradient-to-br from-muted/50 to-background p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant={listening ? "destructive" : "default"} onClick={toggleListening} disabled={working || !supported} className={listening ? "animate-pulse" : ""}>{listening ? <MicOff className="mr-2 h-4 w-4" /> : <Mic className="mr-2 h-4 w-4" />}{listening ? "Stop listening" : "Start listening"}</Button>
            <Button type="button" variant="outline" onClick={() => { setSpeechEnabled((value) => !value); stopSpeaking(); }} disabled={!canSpeak}>{speechEnabled ? <Volume2 className="mr-2 h-4 w-4" /> : <VolumeX className="mr-2 h-4 w-4" />}{speechEnabled ? "Voice replies on" : "Voice replies off"}</Button>
            <select value={language} onChange={(event) => setLanguage(event.target.value)} className="h-10 rounded-md border bg-background px-3 text-sm" aria-label="Voice language"><option value="en-IN">English (India)</option><option value="hi-IN">Hindi</option><option value="ta-IN">Tamil</option></select>
          </div>
          {!supported && <p className="mt-2 text-xs text-warning-foreground">Speech recognition is unavailable in this browser. Typed commands still work.</p>}
          <div className="mt-3 flex gap-2"><input value={transcript} onChange={(event) => setTranscript(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void execute(); } }} maxLength={1000} placeholder={listening ? "Listening…" : "Type or speak an admin command"} className="h-10 min-w-0 flex-1 rounded-md border bg-background px-3 text-sm" disabled={working} /><Button type="button" onClick={() => void execute()} disabled={working || !transcript.trim()}><Send className="mr-2 h-4 w-4" />{working ? "Analyzing…" : "Run"}</Button></div>
        </div>
        {error && <InlineAlert variant="error">{error}</InlineAlert>}
        <div className="relative overflow-hidden rounded-2xl border border-primary/15 bg-primary/[0.035] p-4" aria-live="polite"><div className="absolute left-0 top-0 h-full w-1 bg-gradient-to-b from-primary to-primary/20" /><div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{working ? <Sparkles className="h-4 w-4 animate-pulse text-primary" /> : <CheckCircle2 className="h-4 w-4 text-success" />}Controller response</div><p className="mt-2 whitespace-pre-wrap text-sm leading-6">{answer}</p>{speaking && <button type="button" onClick={stopSpeaking} className="mt-2 text-xs font-medium text-primary hover:underline">Stop speaking</button>}</div>
        <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-lg border p-3"><p className="flex items-center gap-2 text-sm font-semibold"><Navigation className="h-4 w-4 text-primary" />Navigation examples</p><p className="mt-1 text-xs leading-5 text-muted-foreground">“Open billing” · “Go to users” · “Show reports” · “Open AI insights”</p></div><div className="rounded-lg border p-3"><p className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="h-4 w-4 text-primary" />Analysis examples</p><p className="mt-1 text-xs leading-5 text-muted-foreground">“What needs attention today?” · “Analyze overdue fees” · “Which students are at risk?”</p></div></div>
        <div className="rounded-lg border p-3"><div className="flex items-center justify-between gap-2"><p className="flex items-center gap-2 text-sm font-semibold"><History className="h-4 w-4 text-primary" />Recent voice commands</p>{history.length > 0 && <button type="button" onClick={() => { setHistory([]); localStorage.removeItem(HISTORY_KEY); }} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" />Clear</button>}</div>{history.length === 0 ? <p className="mt-2 text-xs text-muted-foreground">Commands stay in this browser so you can repeat them quickly.</p> : <div className="mt-2 flex flex-wrap gap-2">{history.slice(0, 5).map((item) => <button key={`${item.createdAt}-${item.command}`} type="button" onClick={() => { setTranscript(item.command); void execute(item.command); }} disabled={working} className="max-w-full truncate rounded-full border bg-background px-3 py-1.5 text-xs hover:border-primary hover:text-primary">{item.command}</button>)}</div>}</div>
        <div className="flex items-start gap-2 rounded-lg border border-success/30 bg-success/5 p-3 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" /><span>Safety boundary: voice can navigate and analyze. Sending messages, payments, refunds, approvals, deletion, suspension, enrollment, and account changes require the normal portal screen and human confirmation.</span></div>
      </DialogContent>
    </Dialog>
  </>;
}
