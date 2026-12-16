import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { getNotificationPreferences, updateNotificationPreferences, type NotificationPreferences } from "@/api/notificationPreferences";
import { userMessage } from "@/lib/api";

const CATEGORIES = [
  ["classes", "Classes", "Reminders, bookings, changes and attendance"],
  ["fees", "Fees and payments", "Invoices, due dates, receipts and payouts"],
  ["learning", "Homework and reports", "Homework, test results, progress reports and certificates"],
  ["announcements", "Announcements and other", "Academy messages, support tickets and account updates"],
] as const;

/** Which push notifications this person gets, and when to stay silent. Saves on its own button. */
export function NotificationSettings() {
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [quiet, setQuiet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    getNotificationPreferences()
      .then((p) => {
        setPrefs(p);
        setQuiet(!!p.quietHoursStart);
      })
      .catch(() => setMessage({ ok: false, text: "Couldn't load your notification settings." }));
  }, []);

  if (!prefs) return message ? <p className="text-sm font-medium text-destructive">{message.text}</p> : null;

  const change = (patch: Partial<NotificationPreferences>) => {
    setPrefs({ ...prefs, ...patch });
    setMessage(null);
  };

  const invalid = quiet && (!prefs.quietHoursStart || !prefs.quietHoursEnd || prefs.quietHoursStart === prefs.quietHoursEnd);

  async function save() {
    if (!prefs || invalid) return;
    setBusy(true);
    setMessage(null);
    try {
      setPrefs(
        await updateNotificationPreferences({
          ...prefs,
          quietHoursStart: quiet ? prefs.quietHoursStart : null,
          quietHoursEnd: quiet ? prefs.quietHoursEnd : null,
        }),
      );
      setMessage({ ok: true, text: "Notification settings saved." });
    } catch (e) {
      setMessage({ ok: false, text: userMessage(e, "Couldn't save your notification settings.") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 border-t pt-4">
      <div>
        <p className="text-sm font-semibold">Push notifications</p>
        <p className="text-xs text-muted-foreground">Choose what reaches your devices. The bell and emails stay as they are.</p>
      </div>

      {CATEGORIES.map(([key, label, hint]) => (
        <div key={key} className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <Label htmlFor={`push-${key}`}>{label}</Label>
            <p className="text-xs text-muted-foreground">{hint}</p>
          </div>
          <Switch id={`push-${key}`} checked={prefs[key]} onCheckedChange={(v) => change({ [key]: v })} />
        </div>
      ))}

      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <Label htmlFor="push-quiet">Quiet hours</Label>
          <p className="text-xs text-muted-foreground">No push during these hours, in your saved timezone.</p>
        </div>
        <Switch
          id="push-quiet"
          checked={quiet}
          onCheckedChange={(v) => {
            setQuiet(v);
            change(v ? { quietHoursStart: prefs.quietHoursStart ?? "22:00", quietHoursEnd: prefs.quietHoursEnd ?? "07:00" } : {});
          }}
        />
      </div>

      {quiet && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="push-quiet-from">From</Label>
              <Input id="push-quiet-from" type="time" value={prefs.quietHoursStart ?? ""} onChange={(e) => change({ quietHoursStart: e.target.value })} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="push-quiet-to">To</Label>
              <Input id="push-quiet-to" type="time" value={prefs.quietHoursEnd ?? ""} onChange={(e) => change({ quietHoursEnd: e.target.value })} />
            </div>
          </div>
          {invalid && <p className="text-xs font-medium text-destructive">Pick a start and an end time that differ.</p>}
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="push-quiet-class">Still remind me when a class is about to start</Label>
            <Switch
              id="push-quiet-class"
              checked={prefs.classStartingDuringQuietHours}
              disabled={!prefs.classes}
              onCheckedChange={(v) => change({ classStartingDuringQuietHours: v })}
            />
          </div>
        </>
      )}

      {message && <p className={message.ok ? "text-sm font-medium text-success" : "text-sm font-medium text-destructive"}>{message.text}</p>}
      <Button size="sm" variant="outline" className="self-start" disabled={busy || invalid} onClick={() => void save()}>
        {busy ? "Saving..." : "Save notification settings"}
      </Button>
    </div>
  );
}
