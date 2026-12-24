import { useEffect, useMemo, useState } from "react";
import { GraduationCap, Layers, Loader2, Search, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { userMessage } from "@/lib/api";
import { listStudents } from "@/api/users";
import { listBatches, listTeacherOptions, type ApiBatch } from "@/api/batches";
import {
  listFolderAccess,
  listFolderBatchAccess,
  listFolderTeacherAccess,
  setFolderAccess,
  setFolderBatchAccess,
  setFolderTeacherAccess,
  type ApiResourceAudience,
} from "@/api/resourceFolders";

const AUDIENCE_LABELS: Record<ApiResourceAudience, string> = {
  Both: "Teacher + parents",
  TeachersOnly: "Teacher only",
  ParentsOnly: "Parents only",
};

interface ParentOption {
  id: string;
  name: string;
  children: string;
}

/**
 * Chooses who a folder is shared with: any number of batches (every parent with a child enrolled in
 * one sees the folder, including parents who enrol later), teachers and/or parents. Whoever is added
 * can view and download everything in the folder and its subfolders; the files are never uploaded
 * again. Only opened for staff who can edit Content Access.
 */
export function ShareFolderDialog({
  folderId,
  folderName,
  open,
  onOpenChange,
  onSaved,
}: {
  folderId: string;
  folderName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [parents, setParents] = useState<ParentOption[]>([]);
  const [initial, setInitial] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [batches, setBatches] = useState<ApiBatch[]>([]);
  const [initialBatches, setInitialBatches] = useState<Set<string>>(new Set());
  const [selectedBatches, setSelectedBatches] = useState<Set<string>>(new Set());
  // Who in each ticked batch gets the folder, and what each already-shared batch had when opened.
  const [audience, setAudience] = useState<Record<string, ApiResourceAudience>>({});
  const [initialAudience, setInitialAudience] = useState<Record<string, ApiResourceAudience>>({});
  const [batchQuery, setBatchQuery] = useState("");
  const [teachers, setTeachers] = useState<{ id: string; name: string; department: string | null }[]>([]);
  const [initialTeachers, setInitialTeachers] = useState<Set<string>>(new Set());
  const [selectedTeachers, setSelectedTeachers] = useState<Set<string>>(new Set());
  const [teacherQuery, setTeacherQuery] = useState("");
  // Loaded on its own so that a failure here never blocks sharing with batches and parents.
  const [teacherError, setTeacherError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setQuery("");
    setTeacherQuery("");
    setTeacherError(null);
    setTeachers([]);
    setInitialTeachers(new Set());
    setSelectedTeachers(new Set());
    Promise.all([listTeacherOptions(), listFolderTeacherAccess(folderId)])
      .then(([options, access]) => {
        if (cancelled) return;
        const byId = new Map(options.map((t) => [t.teacherProfileId, { id: t.teacherProfileId, name: t.fullName, department: t.departmentName }]));
        // A teacher already shared with but no longer listed (e.g. deactivated) must still show, so they can be removed.
        for (const a of access) {
          if (!byId.has(a.teacherProfileId)) byId.set(a.teacherProfileId, { id: a.teacherProfileId, name: a.teacherName, department: null });
        }
        setTeachers([...byId.values()].sort((a, b) => a.name.localeCompare(b.name)));
        const current = new Set(access.map((a) => a.teacherProfileId));
        setInitialTeachers(current);
        setSelectedTeachers(new Set(current));
      })
      .catch((err) => !cancelled && setTeacherError(userMessage(err, "Could not load teachers.")));
    Promise.all([listStudents(), listFolderAccess(folderId), listBatches(), listFolderBatchAccess(folderId)])
      .then(([students, access, allBatches, batchAccess]) => {
        if (cancelled) return;
        // One row per parent (a parent with two children appears once, listing both names).
        const byParent = new Map<string, ParentOption>();
        for (const s of students) {
          const existing = byParent.get(s.parentId);
          if (existing) existing.children += `, ${s.name}`;
          else byParent.set(s.parentId, { id: s.parentId, name: s.parentName ?? "Parent", children: s.name });
        }
        // A parent already shared with but no longer in the students list must still show, so they can be removed.
        for (const a of access) {
          if (!byParent.has(a.parentProfileId)) byParent.set(a.parentProfileId, { id: a.parentProfileId, name: a.parentName, children: a.childNames });
        }
        setParents([...byParent.values()].sort((a, b) => a.name.localeCompare(b.name)));
        const current = new Set(access.map((a) => a.parentProfileId));
        setInitial(current);
        setSelected(new Set(current));

        // Same idea for batches: one already shared with but no longer listed (e.g. archived) must still show.
        const shown = new Map(allBatches.map((b) => [b.id, b]));
        for (const a of batchAccess) {
          if (!shown.has(a.batchId)) {
            shown.set(a.batchId, { id: a.batchId, name: a.batchName, courseName: a.courseName ?? "" } as ApiBatch);
          }
        }
        setBatches([...shown.values()].sort((a, b) => a.name.localeCompare(b.name)));
        const currentBatches = new Set(batchAccess.map((a) => a.batchId));
        setInitialBatches(currentBatches);
        setSelectedBatches(new Set(currentBatches));
        const currentAudience = Object.fromEntries(batchAccess.map((a) => [a.batchId, a.audience]));
        setInitialAudience(currentAudience);
        setAudience(currentAudience);
      })
      .catch((err) => !cancelled && setError(userMessage(err, "Could not load parents.")))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, folderId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? parents.filter((p) => p.name.toLowerCase().includes(q) || p.children.toLowerCase().includes(q)) : parents;
  }, [parents, query]);

  const filteredBatches = useMemo(() => {
    const q = batchQuery.trim().toLowerCase();
    return q ? batches.filter((b) => b.name.toLowerCase().includes(q) || (b.courseName ?? "").toLowerCase().includes(q)) : batches;
  }, [batches, batchQuery]);

  const filteredTeachers = useMemo(() => {
    const q = teacherQuery.trim().toLowerCase();
    return q ? teachers.filter((t) => t.name.toLowerCase().includes(q) || (t.department ?? "").toLowerCase().includes(q)) : teachers;
  }, [teachers, teacherQuery]);

  const teachersToAdd = [...selectedTeachers].filter((id) => !initialTeachers.has(id));
  const teachersToRemove = [...initialTeachers].filter((id) => !selectedTeachers.has(id));
  const allTeachersShownSelected = filteredTeachers.length > 0 && filteredTeachers.every((t) => selectedTeachers.has(t.id));

  function toggleTeacher(id: string) {
    setSelectedTeachers((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllTeachersShown() {
    setSelectedTeachers((prev) => {
      const next = new Set(prev);
      for (const t of filteredTeachers) {
        if (allTeachersShownSelected) next.delete(t.id);
        else next.add(t.id);
      }
      return next;
    });
  }

  const audienceOf = (id: string): ApiResourceAudience => audience[id] ?? "Both";
  // New batches, plus already-shared ones whose audience was changed.
  const batchesToAdd = [...selectedBatches].filter((id) => !initialBatches.has(id) || audienceOf(id) !== (initialAudience[id] ?? "Both"));
  const batchesToRemove = [...initialBatches].filter((id) => !selectedBatches.has(id));
  const allBatchesShownSelected = filteredBatches.length > 0 && filteredBatches.every((b) => selectedBatches.has(b.id));

  function toggleBatch(id: string) {
    setSelectedBatches((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllBatchesShown() {
    setSelectedBatches((prev) => {
      const next = new Set(prev);
      for (const b of filteredBatches) {
        if (allBatchesShownSelected) next.delete(b.id);
        else next.add(b.id);
      }
      return next;
    });
  }

  const toAdd = [...selected].filter((id) => !initial.has(id));
  const toRemove = [...initial].filter((id) => !selected.has(id));
  const allFilteredSelected = filtered.length > 0 && filtered.every((p) => selected.has(p.id));

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllFiltered() {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const p of filtered) {
        if (allFilteredSelected) next.delete(p.id);
        else next.add(p.id);
      }
      return next;
    });
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      if (toAdd.length > 0 || toRemove.length > 0) await setFolderAccess(folderId, toAdd, toRemove);
      if (batchesToAdd.length > 0 || batchesToRemove.length > 0) {
        // One call per audience (the API applies a single audience to the batches it adds); removals ride on the first.
        const groups = new Map<ApiResourceAudience, string[]>();
        for (const id of batchesToAdd) groups.set(audienceOf(id), [...(groups.get(audienceOf(id)) ?? []), id]);
        if (groups.size === 0) await setFolderBatchAccess(folderId, [], batchesToRemove);
        let first = true;
        for (const [aud, ids] of groups) {
          await setFolderBatchAccess(folderId, ids, first ? batchesToRemove : [], aud);
          first = false;
        }
      }
      if (teachersToAdd.length > 0 || teachersToRemove.length > 0) await setFolderTeacherAccess(folderId, teachersToAdd, teachersToRemove);
      const parts = [
        selectedBatches.size > 0 ? `${selectedBatches.size} batch${selectedBatches.size === 1 ? "" : "es"}` : null,
        selectedTeachers.size > 0 ? `${selectedTeachers.size} teacher${selectedTeachers.size === 1 ? "" : "s"}` : null,
        selected.size > 0 ? `${selected.size} parent${selected.size === 1 ? "" : "s"}` : null,
      ].filter(Boolean);
      toast({
        variant: "success",
        title: "Sharing updated",
        description: parts.length > 0 ? `“${folderName}” is now shared with ${parts.join(" and ")}.` : `“${folderName}” is no longer shared.`,
      });
      onSaved();
      onOpenChange(false);
    } catch (err) {
      setError(userMessage(err, "Could not update sharing."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Share “{folderName}”</DialogTitle>
          <DialogDescription>
            Everyone you choose can view and download everything in this folder, including subfolders. Share with as many batches, teachers or parents as you like — the files are only uploaded once.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="batches">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="batches" className="gap-1.5">
              <Layers className="h-3.5 w-3.5" /> Batches{selectedBatches.size > 0 ? ` (${selectedBatches.size})` : ""}
            </TabsTrigger>
            <TabsTrigger value="teachers" className="gap-1.5">
              <GraduationCap className="h-3.5 w-3.5" /> Teachers{selectedTeachers.size > 0 ? ` (${selectedTeachers.size})` : ""}
            </TabsTrigger>
            <TabsTrigger value="parents" className="gap-1.5">
              <Users className="h-3.5 w-3.5" /> Parents{selected.size > 0 ? ` (${selected.size})` : ""}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="batches" className="mt-3 grid gap-3">
            <p className="text-xs text-muted-foreground">
              Choose who gets the folder in each ticked batch: the batch's teacher, its parents (every parent with a child enrolled, including ones who enrol later), or both. A teacher only sees folders of the batches assigned to them.
            </p>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" placeholder="Search batch or course…" value={batchQuery} onChange={(e) => setBatchQuery(e.target.value)} />
            </div>
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <button type="button" className="font-semibold text-primary hover:underline disabled:opacity-50" onClick={toggleAllBatchesShown} disabled={filteredBatches.length === 0}>
                {allBatchesShownSelected ? "Unselect" : "Select"} all {batchQuery ? "shown" : ""} ({filteredBatches.length})
              </button>
              <span className="flex items-center gap-1">
                <Layers className="h-3.5 w-3.5" /> {selectedBatches.size} selected
              </span>
            </div>
            <div className="max-h-64 overflow-y-auto rounded-lg border">
              {loading ? (
                <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading batches…
                </p>
              ) : filteredBatches.length === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">No batches match.</p>
              ) : (
                <ul className="divide-y">
                  {filteredBatches.map((b) => (
                    <li key={b.id}>
                      <div className="flex items-center gap-3 px-3 py-2.5 hover:bg-muted/50">
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                          <Checkbox checked={selectedBatches.has(b.id)} onCheckedChange={() => toggleBatch(b.id)} aria-label={`Share with batch ${b.name}`} />
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-foreground">{b.name}</span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {[b.courseName, typeof b.enrolledCount === "number" ? `${b.enrolledCount} enrolled` : null].filter(Boolean).join(" · ")}
                            </span>
                          </span>
                        </label>
                        {selectedBatches.has(b.id) && (
                          <select
                            className="shrink-0 rounded-md border bg-background px-2 py-1 text-xs"
                            value={audienceOf(b.id)}
                            onChange={(e) => setAudience((prev) => ({ ...prev, [b.id]: e.target.value as ApiResourceAudience }))}
                            aria-label={`Who in ${b.name} can open this folder`}
                          >
                            {(Object.keys(AUDIENCE_LABELS) as ApiResourceAudience[]).map((a) => (
                              <option key={a} value={a}>
                                {AUDIENCE_LABELS[a]}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </TabsContent>

          <TabsContent value="teachers" className="mt-3 grid gap-3">
            <p className="text-xs text-muted-foreground">
              A ticked teacher gets the folder whether or not it is shared with one of their batches.
            </p>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" placeholder="Search teacher or department…" value={teacherQuery} onChange={(e) => setTeacherQuery(e.target.value)} />
            </div>
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <button type="button" className="font-semibold text-primary hover:underline disabled:opacity-50" onClick={toggleAllTeachersShown} disabled={filteredTeachers.length === 0}>
                {allTeachersShownSelected ? "Unselect" : "Select"} all {teacherQuery ? "shown" : ""} ({filteredTeachers.length})
              </button>
              <span className="flex items-center gap-1">
                <GraduationCap className="h-3.5 w-3.5" /> {selectedTeachers.size} selected
              </span>
            </div>
            <div className="max-h-64 overflow-y-auto rounded-lg border">
              {teacherError ? (
                <p className="p-4 text-sm font-medium text-destructive">{teacherError}</p>
              ) : filteredTeachers.length === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">No teachers match.</p>
              ) : (
                <ul className="divide-y">
                  {filteredTeachers.map((t) => (
                    <li key={t.id}>
                      <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-muted/50">
                        <Checkbox checked={selectedTeachers.has(t.id)} onCheckedChange={() => toggleTeacher(t.id)} aria-label={`Share with ${t.name}`} />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-foreground">{t.name}</span>
                          {t.department && <span className="block truncate text-xs text-muted-foreground">{t.department}</span>}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </TabsContent>

          <TabsContent value="parents" className="mt-3 grid gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" placeholder="Search parent or child…" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>

            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <button type="button" className="font-semibold text-primary hover:underline disabled:opacity-50" onClick={toggleAllFiltered} disabled={filtered.length === 0}>
                {allFilteredSelected ? "Unselect" : "Select"} all {query ? "shown" : ""} ({filtered.length})
              </button>
              <span className="flex items-center gap-1">
                <Users className="h-3.5 w-3.5" /> {selected.size} selected
              </span>
            </div>

            <div className="max-h-64 overflow-y-auto rounded-lg border">
              {loading ? (
                <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading parents…
                </p>
              ) : filtered.length === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">No parents match.</p>
              ) : (
                <ul className="divide-y">
                  {filtered.map((p) => (
                    <li key={p.id}>
                      <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-muted/50">
                        <Checkbox checked={selected.has(p.id)} onCheckedChange={() => toggle(p.id)} aria-label={`Share with ${p.name}`} />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-foreground">{p.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">{p.children}</span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </TabsContent>
        </Tabs>

        {error && <p className="text-sm font-medium text-destructive">{error}</p>}

        <DialogFooter className="flex-wrap items-center">
          <span className="mr-auto text-xs text-muted-foreground">
            {toAdd.length + batchesToAdd.length + teachersToAdd.length > 0 && `+${toAdd.length + batchesToAdd.length + teachersToAdd.length} to share`}{" "}
            {toRemove.length + batchesToRemove.length + teachersToRemove.length > 0 && `−${toRemove.length + batchesToRemove.length + teachersToRemove.length} to remove`}
          </span>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving || loading || (toAdd.length === 0 && toRemove.length === 0 && batchesToAdd.length === 0 && batchesToRemove.length === 0 && teachersToAdd.length === 0 && teachersToRemove.length === 0)}>
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
