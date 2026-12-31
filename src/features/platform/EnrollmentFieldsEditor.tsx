import { useState } from "react";
import { Lock, Plus, Trash2 } from "lucide-react";
import { optionLabel, type EnrollmentField, type EnrollmentFieldType, type EnrollmentSection } from "@/api/enrollmentFields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const SECTIONS: { id: EnrollmentSection; title: string }[] = [
  { id: "student", title: "Student details" },
  { id: "parent", title: "Parent & contact" },
  { id: "other", title: "Other questions" },
];
const TYPES: { id: EnrollmentFieldType; label: string }[] = [
  { id: "text", label: "Short text" }, { id: "textarea", label: "Long text" }, { id: "phone", label: "Phone number" },
  { id: "email", label: "Email" }, { id: "date", label: "Date" }, { id: "select", label: "Choice list" },
];
const selectClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** A key from the label, unique in the list: the answers are stored under it. */
function customKey(label: string, taken: Set<string>): string {
  const base = `custom_${label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 26) || "field"}`;
  let key = base;
  for (let i = 2; taken.has(key); i++) key = `${base}_${i}`;
  return key;
}

/** The platform admin's choice of which questions a tenant's enrollment form asks and which must be answered. */
export default function EnrollmentFieldsEditor({ fields, onChange, disabled }: {
  fields: EnrollmentField[];
  onChange: (next: EnrollmentField[]) => void;
  disabled?: boolean;
}) {
  const [label, setLabel] = useState("");
  const [type, setType] = useState<EnrollmentFieldType>("text");
  const [section, setSection] = useState<EnrollmentSection>("student");
  const [choices, setChoices] = useState("");
  const [problem, setProblem] = useState("");

  const patch = (key: string, next: Partial<EnrollmentField>) =>
    onChange(fields.map((f) => (f.key === key ? { ...f, ...next } : f)));

  function add() {
    const name = label.trim();
    const options = [...new Set(choices.split(",").map((o) => o.trim()).filter(Boolean))];
    if (!name) return setProblem("Enter a field name.");
    if (type === "select" && options.length === 0) return setProblem("Enter at least one choice, separated by commas.");
    if (fields.filter((f) => f.key.startsWith("custom_")).length >= 10) return setProblem("At most 10 extra fields are allowed.");
    onChange([...fields, {
      key: customKey(name, new Set(fields.map((f) => f.key))), label: name, type, section,
      enabled: true, required: false, locked: false, options: type === "select" ? options : null,
    }]);
    setLabel(""); setChoices(""); setProblem("");
  }

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        Age is calculated from the birth date. Course, class schedule and consent are always asked.
      </p>
      {SECTIONS.map(({ id, title }) => {
        const rows = fields.filter((f) => f.section === id);
        if (rows.length === 0) return null;
        return (
          <fieldset key={id} disabled={disabled} className="rounded-xl border border-border">
            <legend className="mx-3 px-1 text-sm font-semibold">{title}</legend>
            <ul className="divide-y divide-border">
              {rows.map((f) => (
                <li key={f.key} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
                  <span className="min-w-0 flex-1 text-sm">
                    {f.label}
                    {f.type === "select" && f.key.startsWith("custom_") && (
                      <span className="ml-1 text-xs text-muted-foreground">({(f.options ?? []).map((o) => optionLabel(f.key, o)).join(", ")})</span>
                    )}
                  </span>
                  {f.locked ? (
                    <span className="flex items-center gap-1 text-xs text-muted-foreground"><Lock className="h-3 w-3" />Always required</span>
                  ) : (
                    <>
                      <label className="flex items-center gap-1.5 text-xs">
                        <input type="checkbox" className="h-4 w-4 accent-blue-600" aria-label={`Show ${f.label}`} checked={f.enabled}
                          onChange={(e) => patch(f.key, { enabled: e.target.checked, required: e.target.checked && f.required })} />
                        Show
                      </label>
                      <label className="flex items-center gap-1.5 text-xs">
                        <input type="checkbox" className="h-4 w-4 accent-blue-600" aria-label={`Require ${f.label}`} checked={f.required} disabled={!f.enabled}
                          onChange={(e) => patch(f.key, { required: e.target.checked })} />
                        Required
                      </label>
                    </>
                  )}
                  {f.key.startsWith("custom_") && (
                    <Button type="button" variant="ghost" size="iconSm" aria-label={`Remove ${f.label}`} onClick={() => onChange(fields.filter((x) => x.key !== f.key))}>
                      <Trash2 />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </fieldset>
        );
      })}
      <fieldset disabled={disabled} className="space-y-2 rounded-xl border border-dashed border-border p-4">
        <legend className="px-1 text-sm font-semibold">Add your own field</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          <Input aria-label="New field name" placeholder="Field name" maxLength={60} value={label} onChange={(e) => setLabel(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
          <select aria-label="New field type" className={selectClass} value={type} onChange={(e) => setType(e.target.value as EnrollmentFieldType)}>
            {TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
          <select aria-label="New field section" className={selectClass} value={section} onChange={(e) => setSection(e.target.value as EnrollmentSection)}>
            {SECTIONS.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
          </select>
        </div>
        {type === "select" && (
          <Input aria-label="Choices" placeholder="Choices, separated by commas" value={choices} onChange={(e) => setChoices(e.target.value)} />
        )}
        {problem && <p role="alert" className="text-xs font-medium text-destructive">{problem}</p>}
        <Button type="button" variant="outline" size="sm" onClick={add}><Plus />Add field</Button>
      </fieldset>
    </div>
  );
}
