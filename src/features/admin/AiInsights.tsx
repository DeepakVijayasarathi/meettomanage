import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, BookOpenCheck, BriefcaseBusiness, CheckCircle2, Clipboard, Download, GraduationCap, IndianRupee, Mail, Mic, MicOff, RefreshCw, RotateCcw, Send, Sparkles, Trash2, TrendingDown, TrendingUp, Users, Volume2, VolumeX, WalletCards } from "lucide-react";
import { askBusinessCopilot, createAdminCommunicationDraft, getBusinessAiBrief, type AdminCommunicationDraftResponse, type BusinessAiBrief, type BusinessCopilotMessage } from "@/api/chatbot";
import { useApiData } from "@/api/hooks";
import { PageHeader } from "@/components/PageHeader";
import { InlineAlert } from "@/components/InlineAlert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency, formatDate } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { AdminAiActionBoard } from "@/components/AdminAiActionBoard";
import { AdminBusinessSimulator } from "@/components/AdminBusinessSimulator";
import { bestVoice, speechText, VOICE_LANGUAGES } from "@/lib/speech";

type Priority = "All" | "Action needed" | "Monitor" | "On track";
type CopilotMode = "Executive" | "Finance" | "Students" | "Classes" | "Growth";
type CopilotUiMessage = BusinessCopilotMessage & { generatedAtUtc?: string; aiPowered?: boolean };
// v3 intentionally starts clean: v2 may contain deterministic outage fallbacks that
// providers can mimic as prior assistant answers after service recovery.
const CHAT_STORAGE_KEY = "m2m.admin.business-copilot.v3";
const modes: { name: CopilotMode; icon: ReactNode; prompts: string[] }[] = [
  { name: "Executive", icon: <BriefcaseBusiness className="h-3.5 w-3.5" />, prompts: ["Give me today's top three owner actions", "What needs immediate attention?", "Create a concise daily operating brief"] },
  { name: "Finance", icon: <IndianRupee className="h-3.5 w-3.5" />, prompts: ["Analyze this month's cost, contribution, margin, and forecast", "Where can I reduce cost without hurting classes?", "Prioritize overdue recovery by financial impact", "What finance data is missing before I can trust profit?"] },
  { name: "Students", icon: <Users className="h-3.5 w-3.5" />, prompts: ["Which students need attention today?", "Compare attendance and engagement risks", "Draft a student follow-up priority list"] },
  { name: "Classes", icon: <GraduationCap className="h-3.5 w-3.5" />, prompts: ["Summarize recent class delivery", "Which classes need teacher follow-up?", "Identify missing notes and delivery risks"] },
  { name: "Growth", icon: <TrendingUp className="h-3.5 w-3.5" />, prompts: ["Where are the biggest growth opportunities?", "What operational issue may limit growth?", "Suggest three improvements from current data"] },
];
interface SpeechRecognitionLike {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((event: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null; onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
}
function speechRecognitionCtor() {
  const w = window as typeof window & { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

function renderInlineMarkdown(text: string) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={index} className="font-semibold text-foreground">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return <code key={index} className="rounded bg-muted px-1 py-0.5 text-[0.9em] text-foreground">{part.slice(1, -1)}</code>;
    }
    return <span key={index}>{part}</span>;
  });
}

function CopilotResponse({ content }: { content: string }) {
  type ResponseBlock =
    | { kind: "text"; text: string; heading?: boolean }
    | { kind: "action"; number: string; title: string; details: string[] }
    | { kind: "note"; title: string; details: string[] };

  const blocks: ResponseBlock[] = [];
  let active: Extract<ResponseBlock, { kind: "action" | "note" }> | null = null;
  const finishActive = () => { if (active) blocks.push(active); active = null; };

  for (const rawLine of content.replace(/\r\n?/g, "\n").split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;

    const numbered = line.match(/^(\d+)[.)]\s+(.+)$/);
    if (numbered) {
      finishActive();
      active = { kind: "action", number: numbered[1], title: numbered[2], details: [] };
      continue;
    }

    const note = line.match(/^\*\*(Note[^*]*)\*\*$/i);
    if (note) {
      finishActive();
      active = { kind: "note", title: note[1], details: [] };
      continue;
    }

    const bullet = line.match(/^[-*•]\s+(.+)$/);
    if (bullet && active) {
      active.details.push(bullet[1]);
      continue;
    }
    if (active) {
      active.details.push(line);
      continue;
    }

    const heading = line.match(/^#{1,3}\s+(.+)$/);
    blocks.push({ kind: "text", text: heading?.[1] ?? line, heading: Boolean(heading) });
  }
  finishActive();

  return <div className="space-y-3 text-sm leading-6 text-foreground/90">
    {blocks.map((block, index) => {
      if (block.kind === "action") return <section key={index} className="overflow-hidden rounded-xl border border-border/80 bg-gradient-to-br from-background via-background to-primary/[0.035] shadow-sm">
        <div className="flex items-start gap-3 border-b border-border/70 px-4 py-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground shadow-sm">{block.number}</span>
          <h4 className="min-w-0 pt-0.5 text-[15px] font-semibold leading-6 text-foreground">{renderInlineMarkdown(block.title)}</h4>
        </div>
        {block.details.length > 0 && <div className="grid gap-2 p-3 sm:grid-cols-2">
          {block.details.map((detail, detailIndex) => {
            const isFinancial = /financial impact|revenue|cost|profit|margin/i.test(detail);
            return <div key={detailIndex} className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 ${isFinancial ? "border-amber-200/80 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/20" : "border-border/60 bg-muted/35"}`}>
              {isFinancial ? <IndianRupee className="mt-1 h-4 w-4 shrink-0 text-amber-600" /> : <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-primary" />}
              <p className="min-w-0 text-[13px] leading-5">{renderInlineMarkdown(detail)}</p>
            </div>;
          })}
        </div>}
      </section>;

      if (block.kind === "note") return <aside key={index} className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900/60 dark:bg-amber-950/20">
        <div className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-200"><AlertTriangle className="h-4 w-4" />{renderInlineMarkdown(block.title)}</div>
        {block.details.length > 0 && <div className="mt-2 space-y-1.5 pl-6">{block.details.map((detail, detailIndex) => <p key={detailIndex} className="text-[13px] leading-5">{renderInlineMarkdown(detail)}</p>)}</div>}
      </aside>;

      return block.heading
        ? <h4 key={index} className="pt-1 text-[15px] font-semibold text-foreground">{renderInlineMarkdown(block.text)}</h4>
        : <p key={index} className={index === 0 ? "rounded-lg bg-primary/[0.045] px-3 py-2.5 font-medium text-foreground" : "px-1"}>{renderInlineMarkdown(block.text)}</p>;
    })}
  </div>;
}

export default function AiInsights() {
  const { toast } = useToast();
  const { data, loading, error, reload } = useApiData<BusinessAiBrief | null>(() => getBusinessAiBrief(), null);
  const [messages, setMessages] = useState<CopilotUiMessage[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(CHAT_STORAGE_KEY) ?? "[]") as CopilotUiMessage[];
      return Array.isArray(saved) ? saved.filter((x) => (x.role === "user" || x.role === "assistant") && typeof x.content === "string").slice(-20) : [];
    } catch { return []; }
  });
  const [mode, setMode] = useState<CopilotMode>("Executive");
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [copilotError, setCopilotError] = useState<string | null>(null);
  const [priorityFilter, setPriorityFilter] = useState<Priority>("All");
  const [classesFilter, setClassesFilter] = useState<"All" | "Missing notes">("All");
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(true);
  const [voiceLanguage, setVoiceLanguage] = useState("en-IN");
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [communicationPurpose, setCommunicationPurpose] = useState("Fee reminder");
  const [communicationChannel, setCommunicationChannel] = useState<"Email" | "WhatsApp" | "SMS" | "Portal">("WhatsApp");
  const [communicationTone, setCommunicationTone] = useState<"Warm" | "Professional" | "Firm" | "Encouraging">("Warm");
  const [communicationAudience, setCommunicationAudience] = useState("Parents and guardians");
  const [communicationContext, setCommunicationContext] = useState("");
  const [communicationDraft, setCommunicationDraft] = useState<AdminCommunicationDraftResponse | null>(null);
  const [draftingCommunication, setDraftingCommunication] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const conversationRef = useRef<HTMLDivElement | null>(null);
  const askRef = useRef<(text: string, fromVoice?: boolean) => void>(() => undefined);
  const voiceSupported = typeof window !== "undefined" && Boolean(speechRecognitionCtor());
  const speechSupported = typeof window !== "undefined" && "speechSynthesis" in window;
  const activeMode = modes.find((item) => item.name === mode)!;

  function stopSpeaking() { if (speechSupported) window.speechSynthesis.cancel(); setSpeaking(false); }
  function speakAnswer(content: string) {
    if (!speechSupported) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(speechText(content));
    const selectedVoice = bestVoice(availableVoices, voiceLanguage);
    utterance.lang = selectedVoice?.lang ?? voiceLanguage; utterance.rate = 0.96; utterance.pitch = 1.02;
    if (selectedVoice) utterance.voice = selectedVoice;
    utterance.onstart = () => setSpeaking(true);
    utterance.onend = utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utterance);
  }
  async function ask(text = question, fromVoice = false, historyOverride?: CopilotUiMessage[]) {
    const value = text.trim(); if (!value || asking) return;
    const history = historyOverride ?? messages;
    setMessages((current) => [...current, { role: "user", content: value }]);
    setQuestion(""); setAsking(true); setCopilotError(null);
    try {
      const result = await askBusinessCopilot(`[${mode} focus] ${value}`, history.map(({ role, content }) => ({ role, content })));
      setMessages((current) => [...current, { role: "assistant", content: result.answer, generatedAtUtc: result.generatedAtUtc, aiPowered: result.aiPowered }]);
      if (speakReplies || fromVoice) speakAnswer(result.answer);
    } catch (err) { setCopilotError(err instanceof Error ? err.message : "The copilot could not answer."); }
    finally { setAsking(false); }
  }
  askRef.current = (text, fromVoice = false) => { void ask(text, fromVoice); };

  function toggleListening() {
    if (listening) { recognitionRef.current?.stop(); setListening(false); return; }
    const Recognition = speechRecognitionCtor();
    if (!Recognition) { setVoiceError("Voice input is not supported in this browser. Try Chrome, Edge, or Safari."); return; }
    stopSpeaking(); setVoiceError(null);
    const recognition = new Recognition();
    recognition.lang = voiceLanguage; recognition.interimResults = true; recognition.continuous = false;
    recognition.onresult = (event) => {
      let transcript = ""; let isFinal = false;
      for (let i = 0; i < event.results.length; i += 1) { transcript += event.results[i][0].transcript; isFinal ||= event.results[i].isFinal; }
      const value = transcript.trim(); setQuestion(value);
      if (isFinal && value) { recognition.stop(); setQuestion(""); askRef.current(value, true); }
    };
    recognition.onerror = (event) => {
      setListening(false);
      setVoiceError(event.error === "not-allowed" || event.error === "service-not-allowed" ? "Microphone access was blocked. Allow microphone permission and try again." : event.error === "no-speech" ? "I did not hear anything. Please try again." : "Voice input stopped unexpectedly. Please try again.");
    };
    recognition.onend = () => setListening(false); recognitionRef.current = recognition;
    try { recognition.start(); setListening(true); } catch { setVoiceError("Voice input could not start. Please try again."); }
  }
  useEffect(() => { localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(messages.slice(-20))); conversationRef.current?.scrollTo({ top: conversationRef.current.scrollHeight, behavior: "smooth" }); }, [messages, asking]);
  useEffect(() => {
    if (!speechSupported) return;
    const loadVoices = () => setAvailableVoices(window.speechSynthesis.getVoices());
    loadVoices(); window.speechSynthesis.addEventListener?.("voiceschanged", loadVoices);
    return () => window.speechSynthesis.removeEventListener?.("voiceschanged", loadVoices);
  }, [speechSupported]);
  useEffect(() => () => { recognitionRef.current?.abort(); if (speechSupported) window.speechSynthesis.cancel(); }, [speechSupported]);
  async function copyAnswer(content: string, index: number) { await navigator.clipboard.writeText(content); setCopiedIndex(index); window.setTimeout(() => setCopiedIndex(null), 1500); }
  function clearChat() { setMessages([]); localStorage.removeItem(CHAT_STORAGE_KEY); setCopilotError(null); stopSpeaking(); }
  function regenerate() {
    let lastUser = -1;
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      if (messages[index].role === "user") { lastUser = index; break; }
    }
    if (lastUser < 0 || asking) return;
    const history = messages.slice(0, lastUser);
    const text = messages[lastUser].content;
    setMessages(history);
    void ask(text, false, history);
  }
  function exportTranscript() {
    if (messages.length === 0) return;
    const content = [`# MeetToManage AI Business Copilot`, ``, `Mode: ${mode}`, `Exported: ${new Date().toLocaleString()}`, ``, ...messages.map((item) => `## ${item.role === "user" ? "Owner" : "Copilot"}\n\n${item.content}\n`)].join("\n");
    const url = URL.createObjectURL(new Blob([content], { type: "text/markdown" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `ai-copilot-${new Date().toISOString().slice(0, 10)}.md`; anchor.click(); URL.revokeObjectURL(url);
  }

  async function draftCommunication() {
    if (communicationContext.trim().length < 5) {
      toast({ variant: "error", title: "Add verified context", description: "Include the exact facts, requested action, and any confirmed date or amount." });
      return;
    }
    setDraftingCommunication(true);
    try {
      const draft = await createAdminCommunicationDraft({
        purpose: communicationPurpose,
        channel: communicationChannel,
        tone: communicationTone,
        audience: communicationAudience,
        context: communicationContext.trim(),
      });
      setCommunicationDraft(draft);
      toast({ variant: "success", title: draft.aiPowered ? "AI communication draft ready" : "Starter draft ready", description: "Review every fact before copying or sending it." });
    } catch (err) {
      toast({ variant: "error", title: "Couldn't create the draft", description: err instanceof Error ? err.message : "Please try again." });
    } finally {
      setDraftingCommunication(false);
    }
  }

  async function copyCommunication() {
    if (!communicationDraft) return;
    const text = [communicationDraft.subject, communicationDraft.body].filter(Boolean).join("\n\n");
    await navigator.clipboard.writeText(text);
    toast({ variant: "success", title: "Draft copied", description: "Paste it into your approved communication workflow after reviewing it." });
  }

  const actionNeeded = data?.studentProgressInsights.filter((x) => x.priority === "Action needed").length ?? 0;
  const monitoring = data?.studentProgressInsights.filter((x) => x.priority === "Monitor").length ?? 0;
  const missingNotes = data?.recentClassSummaries.filter((x) => x.summary.startsWith("Class completed;")).length ?? 0;
  const students = data?.studentProgressInsights.filter((x) => priorityFilter === "All" || x.priority === priorityFilter) ?? [];
  const classes = data?.recentClassSummaries.filter((x) => classesFilter === "All" || x.summary.startsWith("Class completed;")) ?? [];

  return <div>
    <PageHeader eyebrow="Business Intelligence" title="AI Command Center" description="Live business answers, student risk signals, class summaries, and prioritized owner actions." actions={<Button variant="outline" onClick={reload} disabled={loading}><RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />Refresh data</Button>} />
    {error && <InlineAlert variant="error" className="mb-4">{error}</InlineAlert>}
    <AdminAiActionBoard />
    {data?.costSnapshot && <AdminBusinessSimulator baseline={data.costSnapshot} />}
    <Card className="mb-5 border-primary/25"><CardHeader><CardTitle className="flex items-center gap-2"><Mail className="h-5 w-5 text-primary" />Admin Communication Studio <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">Review before sending</span></CardTitle></CardHeader><CardContent>
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1 text-xs font-medium">Purpose<select value={communicationPurpose} onChange={(e) => { setCommunicationPurpose(e.target.value); setCommunicationDraft(null); }} className="h-10 w-full rounded-md border bg-background px-3 text-sm"><option>Fee reminder</option><option>Attendance follow-up</option><option>Class update</option><option>Renewal reminder</option><option>Parent meeting</option><option>General announcement</option></select></label>
        <label className="space-y-1 text-xs font-medium">Channel<select value={communicationChannel} onChange={(e) => { setCommunicationChannel(e.target.value as typeof communicationChannel); setCommunicationDraft(null); }} className="h-10 w-full rounded-md border bg-background px-3 text-sm"><option>Email</option><option>WhatsApp</option><option>SMS</option><option>Portal</option></select></label>
        <label className="space-y-1 text-xs font-medium">Tone<select value={communicationTone} onChange={(e) => { setCommunicationTone(e.target.value as typeof communicationTone); setCommunicationDraft(null); }} className="h-10 w-full rounded-md border bg-background px-3 text-sm"><option>Warm</option><option>Professional</option><option>Firm</option><option>Encouraging</option></select></label>
        <label className="space-y-1 text-xs font-medium">Audience<input value={communicationAudience} onChange={(e) => { setCommunicationAudience(e.target.value); setCommunicationDraft(null); }} maxLength={200} className="h-10 w-full rounded-md border bg-background px-3 text-sm" /></label>
      </div>
      <label className="mt-3 block space-y-1 text-xs font-medium">Verified facts and requested action<textarea value={communicationContext} onChange={(e) => { setCommunicationContext(e.target.value); setCommunicationDraft(null); }} maxLength={1500} rows={4} placeholder="Example: Invoice MTM-104 is ₹2,500 and was due 5 December. Ask the family to pay through the portal or contact the office if already paid." className="w-full rounded-md border bg-background px-3 py-2 text-sm" /><span className="block text-[11px] font-normal text-muted-foreground">AI uses only what you enter here. Do not include unnecessary sensitive information.</span></label>
      <div className="mt-3 flex flex-wrap items-center gap-2"><Button onClick={() => void draftCommunication()} disabled={draftingCommunication || communicationAudience.trim().length < 2 || communicationContext.trim().length < 5}><Sparkles className="mr-2 h-4 w-4" />{draftingCommunication ? "Drafting…" : "Create editable draft"}</Button>{communicationDraft && <Button variant="outline" onClick={() => void copyCommunication()}><Clipboard className="mr-2 h-4 w-4" />Copy reviewed draft</Button>}<p className="text-xs text-muted-foreground">Nothing is sent automatically.</p></div>
      {communicationDraft && <div className="mt-4 rounded-xl border bg-muted/30 p-4">{communicationDraft.subject && <div className="mb-3"><p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Subject</p><p className="mt-1 text-sm font-semibold">{communicationDraft.subject}</p></div>}<p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Message</p><p className="mt-1 whitespace-pre-wrap text-sm leading-6">{communicationDraft.body}</p><p className="mt-3 border-t pt-2 text-[11px] text-muted-foreground">{communicationDraft.aiPowered ? "AI-generated draft" : "Safe starter draft"} · Generated {formatDate(communicationDraft.generatedAtUtc, "datetime")} · Verify facts before use</p></div>}
    </CardContent></Card>
    <Card className="mb-5 border-primary/30"><CardHeader><div className="flex flex-wrap items-center justify-between gap-3"><CardTitle className="flex items-center gap-2"><Sparkles className="h-5 w-5 text-primary" />Business Copilot <span className="rounded-full bg-success/10 px-2 py-0.5 text-[10px] font-medium text-success">Live data</span></CardTitle><div className="flex flex-wrap items-center gap-1"><Button variant={speakReplies ? "secondary" : "ghost"} size="sm" onClick={() => { setSpeakReplies((x) => !x); if (speakReplies) stopSpeaking(); }} disabled={!speechSupported}>{speakReplies ? <Volume2 className="mr-2 h-4 w-4" /> : <VolumeX className="mr-2 h-4 w-4" />}{speakReplies ? "Voice on" : "Voice off"}</Button>{messages.length > 0 && <><Button variant="ghost" size="sm" onClick={regenerate} disabled={asking}><RotateCcw className="mr-2 h-4 w-4" />Regenerate</Button><Button variant="ghost" size="sm" onClick={exportTranscript}><Download className="mr-2 h-4 w-4" />Export</Button><Button variant="ghost" size="sm" onClick={clearChat}><Trash2 className="mr-2 h-4 w-4" />Clear</Button></>}</div></div></CardHeader><CardContent>
      <div className="mb-3 flex gap-2 overflow-x-auto pb-1">{modes.map((item) => <button key={item.name} type="button" onClick={() => setMode(item.name)} className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${mode === item.name ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:border-primary hover:text-primary"}`}>{item.icon}{item.name}</button>)}</div>
      <div ref={conversationRef} className="max-h-96 space-y-3 overflow-y-auto rounded-xl bg-muted/40 p-4">
        {messages.length === 0 && <div><p className="text-sm text-muted-foreground"><span className="font-medium text-foreground">{mode} mode.</span> Ask about costs, contribution, students, classes, collections, pending fees, or today&apos;s priorities.</p><div className="mt-3 flex flex-wrap gap-2">{activeMode.prompts.map((item) => <button key={item} type="button" onClick={() => void ask(item)} className="rounded-full border bg-background px-3 py-1.5 text-xs hover:border-primary hover:text-primary">{item}</button>)}</div></div>}
        {messages.map((message, index) => <div key={index} className={`group flex items-start gap-1 ${message.role === "user" ? "justify-end" : "justify-start"}`}><div className={`text-sm leading-relaxed ${message.role === "user" ? "max-w-[85%] rounded-xl bg-primary px-3 py-2 text-primary-foreground" : "w-full max-w-[94%] rounded-2xl border bg-background p-3 shadow-sm sm:p-4"}`}>{message.role === "assistant" ? <CopilotResponse content={message.content} /> : <div className="whitespace-pre-wrap">{message.content}</div>}{message.role === "assistant" && <div className="mt-3 flex items-center gap-2 border-t pt-2 text-[10px] text-muted-foreground"><span className={`h-1.5 w-1.5 rounded-full ${message.aiPowered === false ? "bg-warning" : "bg-success"}`} />{message.aiPowered === false ? "Live-data fallback" : "AI analysis"}{message.generatedAtUtc && <span>· {formatDate(message.generatedAtUtc, "datetime")}</span>}</div>}</div>{message.role === "assistant" && <div className="mt-1 flex opacity-0 group-hover:opacity-100 focus-within:opacity-100"><button type="button" onClick={() => speakAnswer(message.content)} className="rounded p-1.5 text-muted-foreground hover:bg-muted" aria-label="Read answer aloud"><Volume2 className="h-3.5 w-3.5" /></button><button type="button" onClick={() => void copyAnswer(message.content, index)} className="rounded p-1.5 text-muted-foreground hover:bg-muted" aria-label="Copy answer">{copiedIndex === index ? <CheckCircle2 className="h-3.5 w-3.5 text-success" /> : <Clipboard className="h-3.5 w-3.5" />}</button></div>}</div>)}
        {asking && <div className="flex justify-start"><div className="rounded-xl border bg-background px-3 py-2 text-sm text-muted-foreground">Reviewing live business data...</div></div>}
      </div>
      {copilotError && <InlineAlert variant="error" className="mt-3">{copilotError}</InlineAlert>}{voiceError && <InlineAlert variant="error" className="mt-3">{voiceError}</InlineAlert>}
      <div className="mt-3 flex gap-2"><input value={question} onChange={(e) => setQuestion(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void ask(); } }} placeholder={listening ? "Listening... speak your question" : "Ask a question about your business..."} className={`h-10 min-w-0 flex-1 rounded-md border bg-background px-3 text-sm ${listening ? "border-destructive ring-2 ring-destructive/20" : "border-input"}`} disabled={asking} /><Button variant={listening ? "destructive" : "outline"} size="icon" onClick={toggleListening} disabled={asking || !voiceSupported} className={listening ? "animate-pulse" : ""} aria-label={listening ? "Stop listening" : "Ask by voice"} title={voiceSupported ? "Ask by voice" : "Voice input requires Chrome, Edge, or Safari"}>{listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}</Button><Button onClick={() => void ask()} disabled={asking || !question.trim()}><Send className="mr-2 h-4 w-4" />Ask</Button></div>
      <div className="mt-2 flex min-h-5 flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><div className="flex items-center gap-2">{listening ? <><span className="h-2 w-2 animate-pulse rounded-full bg-destructive" />Listening - sends automatically when you finish.</> : speaking ? <><span className="h-2 w-2 animate-pulse rounded-full bg-primary" />Speaking the AI response. <button type="button" onClick={stopSpeaking} className="font-medium text-primary hover:underline">Stop</button></> : <span>Conversation is saved in this browser. Audio recordings are not stored.</span>}</div><select value={voiceLanguage} onChange={(e) => setVoiceLanguage(e.target.value)} className="h-7 max-w-[180px] rounded-md border bg-background px-2 text-[11px]" aria-label="Voice language">{VOICE_LANGUAGES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
    </CardContent></Card>
    {loading || !data ? <Loading /> : <><div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Metric label="Action needed" value={actionNeeded} detail="student follow-ups" tone="text-destructive" /><Metric label="Monitor" value={monitoring} detail="progress signals" tone="text-warning-foreground" /><Metric label="Missing notes" value={missingNotes} detail="recent classes" /><Metric label="Classes reviewed" value={data.recentClassSummaries.length} detail="latest completions" tone="text-primary" /></div>
      {data.costSnapshot && <Card className="mb-5 overflow-hidden border-primary/25"><CardHeader className="border-b bg-muted/30"><div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle className="flex items-center gap-2 text-base"><WalletCards className="h-4 w-4 text-primary" />Cost, contribution & forecast</CardTitle><p className="mt-1 text-xs text-muted-foreground">{data.costSnapshot.periodLabel} live financial view</p></div><button type="button" onClick={() => { setMode("Finance"); void ask("Analyze this month's cost, contribution, margin, forecast, and overdue exposure. Give me the three highest-impact owner actions."); }} className="rounded-md border bg-background px-3 py-1.5 text-xs font-medium hover:border-primary hover:text-primary">Ask Copilot to analyze</button></div></CardHeader><CardContent className="p-5"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"><CostMetric label="Collected" value={formatCurrency(data.costSnapshot.collectedRevenue)} detail="successful payments this month" tone="text-success" /><CostMetric label="People cost" value={formatCurrency(data.costSnapshot.totalPeopleCost)} detail={`${formatCurrency(data.costSnapshot.teacherPayoutCost)} teacher · ${formatCurrency(data.costSnapshot.staffPayrollCost)} staff`} /><CostMetric label="Contribution" value={formatCurrency(data.costSnapshot.estimatedContribution)} detail="before untracked overhead" tone={data.costSnapshot.estimatedContribution < 0 ? "text-destructive" : "text-primary"} icon={data.costSnapshot.estimatedContribution < 0 ? <TrendingDown className="h-3.5 w-3.5" /> : <TrendingUp className="h-3.5 w-3.5" />} /><CostMetric label="Month forecast" value={formatCurrency(data.costSnapshot.projectedMonthRevenue)} detail={`${formatCurrency(data.costSnapshot.projectedMonthContribution)} projected contribution`} tone="text-primary" icon={<TrendingUp className="h-3.5 w-3.5" />} /><CostMetric label="Contribution margin" value={data.costSnapshot.estimatedMarginPercent === null ? "Not available" : `${data.costSnapshot.estimatedMarginPercent}%`} detail="not net-profit margin" /><CostMetric label="Cost / enrollment" value={data.costSnapshot.costPerActiveEnrollment === null ? "Not available" : formatCurrency(data.costSnapshot.costPerActiveEnrollment)} detail={`${data.costSnapshot.activeEnrollmentCount} active enrollments`} /></div><p className="mt-2 text-[11px] text-muted-foreground">Forecast: {data.costSnapshot.forecastBasis}</p><div className="mt-4 grid gap-3 sm:grid-cols-2"><div className={`rounded-lg border p-3 ${data.costSnapshot.overdueRevenue > 0 ? "border-destructive/30 bg-destructive/5" : "bg-muted/30"}`}><p className="text-xs font-medium text-muted-foreground">Cash exposure</p><p className="mt-1 text-sm font-semibold">{formatCurrency(data.costSnapshot.outstandingRevenue)} outstanding · {formatCurrency(data.costSnapshot.overdueRevenue)} overdue</p><p className="mt-1 text-xs text-muted-foreground">{data.costSnapshot.overdueInvoiceCount} overdue invoices</p></div><div className={`rounded-lg border p-3 ${data.costSnapshot.configuredStaffCount < data.costSnapshot.eligibleStaffCount || !data.costSnapshot.hasRecordedPeopleCosts ? "border-warning/40 bg-warning/5" : "bg-muted/30"}`}><p className="text-xs font-medium text-muted-foreground">Data coverage</p><p className="mt-1 text-xs leading-relaxed">{data.costSnapshot.coverageNote}</p></div></div></CardContent></Card>}
      <Card className="border-primary/20 bg-primary/5"><CardContent className="p-5"><div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-primary"><Sparkles className="h-4 w-4" />{data.aiPowered ? "AI owner briefing" : "Live-data fallback briefing"}</div><p className="leading-relaxed">{data.executiveSummary}</p><p className="mt-2 text-xs text-muted-foreground">Data refreshed {formatDate(data.generatedAtUtc, "datetime")}</p></CardContent></Card>
      <div className="mt-5 grid gap-5 lg:grid-cols-2"><Card><CardHeader><PanelTitle title="Student progress priorities" icon={<AlertTriangle className="h-4 w-4 text-warning" />}><select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value as Priority)} className="h-8 rounded-md border bg-background px-2 text-xs"><option>All</option><option>Action needed</option><option>Monitor</option><option>On track</option></select></PanelTitle></CardHeader><CardContent className="space-y-3">{students.map((item) => <div key={item.childId} className="rounded-lg border p-3"><div className="flex items-center justify-between gap-2"><p className="text-sm font-semibold">{item.childName}</p><PriorityBadge priority={item.priority} /></div><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.insight}</p><p className="mt-2 text-[11px] text-muted-foreground">Attendance: {item.attendancePercent === null ? "No data" : `${item.attendancePercent}%`} · Engagement signals: {item.engagementScore}</p></div>)}{students.length === 0 && <Empty text="No students in this priority." />}</CardContent></Card>
      <Card><CardHeader><PanelTitle title="Latest class summaries" icon={<BookOpenCheck className="h-4 w-4 text-primary" />}><select value={classesFilter} onChange={(e) => setClassesFilter(e.target.value as typeof classesFilter)} className="h-8 rounded-md border bg-background px-2 text-xs"><option>All</option><option>Missing notes</option></select></PanelTitle></CardHeader><CardContent className="space-y-3">{classes.map((item) => <div key={item.sessionId} className="rounded-lg border p-3"><p className="text-sm font-semibold">{item.className}</p><p className="text-[11px] text-muted-foreground">{item.teacherName} · {formatDate(item.completedAtUtc, "datetime")}</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.summary}</p></div>)}{classes.length === 0 && <Empty text="No classes match this filter." />}</CardContent></Card></div></>}
  </div>;
}
function Loading() { return <div className="space-y-4"><Skeleton className="h-28 w-full" /><div className="grid gap-4 lg:grid-cols-2"><Skeleton className="h-80" /><Skeleton className="h-80" /></div></div>; }
function Metric({ label, value, detail, tone = "" }: { label: string; value: number; detail: string; tone?: string }) { return <Card className="p-4"><p className="text-xs font-medium text-muted-foreground">{label}</p><p className={`mt-1 text-2xl font-bold ${tone}`}>{value}</p><p className="text-xs text-muted-foreground">{detail}</p></Card>; }
function CostMetric({ label, value, detail, tone = "", icon }: { label: string; value: string; detail: string; tone?: string; icon?: ReactNode }) { return <div className="rounded-lg border bg-background p-3"><p className="text-xs font-medium text-muted-foreground">{label}</p><p className={`mt-1 flex items-center gap-1 text-xl font-bold ${tone}`}>{icon}{value}</p><p className="mt-1 text-[11px] leading-snug text-muted-foreground">{detail}</p></div>; }
function PanelTitle({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) { return <div className="flex flex-wrap items-center justify-between gap-2"><CardTitle className="flex items-center gap-2 text-base">{icon}{title}</CardTitle>{children}</div>; }
function PriorityBadge({ priority }: { priority: "Action needed" | "Monitor" | "On track" }) { return <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${priority === "Action needed" ? "bg-destructive/10 text-destructive" : priority === "Monitor" ? "bg-warning/15 text-warning-foreground" : "bg-success/10 text-success"}`}>{priority}</span>; }
function Empty({ text }: { text: string }) { return <p className="py-8 text-center text-sm text-muted-foreground">{text}</p>; }
