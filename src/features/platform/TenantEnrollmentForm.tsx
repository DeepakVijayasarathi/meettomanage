import { useEffect, useState } from "react";
import { Loader2, Save } from "lucide-react";
import type { EnrollmentField } from "@/api/enrollmentFields";
import { platformRequest } from "@/api/platform";
import { Button } from "@/components/ui/button";
import EnrollmentFieldsEditor from "./EnrollmentFieldsEditor";

/** The "Enrollment form" tab of a tenant's configuration. */
export default function TenantEnrollmentForm({ tenantId, token, onDirty }: {
  tenantId: string;
  token: string;
  onDirty: (dirty: boolean) => void;
}) {
  const [saved, setSaved] = useState<EnrollmentField[] | null>(null);
  const [fields, setFields] = useState<EnrollmentField[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const endpoint = `/tenants/${tenantId}/enrollment-form`;
  const dirty = saved !== null && JSON.stringify(saved) !== JSON.stringify(fields);
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
  useEffect(() => {
    const controller = new AbortController();
    platformRequest<EnrollmentField[]>(endpoint, token, "GET", undefined, controller.signal)
      .then((result) => { setSaved(result); setFields(result); })
      .catch((err) => { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Could not load the enrollment form."); });
    return () => controller.abort();
  }, [endpoint, token]);

  async function save() {
    setSaving(true); setError(""); setNotice("");
    try {
      const result = await platformRequest<EnrollmentField[]>(endpoint, token, "PUT", fields);
      setSaved(result); setFields(result); setNotice("Enrollment form saved.");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save the enrollment form."); }
    finally { setSaving(false); }
  }

  return (
    <div className="space-y-4 p-5">
      <h2 className="font-semibold">Enrollment form</h2>
      {error && <p role="alert" className="rounded-xl bg-destructive/10 p-4 text-sm text-destructive">{error}</p>}
      {notice && !dirty && <p role="status" className="rounded-xl bg-success/10 p-4 text-sm text-success">{notice}</p>}
      {saved === null ? (
        !error && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading the enrollment form…</p>
      ) : (
        <>
          <EnrollmentFieldsEditor fields={fields} onChange={setFields} disabled={saving} />
          <div className="flex justify-end">
            <Button type="button" disabled={saving || !dirty} onClick={() => { void save(); }}>
              {saving ? <Loader2 className="animate-spin" /> : <Save />}Save enrollment form
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
