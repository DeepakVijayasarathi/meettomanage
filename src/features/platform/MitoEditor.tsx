import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

/** Defaults for the AI tutor keys a tenant has never saved. A missing switch means on. */
export const MITO_DEFAULTS: Record<string, string> = {
  "app.features.mito": "true",
  "app.mito.chatEnabled": "true", "app.mito.quizEnabled": "true", "app.mito.voiceEnabled": "true",
  "app.mito.modes.doubt": "true", "app.mito.modes.plan": "true", "app.mito.modes.review": "true",
  "app.mito.displayName": "Mito", "app.mito.welcomeMessage": "", "app.mito.dailyLimit": "40",
};

const SWITCHES = [
  { key: "chatEnabled", label: "AI chat" }, { key: "quizEnabled", label: "Practice quiz" }, { key: "voiceEnabled", label: "Read aloud" },
  { key: "modes.doubt", label: "Ask a doubt" }, { key: "modes.plan", label: "Today's plan" }, { key: "modes.review", label: "Review mistakes" },
];

export default function MitoEditor({ values, set, disabled }: { values: Record<string, string>; set: (key: string, value: string) => void; disabled: boolean }) {
  const off = disabled || values["app.features.mito"] === "false";
  return <div className="space-y-4 p-5">
    <label className="flex items-center justify-between gap-3 rounded-lg border bg-card p-3 text-sm font-semibold">
      <span>Mito AI for this tenant</span>
      <Switch checked={values["app.features.mito"] !== "false"} disabled={disabled} onCheckedChange={v => set("app.features.mito", String(v))} />
    </label>
    <p className="text-xs text-muted-foreground">Disabled capabilities are enforced by the server.</p>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {SWITCHES.map(item => <label key={item.key} className="flex items-center justify-between rounded-lg border bg-card p-3 text-sm font-medium"><span>{item.label}</span><Switch checked={values[`app.mito.${item.key}`] !== "false"} disabled={off} onCheckedChange={v => set(`app.mito.${item.key}`, String(v))} /></label>)}
    </div>
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="grid gap-1.5"><Label htmlFor="mito-display-name">Assistant name</Label><Input id="mito-display-name" maxLength={40} disabled={disabled} placeholder="Mito" value={values["app.mito.displayName"] ?? ""} onChange={e => set("app.mito.displayName", e.target.value)} /></div>
      <div className="grid gap-1.5"><Label htmlFor="mito-daily-limit">Questions per student per day (0 = no limit)</Label><Input placeholder="Enter questions per student per day" id="mito-daily-limit" type="number" min={0} max={1000} disabled={off} value={values["app.mito.dailyLimit"] ?? "40"} onChange={e => set("app.mito.dailyLimit", e.target.value.replace(/\D/g, "").slice(0, 4))} /></div>
      <div className="grid gap-1.5"><Label htmlFor="mito-welcome">Welcome message</Label><Input id="mito-welcome" maxLength={240} disabled={disabled} placeholder="Ask me a learning question or let's plan your day." value={values["app.mito.welcomeMessage"] ?? ""} onChange={e => set("app.mito.welcomeMessage", e.target.value)} /></div>
    </div>
  </div>;
}
