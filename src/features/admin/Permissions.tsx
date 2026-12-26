import { INITIALS_TEXT, initialsStyle } from "@/lib/initialsColor";
import { useEffect, useMemo, useState } from "react";
import { Check, CheckCircle2, Loader2, Lock, Mail, Minus, Plus, RotateCcw, Save, ShieldCheck, Trash2, UserCog, Wand2, XCircle } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { useToast } from "@/hooks/use-toast";
import { InlineAlert } from "@/components/InlineAlert";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/EmptyState";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PermissionMatrix, PERMISSION_ACTIONS, type PermissionActionKey } from "@/components/PermissionMatrix";
import { SUB_ADMINS } from "@/data/users";
import { getInitials, cn, formatDate } from "@/lib/utils";
import { apiEnabled, userMessage } from "@/lib/api";
import { useApiData } from "@/api/hooks";
import { listUsers, toAppUser } from "@/api/users";
import {
  getPermissions,
  setPermissions,
  emptyPermissions,
  expandPermissions,
  DEMO_PERMISSION_MODULES,
  PERMISSION_ACTIONS_LABELS,
  type ApiPermission,
  type PermissionModuleName,
  type PermissionModuleOption,
} from "@/api/permissions";
import {
  listPermissionModules,
  createPermissionModule,
  deletePermissionModule,
  type ApiPermissionModule,
} from "@/api/permissionModules";
import { applyRoleToUser, createRole, deleteRole, listRoles, updateRole, type ApiRole } from "@/api/roles";
import { listMenuItems, groupMenusByModule, type ApiMenuItem } from "@/api/menus";
import { useSession } from "@/state/session";
import { CHART_PALETTE } from "@/lib/roles";
import { summarizeMenus } from "@/lib/permissionMenus";
import { usePortalBase } from "@/lib/portalBase";
import {
  ACTIONS,
  MODULES,
  MODULE_META,
  PERMISSIONS,
  accessLevelFor,
  FULL_ACCESS_MODULES,
  VIEW_ONLY_MODULES,
  NO_ACCESS_MODULES,
} from "@/features/subadmin/data";
import { listAccessRequests, reviewAccessRequest, type ApiAccessRequest } from "@/api/accessRequests";

/** Plausible demo defaults: View mostly on, Delete/Approve sparse, varies per profile. */
function defaultPermissions(seed: number, modules: readonly PermissionModuleOption[]): ApiPermission[] {
  return modules.map((mod, mi) => {
    const base = (mi + seed) % 3 !== 0;
    return {
      module: mod.value,
      canView: true,
      canCreate: base,
      canEdit: base,
      canDelete: (mi + seed) % 2 === 0 && base,
      canApprove: (mi + seed + 1) % 3 === 0 && base,
    };
  });
}

/** Only modules with at least one grant are persisted — the matrix stays sparse in the DB. */
function toSparsePermissions(permissions: ApiPermission[]): ApiPermission[] {
  return permissions.filter((p) => p.canView || p.canCreate || p.canEdit || p.canDelete || p.canApprove);
}

function AdminPermissions() {
  // Every real sidebar menu across every portal, grouped by the module that gates it —
  // fetched once here and handed to both tabs so "which menus does this module control"
  // is answered identically wherever a permission matrix is edited.
  const [menusByModule, setMenusByModule] = useState<Partial<Record<PermissionModuleName, string[]>>>({});
  const { data: accessRequests, reload: reloadAccessRequests } = useApiData(() => listAccessRequests(), []);
  const pendingRequestCount = accessRequests.filter((r) => r.status === "Pending").length;
  // The real, current module catalog — built-in modules plus anything an Admin has defined
  // from the UI. Fetched once here (not per-tab) so every place a matrix is edited — a
  // Sub Admin's own grants, a Role Preset, or an access-request grant — shows the identical
  // set. Demo mode has no backend to fetch from, so it keeps the fixed 12-module fallback.
  const { data: modules, reload: reloadModules } = useApiData<PermissionModuleOption[]>(
    () => listPermissionModules().then((list) => list.map((m) => ({ value: m.key, label: m.label }))),
    [...DEMO_PERMISSION_MODULES]
  );

  useEffect(() => {
    if (!apiEnabled()) return;
    listMenuItems()
      .then((items: ApiMenuItem[]) => setMenusByModule(groupMenusByModule(items)))
      .catch(() => {
        /* captions just stay empty */
      });
  }, []);

  return (
    <div>
      <PageHeader
        title="Roles & Permissions"
        description="Manage every module — and the real menus each one controls — per relationship manager, and maintain reusable role presets that also drive Teacher, Parent and Admission Team access."
      />

      <Tabs defaultValue="subadmins">
        <TabsList>
          <TabsTrigger value="subadmins" className="gap-1.5">
            <UserCog className="h-4 w-4" /> Relationship Managers
          </TabsTrigger>
          <TabsTrigger value="roles" className="gap-1.5">
            <ShieldCheck className="h-4 w-4" /> Role Presets
          </TabsTrigger>
          <TabsTrigger value="access-requests" className="gap-1.5">
            <Mail className="h-4 w-4" /> Access Requests
            {pendingRequestCount > 0 && (
              <span className="ml-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-2xs font-bold text-destructive-foreground">
                {pendingRequestCount}
              </span>
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="subadmins">
          <SubAdminMatrix menusByModule={menusByModule} modules={modules} />
        </TabsContent>
        <TabsContent value="roles">
          <RolePresets menusByModule={menusByModule} modules={modules} reloadModules={reloadModules} />
        </TabsContent>
        <TabsContent value="access-requests">
          <AccessRequestsPanel requests={accessRequests} reload={reloadAccessRequests} menusByModule={menusByModule} modules={modules} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

interface MenusByModuleProp {
  menusByModule: Partial<Record<PermissionModuleName, string[]>>;
  modules: readonly PermissionModuleOption[];
}

function SubAdminMatrix({ menusByModule, modules }: MenusByModuleProp) {
  const { toast } = useToast();
  const { data: subAdmins, loading: loadingSubAdmins } = useApiData(
    () => listUsers({ role: "SubAdmin" }).then((r) => r.items.map(toAppUser)),
    SUB_ADMINS
  );

  const [activeId, setActiveId] = useState(subAdmins[0]?.id ?? "");
  const [matrices, setMatrices] = useState<Record<string, ApiPermission[]>>(() =>
    Object.fromEntries(subAdmins.map((s, i) => [s.id, defaultPermissions(i, modules)]))
  );
  const [savedTick, setSavedTick] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [presets, setPresets] = useState<ApiRole[]>([]);
  // The last matrix actually confirmed on the server for each sub-admin — set on load
  // and after a successful save. Reset restores *this*, never the demo generator below,
  // once the API is live: it used to fall through to defaultPermissions() unconditionally,
  // which meant "Reset" could silently replace a real relationship manager's access grants
  // with randomly-generated demo values if a real admin ever clicked it by mistake.
  const [serverMatrices, setServerMatrices] = useState<Record<string, ApiPermission[]>>({});

  // Re-anchor once the real sub-admin list arrives (fallback mock ids like
  // "sa-1" won't be present in it), and seed a fresh matrix for anyone new.
  useEffect(() => {
    if (subAdmins.length === 0) return;
    setMatrices((prev) => {
      const next = { ...prev };
      subAdmins.forEach((s, i) => {
        if (!next[s.id]) next[s.id] = defaultPermissions(i, modules);
      });
      return next;
    });
    setActiveId((prev) => (subAdmins.some((s) => s.id === prev) ? prev : subAdmins[0].id));
  }, [subAdmins, modules]);

  useEffect(() => {
    if (!apiEnabled() || !activeId) return;
    // Wait for the real sub-admin list: activeId briefly holds the mock
    // fallback's id (e.g. "sa-1") for a render or two while it resolves —
    // checking membership (not just the loading flag) closes that race,
    // since the re-anchor effect above corrects activeId one render later.
    if (loadingSubAdmins || !subAdmins.some((s) => s.id === activeId)) return;
    let cancelled = false;
    getPermissions(activeId)
      .then((permissions) => {
        if (!cancelled) {
          const expanded = expandPermissions(permissions, modules);
          setMatrices((prev) => ({ ...prev, [activeId]: expanded }));
          setServerMatrices((prev) => ({ ...prev, [activeId]: expanded }));
        }
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(userMessage(err, "Could not load permissions."));
      });
    return () => {
      cancelled = true;
    };
  }, [activeId, loadingSubAdmins, subAdmins, modules]);

  useEffect(() => {
    if (!apiEnabled()) return;
    listRoles()
      .then(setPresets)
      .catch(() => {
        /* preset dropdown just stays empty */
      });
  }, []);

  const matrix = matrices[activeId];
  const totalGrants = modules.length * PERMISSION_ACTIONS.length;

  const grantedCount = useMemo(() => {
    if (!matrix) return 0;
    return matrix.reduce((count, p) => count + PERMISSION_ACTIONS.filter((a) => p[a.key]).length, 0);
  }, [matrix]);

  function updateMatrix(updater: (rows: ApiPermission[]) => ApiPermission[]) {
    setMatrices((prev) => ({ ...prev, [activeId]: updater(prev[activeId]) }));
  }

  function toggle(module: PermissionModuleName, action: PermissionActionKey) {
    updateMatrix((rows) => rows.map((p) => (p.module === module ? { ...p, [action]: !p[action] } : p)));
  }

  function toggleRow(module: PermissionModuleName) {
    const grant = matrix.find((p) => p.module === module)!;
    const allOn = PERMISSION_ACTIONS.every((a) => grant[a.key]);
    updateMatrix((rows) =>
      rows.map((p) => (p.module === module ? { ...p, ...Object.fromEntries(PERMISSION_ACTIONS.map((a) => [a.key, !allOn])) } : p))
    );
  }

  function toggleColumn(action: PermissionActionKey) {
    const allOn = matrix.every((p) => p[action]);
    updateMatrix((rows) => rows.map((p) => ({ ...p, [action]: !allOn })));
  }

  function toggleAll() {
    const allOn = matrix.every((p) => PERMISSION_ACTIONS.every((a) => p[a.key]));
    updateMatrix((rows) => rows.map((p) => ({ ...p, ...Object.fromEntries(PERMISSION_ACTIONS.map((a) => [a.key, !allOn])) })));
  }

  function resetProfile() {
    if (apiEnabled()) {
      // Restore the last-confirmed server state, undoing unsaved edits — never
      // fabricate new grants once real permissions are in play. If it hasn't
      // loaded yet (e.g. the initial fetch is still in flight or failed), do
      // nothing rather than guess.
      const server = serverMatrices[activeId];
      if (server) setMatrices((prev) => ({ ...prev, [activeId]: server }));
      return;
    }
    const idx = subAdmins.findIndex((s) => s.id === activeId);
    setMatrices((prev) => ({ ...prev, [activeId]: defaultPermissions(idx, modules) }));
  }

  async function applyPreset(roleName: string) {
    const preset = presets.find((p) => p.name === roleName);
    if (!preset) return;

    if (apiEnabled()) {
      try {
        await applyRoleToUser(activeId, roleName);
        setMatrices((prev) => ({ ...prev, [activeId]: expandPermissions(preset.permissions, modules) }));
        setLoadError(null);
        toast({ variant: "success", title: "Preset applied", description: `"${roleName}" permissions applied.` });
      } catch (err) {
        const message = userMessage(err, "Could not apply the preset.");
        setLoadError(message);
        toast({ variant: "error", title: "Couldn't apply preset", description: message });
      }
    } else {
      setMatrices((prev) => ({ ...prev, [activeId]: expandPermissions(preset.permissions, modules) }));
    }
  }

  async function saveProfile() {
    if (!apiEnabled()) {
      setSavedTick(Date.now());
      setTimeout(() => setSavedTick(null), 2200);
      return;
    }

    setSaving(true);
    try {
      await setPermissions(activeId, toSparsePermissions(matrix));
      setServerMatrices((prev) => ({ ...prev, [activeId]: matrix }));
      setSavedTick(Date.now());
      setTimeout(() => setSavedTick(null), 2200);
      toast({ variant: "success", title: "Permissions saved" });
    } catch (err) {
      const message = userMessage(err, "Could not save permissions.");
      setLoadError(message);
      toast({ variant: "error", title: "Couldn't save permissions", description: message });
    } finally {
      setSaving(false);
    }
  }

  if (subAdmins.length === 0) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          {loadingSubAdmins && <Loader2 className="h-3.5 w-3.5 animate-spin" />} {loadingSubAdmins ? "Loading relationship managers…" : "No relationship manager accounts yet. Create one from the Users page first."}
        </CardContent>
      </Card>
    );
  }

  if (!matrix) return null;

  return (
    <Tabs value={activeId} onValueChange={setActiveId}>
      <TabsList>
        {subAdmins.map((s) => (
          <TabsTrigger key={s.id} value={s.id} className="gap-2">
            <Avatar className="h-5 w-5">
              <AvatarFallback style={initialsStyle(s.avatarColor)} className={cn(INITIALS_TEXT, "text-2xs")}>
                {getInitials(s.name)}
              </AvatarFallback>
            </Avatar>
            {s.name}
          </TabsTrigger>
        ))}
      </TabsList>

      {subAdmins.map((s) => (
        <TabsContent key={s.id} value={s.id}>
          <Card>
            <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
              <div className="flex items-center gap-3">
                <span
                  className={cn(INITIALS_TEXT, "flex h-10 w-10 items-center justify-center rounded-xl")}
                  style={initialsStyle(s.avatarColor, "1A")}
                >
                  <ShieldCheck className="h-5 w-5" />
                </span>
                <div>
                  <CardTitle>{s.name}</CardTitle>
                  <CardDescription>{s.email}</CardDescription>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                  {grantedCount} / {totalGrants} granted
                </span>
                {presets.length > 0 && (
                  <Select value="" onValueChange={applyPreset}>
                    <SelectTrigger className="h-9 w-40" aria-label="Apply preset">
                      {/* A direct-child <span> here would pick up SelectTrigger's
                          `[&>span]:line-clamp-1`, which forces `display:-webkit-box`
                          and overrides `flex`, stacking the icon above the text
                          instead of laying them out inline. Use a div instead. */}
                      <div className="flex min-w-0 items-center gap-1.5 text-xs font-semibold">
                        <Wand2 className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">Apply preset…</span>
                      </div>
                    </SelectTrigger>
                    <SelectContent>
                      {presets.map((p) => (
                        <SelectItem key={p.id} value={p.name}>
                          {p.displayName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                <Button variant="outline" size="sm" onClick={resetProfile}>
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </Button>
                <Button size="sm" onClick={saveProfile} disabled={saving}>
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : savedTick ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
                  {saving ? "Saving…" : savedTick ? "Saved" : "Save Changes"}
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <PermissionMatrix
                modules={modules}
                permissions={matrix}
                menusByModule={menusByModule}
                onToggle={toggle}
                onToggleRow={toggleRow}
                onToggleColumn={toggleColumn}
                onToggleAll={toggleAll}
              />
              <p className="mt-3 text-xs text-muted-foreground">
                {apiEnabled()
                  ? "Click a module name to toggle every action in that row. A module with no menu listed under it isn't currently used by any screen."
                  : "Click a module name to toggle every action in that row. Changes are local to this session and are not persisted."}
              </p>
              {apiEnabled() && loadError && (
                <InlineAlert variant="warning" className="mt-2">{loadError}</InlineAlert>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      ))}
    </Tabs>
  );
}

type RoleDraft = { name: string; displayName: string; description: string; defaultRoute: string; permissions: ApiPermission[] };

/**
 * DB-maintained permission roles: create, edit the matrix, delete (non-system).
 * This is the single place that also defines what a Teacher, Parent or Admission
 * Team login can do by default — those three fixed-portal roles resolve their
 * permission claims from the matching system role here at login time, so editing
 * the "teacher"/"parent"/"admission" preset changes real access for every account
 * of that type immediately, the same way it does for a Sub Admin preset.
 */
function RolePresets({ menusByModule, modules, reloadModules }: MenusByModuleProp & { reloadModules: () => void }) {
  const { toast } = useToast();
  const [roles, setRoles] = useState<ApiRole[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<RoleDraft | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedTick, setSavedTick] = useState<number | null>(null);
  const [subadminRoutes, setSubadminRoutes] = useState<ApiMenuItem[]>([]);
  // IT Admin's own dedicated portal (a distinct DefaultRoute from any /subadmin sub-page,
  // same mechanism Coordinator/Management use) — just the index item, offered as a single
  // portal-level choice rather than every one of its ~28 reused Admin screens.
  const [itAdminHome, setItAdminHome] = useState<ApiMenuItem | null>(null);
  // Admin & Management ("executive") portal home — same single portal-level choice as IT Admin.
  const [executiveHome, setExecutiveHome] = useState<ApiMenuItem | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  async function reload(selectId?: string | null) {
    try {
      const list = await listRoles();
      setRoles(list);
      const target = selectId ?? selectedId ?? list[0]?.id ?? null;
      const role = list.find((r) => r.id === target) ?? list[0];
      setSelectedId(role?.id ?? null);
      setDraft(
        role
          ? {
              name: role.name,
              displayName: role.displayName,
              description: role.description ?? "",
              defaultRoute: role.defaultRoute ?? "",
              permissions: expandPermissions(role.permissions, modules),
            }
          : null
      );
      setIsNew(false);
      setError(null);
    } catch (err) {
      setError(userMessage(err, "Could not load roles."));
    }
  }

  useEffect(() => {
    if (!apiEnabled()) return;
    void reload(null);
    listMenuItems("subadmin")
      .then(setSubadminRoutes)
      .catch(() => {
        /* default-route dropdown just stays empty */
      });
    listMenuItems("itadmin")
      .then((items) => setItAdminHome(items.find((i) => i.path === "/itadmin") ?? null))
      .catch(() => {
        /* IT Admin option just stays out of the dropdown */
      });
    listMenuItems("executive")
      .then((items) => setExecutiveHome(items.find((i) => i.path === "/executive") ?? null))
      .catch(() => {
        /* Admin & Management option just stays out of the dropdown */
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedRole = roles.find((r) => r.id === selectedId) ?? null;

  function selectRole(role: ApiRole) {
    setSelectedId(role.id);
    setIsNew(false);
    setDraft({
      name: role.name,
      displayName: role.displayName,
      description: role.description ?? "",
      defaultRoute: role.defaultRoute ?? "",
      permissions: expandPermissions(role.permissions, modules),
    });
  }

  function startNew() {
    setSelectedId(null);
    setIsNew(true);
    setDraft({ name: "", displayName: "", description: "", defaultRoute: "", permissions: emptyPermissions(modules) });
  }

  function togglePermission(module: PermissionModuleName, action: PermissionActionKey) {
    if (!draft) return;
    setDraft({
      ...draft,
      permissions: draft.permissions.map((p) => (p.module === module ? { ...p, [action]: !p[action] } : p)),
    });
  }

  function toggleModuleRow(module: PermissionModuleName) {
    if (!draft) return;
    const grant = draft.permissions.find((p) => p.module === module)!;
    const allOn = PERMISSION_ACTIONS.every((a) => grant[a.key]);
    setDraft({
      ...draft,
      permissions: draft.permissions.map((p) =>
        p.module === module
          ? { ...p, ...Object.fromEntries(PERMISSION_ACTIONS.map((a) => [a.key, !allOn])) }
          : p
      ),
    });
  }

  function toggleActionColumn(action: PermissionActionKey) {
    if (!draft) return;
    const allOn = draft.permissions.every((p) => p[action]);
    setDraft({ ...draft, permissions: draft.permissions.map((p) => ({ ...p, [action]: !allOn })) });
  }

  function toggleAllPermissions() {
    if (!draft) return;
    const allOn = draft.permissions.every((p) => PERMISSION_ACTIONS.every((a) => p[a.key]));
    setDraft({
      ...draft,
      permissions: draft.permissions.map((p) => ({
        ...p,
        ...Object.fromEntries(PERMISSION_ACTIONS.map((a) => [a.key, !allOn])),
      })),
    });
  }

  async function save() {
    if (!draft) return;
    setBusy(true);
    setError(null);
    try {
      const permissions = toSparsePermissions(draft.permissions);
      const request = {
        name: draft.name,
        displayName: draft.displayName,
        description: draft.description || null,
        defaultRoute: draft.defaultRoute || null,
        permissions,
      };
      if (isNew) {
        const created = await createRole(request);
        await reload(created.id);
      } else if (selectedRole) {
        await updateRole(selectedRole.id, request);
        await reload(selectedRole.id);
      }
      setSavedTick(Date.now());
      setTimeout(() => setSavedTick(null), 2200);
      toast({ variant: "success", title: isNew ? "Role created" : "Role saved" });
    } catch (err) {
      const message = userMessage(err, "Could not save the role.");
      setError(message);
      toast({ variant: "error", title: "Couldn't save role", description: message });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!selectedRole || selectedRole.isSystem) return;
    setBusy(true);
    setError(null);
    try {
      await deleteRole(selectedRole.id);
      await reload(null);
      toast({ variant: "success", title: "Role deleted" });
    } catch (err) {
      const message = userMessage(err, "Could not delete the role.");
      setError(message);
      toast({ variant: "error", title: "Couldn't delete role", description: message });
    } finally {
      setBusy(false);
    }
  }

  if (!apiEnabled()) {
    return (
      <EmptyState
        icon={UserCog}
        title="Demo mode"
        description="Permission roles are maintained in the database. Connect the API (VITE_API_BASE_URL) to manage them."
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <ModuleCatalogCard modules={modules} reloadModules={reloadModules} />
      <Card>
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle>Role Presets</CardTitle>
          <CardDescription>
            Reusable permission matrices stored in the database — including Teacher, Parent and Admission Team's own default
            access. Apply a preset to a relationship manager from the Relationship Managers tab.
          </CardDescription>
        </div>
        <Button size="sm" onClick={startNew}>
          <Plus className="h-3.5 w-3.5" /> New Role
        </Button>
      </CardHeader>
      <CardContent>
        {error && <InlineAlert variant="warning" className="mb-3">{error}</InlineAlert>}

        <div className="mb-4 flex flex-wrap gap-2">
          {roles.map((role) => (
            <button
              key={role.id}
              onClick={() => selectRole(role)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                selectedId === role.id && !isNew
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground"
              )}
            >
              {role.displayName}
              {role.isSystem && <span className="ml-1.5 text-2xs opacity-60">system</span>}
            </button>
          ))}
          {isNew && (
            <span className="rounded-full border border-primary bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary">
              New role…
            </span>
          )}
        </div>

        {draft && (
          <>
            <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="grid gap-1.5">
                <Label htmlFor="role-identifier">Identifier</Label>
                <Input
                  id="role-identifier"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder="e.g. finance-officer"
                  disabled={!isNew && (selectedRole?.isSystem ?? false)}
                  className="font-mono text-sm"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="role-display-name">Display name</Label>
                <Input
                  id="role-display-name"
                  value={draft.displayName}
                  onChange={(e) => setDraft({ ...draft, displayName: e.target.value })}
                  placeholder="e.g. Finance Officer"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="role-description">Description</Label>
                <Input
                  id="role-description"
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  placeholder="What this role is for"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="role-default-route-select">Default landing page</Label>
                <Select
                  value={draft.defaultRoute || "__none"}
                  onValueChange={(v) => setDraft({ ...draft, defaultRoute: v === "__none" ? "" : v })}
                >
                  <SelectTrigger id="role-default-route-select">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none">Relationship Manager dashboard (default)</SelectItem>
                    {itAdminHome && (
                      <SelectItem value={itAdminHome.path}>IT Admin — Overall Dashboard (own portal)</SelectItem>
                    )}
                    {executiveHome && (
                      <SelectItem value={executiveHome.path}>Admin &amp; Management — Overall Dashboard (own portal)</SelectItem>
                    )}
                    {subadminRoutes.map((item) => (
                      <SelectItem key={item.id} value={item.path}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <p className="mb-4 text-xs text-muted-foreground">
              A Relationship Manager assigned this role lands here right after signing in, instead of the generic dashboard.
              For the Teacher/Parent/Admission system roles this field is informational only — those logins keep their fixed
              portal home.
            </p>

            <PermissionMatrix
              modules={modules}
              permissions={draft.permissions}
              menusByModule={menusByModule}
              onToggle={togglePermission}
              onToggleRow={toggleModuleRow}
              onToggleColumn={toggleActionColumn}
              onToggleAll={toggleAllPermissions}
            />

            <div className="mt-4 flex items-center justify-between">
              <div>
                {selectedRole && !isNew && !selectedRole.isSystem && (
                  <Button variant="outline" size="sm" onClick={() => setDeleteConfirmOpen(true)} disabled={busy}>
                    <Trash2 className="h-3.5 w-3.5 text-destructive" /> Delete Role
                  </Button>
                )}
                {selectedRole?.isSystem && !isNew && (
                  <p className="text-xs text-muted-foreground">System role: the matrix can be edited, but it cannot be renamed or deleted.</p>
                )}
              </div>
              <Button size="sm" onClick={save} disabled={busy || !draft.name || !draft.displayName}>
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : savedTick ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
                {busy ? "Saving…" : savedTick ? "Saved" : isNew ? "Create Role" : "Save Role"}
              </Button>
            </div>
          </>
        )}

        {!draft && roles.length === 0 && (
          <p className="py-8 text-center text-sm text-muted-foreground">No roles configured yet. Create the first one.</p>
        )}
      </CardContent>
      <ConfirmDialog
        open={deleteConfirmOpen}
        onOpenChange={setDeleteConfirmOpen}
        title={`Delete "${selectedRole?.displayName}"?`}
        description="This can't be undone. The server blocks the delete if anyone is currently assigned this role, so this only removes an unused preset."
        confirmLabel="Delete Role"
        destructive
        onConfirm={remove}
      />
      </Card>
    </div>
  );
}

/**
 * Lets an Admin define a module beyond the 12 built-ins — usable anywhere a role/user
 * matrix or a MenuItem's gate needs one, without any code change. Sits above the Role
 * Presets editor since a freshly-created module needs to exist before it can be granted.
 */
function ModuleCatalogCard({
  modules,
  reloadModules,
}: {
  modules: readonly PermissionModuleOption[];
  reloadModules: () => void;
}) {
  const { toast } = useToast();
  const [catalog, setCatalog] = useState<ApiPermissionModule[]>([]);
  const [key, setKey] = useState("");
  const [label, setLabel] = useState("");
  const [description, setDescription] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ApiPermissionModule | null>(null);

  async function reload() {
    try {
      setCatalog(await listPermissionModules());
      setError(null);
    } catch (err) {
      setError(userMessage(err, "Could not load permission modules."));
    }
  }

  useEffect(() => {
    void reload();
  }, []);

  async function handleCreate() {
    setCreating(true);
    setError(null);
    try {
      await createPermissionModule({ key: key.trim(), label: label.trim(), description: description.trim() || null });
      setKey("");
      setLabel("");
      setDescription("");
      await reload();
      reloadModules();
      toast({ variant: "success", title: "Module created", description: `"${label.trim()}" is now available to grant.` });
    } catch (err) {
      const message = userMessage(err, "Could not create the module.");
      setError(message);
      toast({ variant: "error", title: "Couldn't create module", description: message });
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      await deletePermissionModule(deleteTarget.id);
      await reload();
      reloadModules();
      toast({ variant: "success", title: "Module deleted" });
    } catch (err) {
      // Re-thrown so ConfirmDialog shows it inline and keeps the dialog open, matching
      // this file's other destructive-action dialogs (e.g. RolePresets' own delete).
      throw err instanceof Error ? err : new Error("Could not delete the module.");
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Permission Modules</CardTitle>
        <CardDescription>
          The full grantable catalog — {modules.length} module{modules.length === 1 ? "" : "s"} total. The 12 built-in ones
          gate real screens and actions across the app; a custom one you add here can gate a menu item you create in
          Settings → Menus, so a brand-new area of the app can have its own access control with no code change.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {error && <InlineAlert variant="warning" className="mb-3">{error}</InlineAlert>}
        <div className="flex flex-wrap gap-2">
          {catalog.map((m) => (
            <span
              key={m.id}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold",
                m.isSystem ? "border-border text-muted-foreground" : "border-primary/40 bg-primary/5 text-primary"
              )}
            >
              {m.label}
              {m.isSystem && <span className="text-2xs opacity-60">built-in</span>}
              {!m.isSystem && (
                <button
                  type="button"
                  onClick={() => setDeleteTarget(m)}
                  aria-label={`Delete ${m.label}`}
                  className="rounded-full p-0.5 hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </span>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-1 items-end gap-3 border-t border-border pt-4 sm:grid-cols-[1fr_1fr_1.5fr_auto]">
          <div className="grid gap-1.5">
            <Label htmlFor="module-key">Key</Label>
            <Input id="module-key" value={key} onChange={(e) => setKey(e.target.value)} placeholder="e.g. MarketingContent" className="font-mono text-sm" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="module-label">Label</Label>
            <Input id="module-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Marketing Content" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="module-description">Description (optional)</Label>
            <Input id="module-description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What this module is for" />
          </div>
          <Button size="sm" onClick={handleCreate} disabled={creating || !key.trim() || !label.trim()}>
            {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}{creating ? "Adding…" : "Add module"}
          </Button>
        </div>
      </CardContent>
      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={`Delete "${deleteTarget?.label}"?`}
        description="This can't be undone. The server blocks the delete if any role, Sub Admin, or menu item still references this module."
        confirmLabel="Delete Module"
        destructive
        onConfirm={handleDelete}
      />
    </Card>
  );
}

function moduleLabels(moduleKeys: PermissionModuleName[], catalog: readonly PermissionModuleOption[]): string {
  const labelByValue = Object.fromEntries(catalog.map((m) => [m.value, m.label]));
  return moduleKeys.map((m) => labelByValue[m] ?? m).join(", ");
}

const ACCESS_REQUEST_STATUS_STYLE: Record<ApiAccessRequest["status"], string> = {
  Pending: "bg-warning/20 text-warning-foreground",
  Approved: "bg-success/15 text-success",
  Rejected: "bg-destructive/10 text-destructive",
};

/**
 * Every Relationship Manager's "Request additional access" submissions. Approving/rejecting
 * here only records the decision and notifies them — the actual module grant still happens
 * from the "Relationship Managers" tab, same as any other permission change.
 */
function AccessRequestsPanel({
  requests,
  reload,
  menusByModule,
  modules,
}: {
  requests: ApiAccessRequest[];
  reload: () => void;
  menusByModule: Partial<Record<PermissionModuleName, string[]>>;
  modules: readonly PermissionModuleOption[];
}) {
  const { toast } = useToast();
  const [approveTarget, setApproveTarget] = useState<ApiAccessRequest | null>(null);
  const [rejectTarget, setRejectTarget] = useState<ApiAccessRequest | null>(null);

  // The rejection path is intentionally left to ConfirmDialog's own try/catch (it already
  // shows the error inline and keeps the dialog open) — only the success case adds a toast
  // here, since ConfirmDialog gives no further feedback once it closes.
  function decide(target: ApiAccessRequest, approve: boolean) {
    return reviewAccessRequest(target.id, approve).then(() => {
      reload();
      toast({ variant: "success", title: approve ? "Request approved" : "Request rejected" });
    });
  }

  const pending = requests.filter((r) => r.status === "Pending");
  const reviewed = requests.filter((r) => r.status !== "Pending").slice(0, 10);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Access Requests</CardTitle>
        <CardDescription>Module access a Relationship Manager asked for from their dashboard.</CardDescription>
      </CardHeader>
      <CardContent className="pt-0">
        {pending.length === 0 ? (
          <EmptyState icon={CheckCircle2} title="Queue is clear" description="No pending access requests right now." />
        ) : (
          <div className="flex flex-col gap-3">
            {pending.map((request) => (
              <div
                key={request.id}
                className="flex flex-col gap-3 rounded-xl border border-border p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                    {getInitials(request.requestedByName)}
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-foreground">{request.requestedByName}</p>
                    <p className="text-xs text-muted-foreground">{request.requestedByEmail}</p>
                    <p className="mt-1 text-xs font-medium text-foreground">Wants: {moduleLabels(request.requestedModules, modules)}</p>
                    <p className="mt-1 text-xs text-muted-foreground">Requested {formatDate(request.createdAtUtc.slice(0, 10), "long")}</p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => setApproveTarget(request)}>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                  </Button>
                  <Button variant="outline" size="sm" className="text-destructive hover:text-destructive" onClick={() => setRejectTarget(request)}>
                    <XCircle className="h-3.5 w-3.5" /> Reject
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {reviewed.length > 0 && (
          <div className="mt-6">
            <h3 className="mb-3 text-sm font-semibold text-foreground">Recently reviewed</h3>
            <div className="flex flex-col gap-2">
              {reviewed.map((request) => (
                <div key={request.id} className="flex flex-col gap-1 rounded-lg border border-border/60 px-3 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <span className="font-medium text-foreground">{request.requestedByName}</span>
                    <span className="text-muted-foreground"> wanted {moduleLabels(request.requestedModules, modules)}</span>
                  </div>
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 font-semibold", ACCESS_REQUEST_STATUS_STYLE[request.status])}>
                      {request.status}
                    </span>
                    {request.reviewedByName && <span>by {request.reviewedByName}</span>}
                    {request.reviewedAtUtc && <span>on {formatDate(request.reviewedAtUtc.slice(0, 10), "long")}</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>

      <GrantAccessDialog
        request={approveTarget}
        menusByModule={menusByModule}
        modules={modules}
        onClose={() => setApproveTarget(null)}
        onGranted={() => {
          reload();
          toast({ variant: "success", title: "Request approved", description: "The chosen menus and rights are now live for this account." });
        }}
      />

      <ConfirmDialog
        open={!!rejectTarget}
        onOpenChange={(open) => !open && setRejectTarget(null)}
        title="Reject this access request?"
        description={
          rejectTarget
            ? `${rejectTarget.requestedByName} will be notified that access to ${moduleLabels(rejectTarget.requestedModules, modules)} was rejected.`
            : undefined
        }
        confirmLabel="Reject"
        destructive
        onConfirm={() => {
          if (!rejectTarget) return;
          return decide(rejectTarget, false);
        }}
      />
    </Card>
  );
}

/**
 * Approving an access request opens this instead of a plain confirm — the admin picks
 * exactly which menus (by module) and which rights (View/Create/Edit/Delete/Approve) the
 * requester gets, using the same matrix as the Relationship Managers tab. Starts from the
 * requester's *current* grants (not a blank slate) with every requested module pre-checked
 * for View, since PUT /api/users/{id}/permissions replaces the whole set — starting from
 * anything less would silently revoke access this person already had.
 */
function GrantAccessDialog({
  request,
  menusByModule,
  modules,
  onClose,
  onGranted,
}: {
  request: ApiAccessRequest | null;
  menusByModule: Partial<Record<PermissionModuleName, string[]>>;
  modules: readonly PermissionModuleOption[];
  onClose: () => void;
  onGranted: () => void;
}) {
  const [matrix, setMatrix] = useState<ApiPermission[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!request) {
      setMatrix(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setSaveError(null);
    getPermissions(request.requestedByUserId)
      .then((permissions) => {
        if (cancelled) return;
        const expanded = expandPermissions(permissions, modules);
        for (const module of request.requestedModules) {
          const grant = expanded.find((p) => p.module === module);
          if (grant && !grant.canView) grant.canView = true;
        }
        setMatrix(expanded);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(userMessage(err, "Could not load this account's current permissions."));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [request, modules]);

  function updateMatrix(updater: (rows: ApiPermission[]) => ApiPermission[]) {
    setMatrix((prev) => (prev ? updater(prev) : prev));
  }

  function toggle(module: PermissionModuleName, action: PermissionActionKey) {
    updateMatrix((rows) => rows.map((p) => (p.module === module ? { ...p, [action]: !p[action] } : p)));
  }

  function toggleRow(module: PermissionModuleName) {
    updateMatrix((rows) => {
      const grant = rows.find((p) => p.module === module)!;
      const allOn = PERMISSION_ACTIONS.every((a) => grant[a.key]);
      return rows.map((p) => (p.module === module ? { ...p, ...Object.fromEntries(PERMISSION_ACTIONS.map((a) => [a.key, !allOn])) } : p));
    });
  }

  function toggleColumn(action: PermissionActionKey) {
    updateMatrix((rows) => {
      const allOn = rows.every((p) => p[action]);
      return rows.map((p) => ({ ...p, [action]: !allOn }));
    });
  }

  function toggleAll() {
    updateMatrix((rows) => {
      const allOn = rows.every((p) => PERMISSION_ACTIONS.every((a) => p[a.key]));
      return rows.map((p) => ({ ...p, ...Object.fromEntries(PERMISSION_ACTIONS.map((a) => [a.key, !allOn])) }));
    });
  }

  async function grantAndApprove() {
    if (!request || !matrix) return;
    setSaving(true);
    setSaveError(null);
    try {
      await setPermissions(request.requestedByUserId, toSparsePermissions(matrix));
      await reviewAccessRequest(request.id, true);
      onGranted();
      onClose();
    } catch (err) {
      setSaveError(userMessage(err, "Could not grant access. Please try again."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={!!request} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl">
        {request && (
          <>
            <DialogHeader>
              <DialogTitle>Grant access to {request.requestedByName}</DialogTitle>
              <DialogDescription>
                Requested: {moduleLabels(request.requestedModules, modules)}. Pick exactly which menus and rights this account should have —
                this replaces their entire permission set, so everything they already hold is shown below too.
              </DialogDescription>
            </DialogHeader>

            {loading ? (
              <div className="flex justify-center py-8 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
            ) : loadError ? (
              <InlineAlert variant="warning">{loadError}</InlineAlert>
            ) : matrix ? (
              <div className="max-h-[60vh] overflow-y-auto">
                <PermissionMatrix
                  modules={modules}
                  permissions={matrix}
                  menusByModule={menusByModule}
                  onToggle={toggle}
                  onToggleRow={toggleRow}
                  onToggleColumn={toggleColumn}
                  onToggleAll={toggleAll}
                />
              </div>
            ) : null}

            {saveError && <p className="text-sm font-medium text-destructive">{saveError}</p>}

            <DialogFooter>
              <Button variant="outline" onClick={onClose} disabled={saving}>
                Cancel
              </Button>
              <Button onClick={grantAndApprove} disabled={!matrix || loading || saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                {saving ? "Granting…" : "Grant & Approve"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

const ADMIN_CONTACT = "Ananya Rao";

/** Live view: does the signed-in user's own claim set (from login/`/api/auth/me`) grant this? */
function isGranted(permissions: string[], role: string | null, module: PermissionModuleName, action: string): boolean {
  if (role === "admin") return true;
  return permissions.includes(`${module}:${action}`);
}

/** The delegated (Relationship Manager etc.) view: a fixed, read-only record of the account's OWN grants. */
function MyPermissions() {
  const { userName, role, permissions } = useSession();
  const portal = usePortalBase().replace(/^\//, "") || "subadmin";
  const [menusByModule, setMenusByModule] = useState<Partial<Record<PermissionModuleName, string[]>>>({});
  const { data: modules } = useApiData(
    () => listPermissionModules().then((list) => list.map((m) => ({ value: m.key, label: m.label }))),
    [...DEMO_PERMISSION_MODULES]
  );

  useEffect(() => {
    if (!apiEnabled()) return;
    listMenuItems()
      // Only this account's own portal: the unfiltered list also names Admin/IT Admin pages an RM
      // never gets, so a granted module looked like it unlocked menus that were never in the sidebar.
      .then((items) => setMenusByModule(groupMenusByModule(items.filter((i) => i.portal === portal))))
      .catch(() => {
        /* captions just stay empty */
      });
  }, [portal]);

  if (apiEnabled()) {
    const fullCount = modules.filter((m) => PERMISSION_ACTIONS_LABELS.some((a) => a !== "View" && isGranted(permissions, role, m.value, a))).length;
    const viewOnlyCount = modules.filter(
      (m) => isGranted(permissions, role, m.value, "View") && !PERMISSION_ACTIONS_LABELS.some((a) => a !== "View" && isGranted(permissions, role, m.value, a))
    ).length;
    const noAccessCount = modules.length - fullCount - viewOnlyCount;

    return (
      <div>
        <PageHeader
          eyebrow="Access Control · Read-only"
          title="My Permissions"
          description="This is exactly what your Admin has granted you — a fixed, read-only record, live from your account. Relationship Managers cannot edit their own permissions."
        />

        <Card className="mb-6">
          <CardContent className="flex flex-col gap-5 p-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3">
              <Avatar className="h-11 w-11">
                <AvatarFallback className="text-sm font-bold">{getInitials(userName)}</AvatarFallback>
              </Avatar>
              <p className="text-sm font-semibold text-foreground">{userName}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="success">{fullCount} full access</Badge>
              <Badge>{viewOnlyCount} view only</Badge>
              <Badge variant="muted">{noAccessCount} no access</Badge>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="mb-4 flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <ShieldCheck className="h-[18px] w-[18px]" />
              </span>
              <div>
                <p className="text-sm font-semibold text-foreground">Module &times; Action matrix</p>
                <p className="text-xs text-muted-foreground">A checkmark means the action is granted. A dash means it isn't.</p>
              </div>
            </div>

            {/* Mobile: the desktop table's min-w-[720px] (module column + 5 action columns)
                scrolled almost entirely off a phone screen with no visual hint it was
                scrollable, landing on a view that showed only the module names with every
                actual grant/no-grant mark invisible off-canvas — the same bug the shared,
                editable PermissionMatrix component already fixed with a card fallback below
                sm; this read-only view is a separate hand-rolled table, so it needs its own. */}
            <div className="flex flex-col gap-3 sm:hidden">
              {modules.map((mod, mi) => {
                const menus = menusByModule[mod.value] ?? [];
                const locked = !isGranted(permissions, role, mod.value, "View");
                return (
                  <div key={mod.value} className={cn("rounded-xl border border-border p-4", locked && "bg-muted/30")}>
                    <div className="flex items-start gap-2.5">
                      <span
                        className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold"
                        style={{
                          backgroundColor: locked ? "hsl(var(--muted))" : `${CHART_PALETTE[mi % CHART_PALETTE.length]}1A`,
                          color: locked ? "hsl(var(--muted-foreground))" : CHART_PALETTE[mi % CHART_PALETTE.length],
                        }}
                      >
                        {locked ? <Lock className="h-3.5 w-3.5" /> : mod.label[0]}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className={cn("font-semibold", locked ? "text-muted-foreground" : "text-foreground")}>{mod.label}</p>
                        <p className="text-2xs text-muted-foreground" title={menus.length > 0 ? summarizeMenus(menus).full : undefined}>
                          {menus.length > 0 ? summarizeMenus(menus).text : "No menu currently depends on this module"}
                        </p>
                      </div>
                    </div>
                    {locked ? (
                      <div className="mt-3 flex items-center justify-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs font-medium text-muted-foreground">
                        <Lock className="h-3.5 w-3.5" />
                        Locked — contact your Admin to request access to {mod.label}
                      </div>
                    ) : (
                      <div className="mt-3 grid grid-cols-3 gap-x-2 gap-y-2.5 border-t border-border pt-3">
                        {PERMISSION_ACTIONS_LABELS.map((action) => {
                          const granted = isGranted(permissions, role, mod.value, action);
                          return (
                            <div key={action} className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                              {granted ? (
                                <Check className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                              ) : (
                                <Minus className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" aria-hidden="true" />
                              )}
                              {action}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="hidden overflow-x-auto rounded-xl border border-border sm:block">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40">
                    <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Module</th>
                    {PERMISSION_ACTIONS_LABELS.map((action) => (
                      <th key={action} className="px-4 py-3 text-center text-xs font-medium text-muted-foreground">
                        {action}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {modules.map((mod, mi) => {
                    const menus = menusByModule[mod.value] ?? [];
                    const locked = !isGranted(permissions, role, mod.value, "View");
                    return (
                      <tr key={mod.value} className={cn("border-b border-border last:border-0", locked && "bg-muted/30")}>
                        <td className="px-4 py-3">
                          <div className="flex items-start gap-2.5">
                            <span
                              className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold"
                              style={{
                                backgroundColor: locked ? "hsl(var(--muted))" : `${CHART_PALETTE[mi % CHART_PALETTE.length]}1A`,
                                color: locked ? "hsl(var(--muted-foreground))" : CHART_PALETTE[mi % CHART_PALETTE.length],
                              }}
                            >
                              {locked ? <Lock className="h-3.5 w-3.5" /> : mod.label[0]}
                            </span>
                            <div>
                              <p className={cn("font-semibold", locked ? "text-muted-foreground" : "text-foreground")}>{mod.label}</p>
                              <p className="text-2xs text-muted-foreground">
                                {menus.length > 0 ? summarizeMenus(menus).text : "No menu currently depends on this module"}
                              </p>
                            </div>
                          </div>
                        </td>
                        {locked ? (
                          <td colSpan={PERMISSION_ACTIONS_LABELS.length} className="px-4 py-3">
                            <div className="flex items-center justify-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs font-medium text-muted-foreground">
                              <Lock className="h-3.5 w-3.5" />
                              Locked — contact your Admin to request access to {mod.label}
                            </div>
                          </td>
                        ) : (
                          PERMISSION_ACTIONS_LABELS.map((action) => {
                            const granted = isGranted(permissions, role, mod.value, action);
                            return (
                              <td key={action} className="px-4 py-3 text-center">
                                {granted ? (
                                  <span
                                    className="mx-auto flex h-6 w-6 items-center justify-center rounded-full bg-success/15 text-success"
                                    role="img"
                                    aria-label={`${action} granted for ${mod.label}`}
                                  >
                                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                  </span>
                                ) : (
                                  <span
                                    className="mx-auto flex h-6 w-6 items-center justify-center rounded-full bg-muted text-muted-foreground/60"
                                    role="img"
                                    aria-label={`${action} not granted for ${mod.label}`}
                                  >
                                    <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                                  </span>
                                )}
                              </td>
                            );
                          })
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex flex-col gap-3 rounded-xl border border-dashed border-border p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-muted-foreground">
                This matrix is configured by your Admin from Roles &amp; Permissions. It updates automatically whenever your access
                changes — there is nothing to save here.
              </p>
              <Button variant="outline" size="sm" className="shrink-0" disabled title="Use your organization's usual channel to reach your Admin">
                <Mail className="h-3.5 w-3.5" />
                Contact your Admin
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Demo mode: no backend configured, keep the original fixed mock persona/grants.
  const profile = SUB_ADMINS.find((s) => s.name === userName) ?? SUB_ADMINS[0];

  return (
    <div>
      <PageHeader
        eyebrow="Access Control · Read-only"
        title="My Permissions"
        description="This is exactly what your Admin has granted you — a fixed, read-only record. Relationship Managers cannot edit their own permissions."
      />

      <Card className="mb-6">
        <CardContent className="flex flex-col gap-5 p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <Avatar className="h-11 w-11">
              <AvatarFallback style={initialsStyle(profile.avatarColor)} className={cn(INITIALS_TEXT, "text-sm font-bold")}>
                {getInitials(profile.name)}
              </AvatarFallback>
            </Avatar>
            <div>
              <p className="text-sm font-semibold text-foreground">{profile.name}</p>
              <p className="text-xs text-muted-foreground">{profile.email} &middot; Relationship Manager since {formatDate(profile.joinedOn, "long")}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="success">{FULL_ACCESS_MODULES.length} full access</Badge>
            <Badge>{VIEW_ONLY_MODULES.length} view only</Badge>
            <Badge variant="muted">{NO_ACCESS_MODULES.length} no access</Badge>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-5">
          <div className="mb-4 flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <ShieldCheck className="h-[18px] w-[18px]" />
            </span>
            <div>
              <p className="text-sm font-semibold text-foreground">Module &times; Action matrix</p>
              <p className="text-xs text-muted-foreground">A checkmark means the action is granted. A dash means it isn't.</p>
            </div>
          </div>

          {/* Same mobile card fallback as the API-mode matrix above — this demo-mode table
              is a separate hand-rolled copy with its own MODULES/ACTIONS/PERMISSIONS data
              shape, so it needs its own version of the fallback rather than sharing markup. */}
          <div className="flex flex-col gap-3 sm:hidden">
            {MODULES.map((mod) => {
              const meta = MODULE_META[mod];
              const level = accessLevelFor(mod);
              const locked = level === "none";
              return (
                <div key={mod} className={cn("rounded-xl border border-border p-4", locked && "bg-muted/30")}>
                  <div className="flex items-start gap-2.5">
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                      style={{
                        backgroundColor: locked ? "hsl(var(--muted))" : `${meta.color}1A`,
                        color: locked ? "hsl(var(--muted-foreground))" : meta.color,
                      }}
                    >
                      {locked ? <Lock className="h-3.5 w-3.5" /> : <meta.icon className="h-3.5 w-3.5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className={cn("font-semibold", locked ? "text-muted-foreground" : "text-foreground")}>{mod}</p>
                      <p className="text-2xs text-muted-foreground">{meta.blurb}</p>
                    </div>
                  </div>
                  {locked ? (
                    <div className="mt-3 flex items-center justify-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs font-medium text-muted-foreground">
                      <Lock className="h-3.5 w-3.5" />
                      Locked — contact your Admin to request access to {mod}
                    </div>
                  ) : (
                    <div className="mt-3 grid grid-cols-3 gap-x-2 gap-y-2.5 border-t border-border pt-3">
                      {ACTIONS.map((action) => {
                        const granted = PERMISSIONS[mod][action];
                        return (
                          <div key={action} className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                            {granted ? (
                              <Check className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                            ) : (
                              <Minus className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" aria-hidden="true" />
                            )}
                            {action}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="hidden overflow-x-auto rounded-xl border border-border sm:block">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Module</th>
                  {ACTIONS.map((action) => (
                    <th key={action} className="px-4 py-3 text-center text-xs font-medium text-muted-foreground">
                      {action}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {MODULES.map((mod) => {
                  const meta = MODULE_META[mod];
                  const level = accessLevelFor(mod);
                  const locked = level === "none";
                  return (
                    <tr key={mod} className={cn("border-b border-border last:border-0", locked && "bg-muted/30")}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="flex h-7 w-7 items-center justify-center rounded-lg"
                            style={{
                              backgroundColor: locked ? "hsl(var(--muted))" : `${meta.color}1A`,
                              color: locked ? "hsl(var(--muted-foreground))" : meta.color,
                            }}
                          >
                            {locked ? <Lock className="h-3.5 w-3.5" /> : <meta.icon className="h-3.5 w-3.5" />}
                          </span>
                          <div>
                            <p className={cn("font-semibold", locked ? "text-muted-foreground" : "text-foreground")}>{mod}</p>
                            <p className="text-2xs text-muted-foreground">{meta.blurb}</p>
                          </div>
                        </div>
                      </td>
                      {locked ? (
                        <td colSpan={ACTIONS.length} className="px-4 py-3">
                          <div className="flex items-center justify-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs font-medium text-muted-foreground">
                            <Lock className="h-3.5 w-3.5" />
                            Locked — contact your Admin to request access to {mod}
                          </div>
                        </td>
                      ) : (
                        ACTIONS.map((action) => {
                          const granted = PERMISSIONS[mod][action];
                          return (
                            <td key={action} className="px-4 py-3 text-center">
                              {granted ? (
                                <span
                                  className="mx-auto flex h-6 w-6 items-center justify-center rounded-full bg-success/15 text-success"
                                  role="img"
                                  aria-label={`${action} granted for ${mod}`}
                                >
                                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                </span>
                              ) : (
                                <span
                                  className="mx-auto flex h-6 w-6 items-center justify-center rounded-full bg-muted text-muted-foreground/60"
                                  role="img"
                                  aria-label={`${action} not granted for ${mod}`}
                                >
                                  <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                                </span>
                              )}
                            </td>
                          );
                        })
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-col gap-3 rounded-xl border border-dashed border-border p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">
              This matrix is configured by your Admin from the main Admin Portal. It updates automatically whenever your access changes —
              there is nothing to save here.
            </p>
            <Button variant="outline" size="sm" className="shrink-0" disabled title="Use your organization's usual channel to reach your Admin">
              <Mail className="h-3.5 w-3.5" />
              Contact {ADMIN_CONTACT}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/**
 * Admins edit every account's grants, roles and the module catalog. Delegated staff (`delegated`)
 * get only a read-only record of their own grants: the role / module / per-user-permission writes
 * need Settings.Edit or UserManagement.Edit, and a delegated user must never be able to change
 * their own or anyone else's access from this page, so none of the editor is reachable for them.
 */
export default function Permissions({ delegated = false }: { delegated?: boolean }) {
  return delegated ? <MyPermissions /> : <AdminPermissions />;
}
