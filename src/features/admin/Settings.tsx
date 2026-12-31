import { INITIALS_TEXT, initialsStyle } from "@/lib/initialsColor";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Bell, Building2, CalendarOff, CheckCircle2, CreditCard, Eye, EyeOff, Globe2, ListTree, Loader2, Mail, MessageCircle, PanelLeft, Palette, Pencil, Plug, Plus, Puzzle, Save, Settings2, ShieldAlert, StickyNote, Trash2, type LucideIcon, Video, Wallet, X } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { SecuritySettings } from "./SecuritySettings";
import { SidebarStyleOptions } from "@/components/SidebarStyleOptions";
import { InlineAlert } from "@/components/InlineAlert";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/EmptyState";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { cn, formatCurrency, hexToHslTriple, isValidEmail } from "@/lib/utils";
import { CHART_PALETTE } from "@/lib/roles";
import { FontField, LogoField } from "@/components/BrandingFields";
import { tenantLogo } from "@/api/branding";
import { apiEnabled, userMessage } from "@/lib/api";
import { useSession } from "@/state/session";
import { useApiData } from "@/api/hooks";
import { saasTenant } from "@/api/saas";
import { getSettings, toSettingsMap, updateSettings, type SettingCategory, type UpdateSettingItem } from "@/api/settings";
import { getBrand, setBrand } from "@/lib/branding";
import { BRAND_TEMPLATES, isHexColor, matchingBrandTemplate, type BrandTemplate } from "@/lib/brandTemplates";
import {
  createMenuItem,
  deleteMenuItem,
  listMenuItems,
  MENU_ICONS,
  resolveMenuIcon,
  updateMenuAccess,
  updateMenuItem,
  type ApiMenuItem,
  type SaveMenuItemRequest,
} from "@/api/menus";
import { DEMO_PERMISSION_MODULES } from "@/api/permissions";
import { listPermissionModules } from "@/api/permissionModules";
import {
  academyIntegrationsApi,
  type IntegrationsApi,
  type ApiIntegration,
  type IntegrationCategory as IntegrationCategoryName,
  type SaveIntegrationRequest,
} from "@/api/integrations";
import { listPayoutRates, savePayoutRate, type ApiPayoutRate } from "@/api/payouts";
import { listLeaveAllowances, saveLeaveAllowance, type ApiLeaveAllowance } from "@/api/academicOps";
import { listTeacherOptions } from "@/api/batches";
import { ACADEMY_CURRENCIES, ACADEMY_CURRENCY_KEY, cacheCurrency, currencySymbol, normalizeCurrency, setAcademyCurrency } from "@/lib/currency";
import { apiTenantPath } from "@/lib/tenantPath";

const SWATCHES = CHART_PALETTE;
const SURFACE_COLORS = [
  { key: "brand.backgroundColor", label: "Page background", hint: "Canvas behind cards and tables" },
  { key: "brand.cardColor", label: "Card background", hint: "Panels, dialogs and data cards" },
  { key: "brand.sidebarColor", label: "Sidebar background", hint: "Navigation surface in light mode" },
] as const;
const CORNER_STYLES = [
  { value: "0.375rem", label: "Sharp" },
  { value: "0.625rem", label: "Balanced" },
  { value: "0.75rem", label: "Relaxed" },
  { value: "0.875rem", label: "Soft" },
  { value: "1rem", label: "Friendly" },
  { value: "1.25rem", label: "Rounded" },
] as const;

const PORTALS = ["admin", "teacher", "parent", "subadmin", "admission", "coordinator", "management", "student"] as const;
const MENU_PORTALS = [...PORTALS, "itadmin", "executive"] as const;

/** Key the floating notes widget (FloatingNotes.tsx) reads via /api/settings/public. */
const WIDGET_NOTES_KEY = "widgets.floatingNotes.enabledPortals";

/** Key the "Ask a Doubt" chatbot widget (DoubtChatbot.tsx) reads via /api/settings/public. */
const WIDGET_CHATBOT_KEY = "widgets.doubtChatbot.enabledPortals";

/** Every DB-backed setting the screen edits, with its category and visibility. */
const SETTING_META: Record<string, { category: SettingCategory; isPublic?: boolean; fallback: string }> = {
  "org.name": { category: "General", isPublic: true, fallback: "Meet to Manage" },
  "org.domain": { category: "General", fallback: "app.meettomanage.cloud" },
  "org.supportEmail": { category: "General", isPublic: true, fallback: "support@meettomanage.cloud" },
  "org.supportPhone": { category: "General", fallback: "+91 98200 00000" },
  "org.timezone": { category: "General", fallback: "Asia/Kolkata (GMT +5:30)" },
  // Public: the app reads it before login so every price renders in the right currency.
  [ACADEMY_CURRENCY_KEY]: { category: "General", isPublic: true, fallback: "INR" },
  // Printed on every generated invoice PDF (Admin Billing → Download PDF) — these were
  // fixed constants in the PDF generator until now; editing them here changes every
  // invoice generated from here on, with no code change or redeploy needed. No fallback
  // value here: this is real org-specific bank/GST/signatory data, which must live only
  // in the database (set once via this screen), never hardcoded in source.
  "invoice.accountNumber": { category: "General", fallback: "" },
  "invoice.ifscCode": { category: "General", fallback: "" },
  "invoice.branchName": { category: "General", fallback: "" },
  "invoice.gstNumber": { category: "General", fallback: "" },
  "invoice.accountName": { category: "General", fallback: "" },
  "invoice.contactEmail": { category: "General", fallback: "" },
  "invoice.signatoryName": { category: "General", fallback: "" },
  "invoice.signatoryTitle": { category: "General", fallback: "" },
  "brand.name": { category: "Branding", isPublic: true, fallback: "Meet to Manage" },
  "brand.logoUrl": { category: "Branding", isPublic: true, fallback: "" },
  "brand.darkLogoUrl": { category: "Branding", isPublic: true, fallback: "" },
  "brand.primaryColor": { category: "Branding", isPublic: true, fallback: "#1E3A5F" },
  "brand.accentColor": { category: "Branding", isPublic: true, fallback: "#E63329" },
  "brand.fontFamily": { category: "Branding", isPublic: true, fallback: "DM Sans" },
  "brand.headingFont": { category: "Branding", isPublic: true, fallback: "Plus Jakarta Sans" },
  "brand.backgroundColor": { category: "Branding", isPublic: true, fallback: "#F7F8FA" },
  "brand.cardColor": { category: "Branding", isPublic: true, fallback: "#FFFFFF" },
  "brand.sidebarColor": { category: "Branding", isPublic: true, fallback: "#FFFFFF" },
  "brand.radius": { category: "Branding", isPublic: true, fallback: "0.625rem" },
  // No-show grace for the teacher payout pipeline -- was a fixed constant in
  // NoShowDetectionBackgroundService until now.
  "payroll.noShowGraceMinutes": { category: "General", fallback: "20" },
  "notify.feeReminders": { category: "Notifications", fallback: "true" },
  "billing.reminderDaysBeforeDue": { category: "Notifications", fallback: "3" },
  "billing.suspensionGraceDays": { category: "Notifications", fallback: "0" },
  // Admission & class policies. Public because the anonymous /pay page and the parent portal read
  // them (see lib/policies.ts); the API enforces the cancellation cut-off regardless.
  "admission.termsUrl": { category: "Notifications", isPublic: true, fallback: "" },
  "admission.termsText": { category: "Notifications", isPublic: true, fallback: "" },
  "parent.cancelCutoffMinutes": { category: "Notifications", isPublic: true, fallback: "60" },
  "notify.leaveRequests": { category: "Notifications", fallback: "true" },
  "notify.lowAttendance": { category: "Notifications", fallback: "false" },
  "notify.weeklyDigest": { category: "Notifications", fallback: "true" },
  [WIDGET_NOTES_KEY]: { category: "Widgets", isPublic: true, fallback: JSON.stringify(PORTALS) },
  [WIDGET_CHATBOT_KEY]: { category: "Widgets", isPublic: true, fallback: JSON.stringify(PORTALS) },
};

/** Parses the JSON portal-key array stored under WIDGET_NOTES_KEY; malformed/missing → none enabled. */
function parsePortalList(value: string | undefined): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

const NOTIFICATION_ROWS = [
  { key: "notify.feeReminders", label: "Fee payment reminders", description: "Get notified when a parent's fee becomes due or overdue." },
  { key: "notify.leaveRequests", label: "Teacher leave requests", description: "Get notified when a teacher submits a leave request." },
  { key: "notify.lowAttendance", label: "Low attendance alerts", description: "Get notified when a batch's attendance drops below 75%." },
  { key: "notify.weeklyDigest", label: "Weekly summary digest", description: "Receive a weekly email summarizing enrollments and revenue." },
] as const;

function defaultValues(): Record<string, string> {
  return Object.fromEntries(Object.entries(SETTING_META).map(([key, meta]) => [key, meta.fallback]));
}

const EMPTY_MENU_FORM: SaveMenuItemRequest = {
  portal: "admin",
  section: null,
  sectionOrder: 0,
  label: "",
  path: "",
  icon: "LayoutDashboard",
  sortOrder: 0,
  isActive: true,
  activeFromUtc: null,
  activeUntilUtc: null,
  disabledMessage: null,
  requiredModule: null,
};

function isRecoveryMenuItem(item: Pick<ApiMenuItem, "portal" | "path">) {
  return item.path === `/${item.portal}` || (item.portal === "admin" && item.path === "/admin/settings");
}

/**
 * Menus, Payroll and Integrations each manage and persist their own state as you
 * edit — the header "Save Changes" button doesn't touch them. It used to appear
 * on every tab regardless, so saving a menu label (already auto-saved) and then
 * clicking the header button implied a save that had nothing to do with what
 * was just changed. Gating it to only the tabs it actually affects keeps there
 * from ever being two different, contradictory ideas of "saved" on screen.
 */
const HEADER_SAVE_TABS = new Set(["general", "branding", "notifications", "widgets"]);

/** The settings sections in menu order, grouped by what an admin comes here to do. */
const SETTINGS_GROUPS: { label: string; sections: { id: string; label: string; icon: LucideIcon }[] }[] = [
  {
    label: "Academy",
    sections: [
      { id: "general", label: "General", icon: Building2 },
      { id: "branding", label: "Branding", icon: Palette },
      { id: "notifications", label: "Notifications", icon: Bell },
    ],
  },
  {
    label: "Workspace",
    sections: [
      { id: "menus", label: "Menus", icon: ListTree },
      { id: "widgets", label: "Widgets", icon: StickyNote },
      { id: "appearance", label: "Appearance", icon: PanelLeft },
    ],
  },
  {
    label: "Teachers",
    sections: [
      { id: "payroll", label: "Payroll", icon: Wallet },
      { id: "leave", label: "Leave Policy", icon: CalendarOff },
    ],
  },
  {
    label: "System",
    sections: [
      { id: "security", label: "Security", icon: ShieldAlert },
    ],
  },
];

/** Every section this screen renders — used to reject an unknown ?tab= deep link. */
const SETTINGS_TABS = new Set(SETTINGS_GROUPS.flatMap((group) => group.sections.map((section) => section.id)));

/** Shown above the sections where a wrong value costs money or breaks a connection. */
const SECTION_NOTES: Record<string, string> = {
  payroll: "These are live payout rates. Double-check before changing them.",
  leave: "Sets how many classes a teacher may self-cancel each month.",
};

export default function AdminSettings() {
  const { toast } = useToast();
  const [values, setValues] = useState<Record<string, string>>(defaultValues);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savedBrandRef = useRef(getBrand());

  // Live edits are previews. Navigating away without saving restores the persisted theme.
  useEffect(() => () => setBrand(savedBrandRef.current), []);

  // Deep-linkable tabs: other screens (e.g. Teacher Payouts) can send admins straight
  // to a specific tab via /admin/settings?tab=payroll. The value is checked against the
  // real tab list — an unknown one (typo, or a link from an older build) matched no
  // TabsContent and rendered a settings page with no active tab, no panel and no Save
  // button at all, with nothing on screen explaining why.
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState(() => {
    const requested = searchParams.get("tab");
    return requested && SETTINGS_TABS.has(requested) ? requested : "general";
  });
  function changeTab(tab: string) {
    setActiveTab(tab);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("tab", tab);
      return next;
    }, { replace: true });
  }

  const { data: apiSettings } = useApiData(getSettings, []);
  // Own branding is a plan feature (white-label); plans without it keep the default look.
  const { data: planStatus } = useApiData(() => (apiEnabled() ? saasTenant.status().catch(() => null) : Promise.resolve(null)), null, null);
  const brandingLocked = !!planStatus?.managed && planStatus.features?.find((f) => f.key === "feature_white_label")?.enabled === false;

  useEffect(() => {
    if (apiSettings.length === 0) return;
    const map = toSettingsMap(apiSettings);
    setValues((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(SETTING_META)) {
        if (map[key] != null) next[key] = map[key]!;
      }
      return next;
    });
  }, [apiSettings]);

  function setValue(key: string, value: string) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  async function saveAll() {
    setError(null);
    const colorKeys = ["brand.primaryColor", "brand.accentColor", "brand.backgroundColor", "brand.cardColor", "brand.sidebarColor"];
    if (colorKeys.some((key) => !isHexColor(values[key]))) {
      const message = "Every brand color must use the full #RRGGBB format, for example #1E3A5F.";
      setError(message);
      toast({ variant: "error", title: "Check brand colors", description: message });
      return;
    }
    if (apiEnabled()) {
      setSaving(true);
      try {
        const items: UpdateSettingItem[] = Object.entries(SETTING_META).map(([key, meta]) => ({
          key,
          value: values[key] ?? meta.fallback,
          category: meta.category,
          isPublic: meta.isPublic ?? false,
        }));
        await updateSettings(items);
        setAcademyCurrency(values[ACADEMY_CURRENCY_KEY]);
        cacheCurrency(apiTenantPath(), values[ACADEMY_CURRENCY_KEY]);
      } catch (err) {
        const message = userMessage(err, "Could not save settings.");
        setError(message);
        setSaving(false);
        toast({ variant: "error", title: "Couldn't save settings", description: message });
        return;
      }
      setSaving(false);
    }

    // Apply the new brand live without a reload
    const savedBrand = {
      ...getBrand(),
      name: values["brand.name"] || "Meet to Manage",
      logoUrl: values["brand.logoUrl"] || undefined,
      darkLogoUrl: values["brand.darkLogoUrl"] || undefined,
      primaryHsl: hexToHslTriple(values["brand.primaryColor"] || "#1E3A5F"),
      primaryHex: values["brand.primaryColor"] || "#1E3A5F",
      accentHsl: hexToHslTriple(values["brand.accentColor"] || "#E63329"),
      fontFamily: values["brand.fontFamily"] || undefined,
      headingFont: values["brand.headingFont"] || undefined,
      backgroundHex: values["brand.backgroundColor"] || undefined,
      cardHex: values["brand.cardColor"] || undefined,
      sidebarHex: values["brand.sidebarColor"] || undefined,
      radius: values["brand.radius"] || undefined,
    };
    savedBrandRef.current = savedBrand;
    setBrand(savedBrand);

    setSaved(true);
    setTimeout(() => setSaved(false), 2200);
    toast({ variant: "success", title: "Settings saved", description: "Your changes are live." });
  }

  const brandColor = values["brand.primaryColor"];
  const accentColor = values["brand.accentColor"];
  const selectedTemplate = matchingBrandTemplate(brandColor, accentColor, {
    fontFamily: values["brand.fontFamily"],
    headingFont: values["brand.headingFont"],
    backgroundColor: values["brand.backgroundColor"],
    cardColor: values["brand.cardColor"],
    sidebarColor: values["brand.sidebarColor"],
    radius: values["brand.radius"],
  });

  function applyTemplate(template: BrandTemplate) {
    setValues((previous) => ({
      ...previous,
      "brand.primaryColor": template.primaryColor,
      "brand.accentColor": template.accentColor,
      "brand.fontFamily": template.fontFamily,
      "brand.headingFont": template.headingFont,
      "brand.backgroundColor": template.backgroundColor,
      "brand.cardColor": template.cardColor,
      "brand.sidebarColor": template.sidebarColor,
      "brand.radius": template.radius,
    }));
    setBrand({
      ...getBrand(),
      primaryHsl: hexToHslTriple(template.primaryColor),
      primaryHex: template.primaryColor,
      accentHsl: hexToHslTriple(template.accentColor),
      fontFamily: template.fontFamily,
      headingFont: template.headingFont,
      backgroundHex: template.backgroundColor,
      cardHex: template.cardColor,
      sidebarHex: template.sidebarColor,
      radius: template.radius,
    });
    toast({ title: `${template.name} applied`, description: "Previewing now. Save changes to use it for everyone." });
  }

  function updateBrandColor(key: "brand.primaryColor" | "brand.accentColor" | "brand.backgroundColor" | "brand.cardColor" | "brand.sidebarColor", value: string) {
    const normalized = value.trim();
    setValue(key, normalized);
    if (!isHexColor(normalized)) return;
    setBrand({
      ...getBrand(),
      ...(key === "brand.primaryColor" ? { primaryHsl: hexToHslTriple(normalized), primaryHex: normalized } : {}),
      ...(key === "brand.accentColor" ? { accentHsl: hexToHslTriple(normalized) } : {}),
      ...(key === "brand.backgroundColor" ? { backgroundHex: normalized } : {}),
      ...(key === "brand.cardColor" ? { cardHex: normalized } : {}),
      ...(key === "brand.sidebarColor" ? { sidebarHex: normalized } : {}),
    });
  }

  function updateBrandFont(key: "brand.fontFamily" | "brand.headingFont", value: string) {
    setValue(key, value);
    setBrand({ ...getBrand(), ...(key === "brand.fontFamily" ? { fontFamily: value } : { headingFont: value }) });
  }

  function updateRadius(radius: string) {
    setValue("brand.radius", radius);
    setBrand({ ...getBrand(), radius });
  }

  return (
    <div>
      <PageHeader
        title="Settings & Branding"
        description="White-label branding, domain, notification preferences, sidebar menus, teacher payout rates, leave policy and integrations — stored in the database."
        actions={
          HEADER_SAVE_TABS.has(activeTab) ? (
            <Button onClick={saveAll} disabled={saving || (activeTab === "branding" && brandingLocked)}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : saved ? <CheckCircle2 className="h-4 w-4" /> : <Save className="h-4 w-4" />}
              {saving ? "Saving…" : saved ? "Saved!" : "Save Changes"}
            </Button>
          ) : (
            <p className="text-xs text-muted-foreground">Changes here save automatically.</p>
          )
        }
      />

      {error && <InlineAlert variant="error" className="mb-4">{error}</InlineAlert>}

      <Tabs value={activeTab} onValueChange={changeTab} orientation="vertical" className="lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-start lg:gap-8">
        <div className="mb-5 grid gap-1.5 lg:hidden">
          <Label htmlFor="settings-section">Section</Label>
          <Select value={activeTab} onValueChange={changeTab}>
            <SelectTrigger id="settings-section">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SETTINGS_GROUPS.map((group) => (
                <SelectGroup key={group.label}>
                  <SelectLabel>{group.label}</SelectLabel>
                  {group.sections.map((section) => (
                    <SelectItem key={section.id} value={section.id}>{section.label}</SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="hidden lg:sticky lg:top-20 lg:block">
          <TabsList aria-label="Settings sections" className="flex h-auto w-full flex-col items-stretch gap-0.5 border-0 bg-transparent p-0">
            {SETTINGS_GROUPS.map((group, index) => (
              <Fragment key={group.label}>
                <span aria-hidden className={cn("px-3 pb-1 text-xs font-medium text-muted-foreground", index > 0 && "mt-4")}>{group.label}</span>
                {group.sections.map(({ id, label, icon: Icon }) => (
                  <TabsTrigger key={id} value={id} className="justify-start gap-2.5 py-2 hover:bg-accent hover:text-foreground data-[state=active]:bg-accent data-[state=active]:shadow-none">
                    <Icon aria-hidden className="h-4 w-4 shrink-0" /> {label}
                  </TabsTrigger>
                ))}
              </Fragment>
            ))}
          </TabsList>
        </div>

        <div className="min-w-0 [&>[role=tabpanel]]:mt-0">
        {SECTION_NOTES[activeTab] && <InlineAlert variant="warning" className="mb-4">{SECTION_NOTES[activeTab]}</InlineAlert>}

        <TabsContent value="security">
          <SecuritySettings />
        </TabsContent>

        <TabsContent value="appearance">
          <Card>
            <CardHeader>
              <CardTitle>Sidebar style</CardTitle>
              <CardDescription>
                Pick the navigation design you prefer. This is a personal preference for this device and browser only, so it doesn't change
                what other users see. It applies immediately.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <SidebarStyleOptions />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="general">
          <Card>
            <CardHeader>
              <CardTitle>Organization Details</CardTitle>
              <CardDescription>Basic information about your academy.</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="org-name">Academy name</Label>
                <Input placeholder="Enter academy name" id="org-name" value={values["org.name"]} onChange={(e) => setValue("org.name", e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="org-domain">Custom domain</Label>
                <div className="relative">
                  <Globe2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input placeholder="Enter custom domain" id="org-domain" value={values["org.domain"]} onChange={(e) => setValue("org.domain", e.target.value)} className="pl-9" />
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="org-email">Support email</Label>
                <Input placeholder="Enter support email" id="org-email" value={values["org.supportEmail"]} onChange={(e) => setValue("org.supportEmail", e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="org-phone">Support phone</Label>
                <Input placeholder="Enter support phone" id="org-phone" value={values["org.supportPhone"]} onChange={(e) => setValue("org.supportPhone", e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="org-timezone">Timezone</Label>
                <Input placeholder="Enter timezone" id="org-timezone" value={values["org.timezone"]} onChange={(e) => setValue("org.timezone", e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="org-currency">Currency</Label>
                <Select value={normalizeCurrency(values[ACADEMY_CURRENCY_KEY])} onValueChange={(v) => setValue(ACADEMY_CURRENCY_KEY, v)}>
                  <SelectTrigger id="org-currency">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ACADEMY_CURRENCIES.map((c) => (
                      <SelectItem key={c.code} value={c.code}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Fees, invoices, payouts and reports all use this. It applies to new invoices only; invoices already issued keep their own currency. Course and package prices are not converted: they keep the same numbers, so re-enter them after switching. Make sure your payment gateway accepts the currency first.
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="mt-6">
            <CardHeader>
              <CardTitle>Invoice Details</CardTitle>
              <CardDescription>Bank, GST and signatory details printed on every generated invoice PDF.</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="invoice-account-number">Account number</Label>
                <Input placeholder="Enter account number"
                  id="invoice-account-number"
                  value={values["invoice.accountNumber"]}
                  onChange={(e) => setValue("invoice.accountNumber", e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="invoice-ifsc">IFSC code</Label>
                <Input placeholder="Enter IFSC code" id="invoice-ifsc" value={values["invoice.ifscCode"]} onChange={(e) => setValue("invoice.ifscCode", e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="invoice-branch">Branch name</Label>
                <Input placeholder="Enter branch name"
                  id="invoice-branch"
                  value={values["invoice.branchName"]}
                  onChange={(e) => setValue("invoice.branchName", e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="invoice-gst">GST number</Label>
                <Input placeholder="Enter GST number" id="invoice-gst" value={values["invoice.gstNumber"]} onChange={(e) => setValue("invoice.gstNumber", e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="invoice-account-name">Account name</Label>
                <Input placeholder="Enter account name"
                  id="invoice-account-name"
                  value={values["invoice.accountName"]}
                  onChange={(e) => setValue("invoice.accountName", e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="invoice-contact-email">Contact email (shown on invoice)</Label>
                <Input placeholder="Enter contact email"
                  id="invoice-contact-email"
                  value={values["invoice.contactEmail"]}
                  onChange={(e) => setValue("invoice.contactEmail", e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="invoice-signatory-name">Signatory name</Label>
                <Input placeholder="Enter signatory name"
                  id="invoice-signatory-name"
                  value={values["invoice.signatoryName"]}
                  onChange={(e) => setValue("invoice.signatoryName", e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="invoice-signatory-title">Signatory title</Label>
                <Input placeholder="Enter signatory title"
                  id="invoice-signatory-title"
                  value={values["invoice.signatoryTitle"]}
                  onChange={(e) => setValue("invoice.signatoryTitle", e.target.value)}
                />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="branding">
          <Card>
            <CardHeader>
              <CardTitle>Logo & Colors</CardTitle>
              <CardDescription>
                {apiEnabled()
                  ? "Customize how the platform looks across every portal. Saved to the database and applied everywhere, including the login screen."
                  : "Customize how the platform looks across every portal. Demo mode: changes apply to this session only."}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-6">
              {brandingLocked && (
                <InlineAlert variant="info">
                  Your own logo, name and colours are part of the paid plans. Your {planStatus?.planName} plan uses the standard look.{" "}
                  <Link to="/admin/subscription" className="font-semibold underline underline-offset-4">See plans</Link>
                </InlineAlert>
              )}
              <fieldset disabled={brandingLocked} aria-label="Brand customization controls" className="contents">
              <div>
                <div className="mb-3">
                  <p className="text-sm font-semibold">Quick-start templates</p>
                  <p className="text-xs text-muted-foreground">Switch the complete color and font style in one click, then customize any detail below.</p>
                </div>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  {BRAND_TEMPLATES.map((template) => (
                    <button
                      key={template.id}
                      type="button"
                      onClick={() => applyTemplate(template)}
                      aria-pressed={selectedTemplate === template.id}
                      className={cn(
                        "group rounded-xl border p-3 text-left transition hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        selectedTemplate === template.id && "border-primary bg-primary/5 ring-1 ring-primary/30",
                      )}
                    >
                      <span className="mb-2 flex h-9 overflow-hidden rounded-lg border">
                        <span className="flex-1" style={{ backgroundColor: template.primaryColor }} />
                        <span className="w-1/3" style={{ backgroundColor: template.accentColor }} />
                      </span>
                      <span className="flex items-center justify-between gap-1 text-xs font-semibold">
                        {template.name}
                        {selectedTemplate === template.id && <CheckCircle2 className="h-3.5 w-3.5 text-primary" />}
                      </span>
                      <span className="mt-0.5 block text-[10px] text-muted-foreground">{template.description}</span>
                    </button>
                  ))}
                </div>
              </div>

              <Separator />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="brand-name">Brand name</Label>
                  <Input placeholder="Enter brand name" id="brand-name" value={values["brand.name"]} onChange={(e) => setValue("brand.name", e.target.value)} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="brand-logo">Logo URL</Label>
                  <Input
                    id="brand-logo"
                    placeholder="https://cdn.example.com/logo.png (empty = built-in mark)"
                    value={values["brand.logoUrl"]}
                    onChange={(e) => setValue("brand.logoUrl", e.target.value)}
                  />
                </div>
              </div>

              <div className="grid gap-4">
                <div className="grid gap-1.5"><Label htmlFor="brand-dark-logo">Logo for dark backgrounds</Label><Input id="brand-dark-logo" placeholder="Optional light/white logo URL" value={values["brand.darkLogoUrl"]} onChange={(e) => setValue("brand.darkLogoUrl", e.target.value)} /></div>
              </div>

              <LogoField
                logoUrl={values["brand.logoUrl"]}
                disabled={!apiEnabled()}
                onUpload={async (file) => {
                  const { logoUrl } = await tenantLogo.upload(file);
                  setValue("brand.logoUrl", logoUrl);
                  const nextBrand = { ...getBrand(), logoUrl };
                  savedBrandRef.current = nextBrand;
                  setBrand(nextBrand);
                }}
                onRemove={async () => {
                  await tenantLogo.remove();
                  setValue("brand.logoUrl", "");
                  const nextBrand = { ...getBrand(), logoUrl: undefined };
                  savedBrandRef.current = nextBrand;
                  setBrand(nextBrand);
                }}
              />

              <Separator />

              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                <div>
                  <Label htmlFor="brand-primary-color">Primary brand color</Label>
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      id="brand-primary-color"
                      type="color"
                      value={isHexColor(brandColor) ? brandColor : "#1E3A5F"}
                      onChange={(e) => updateBrandColor("brand.primaryColor", e.target.value)}
                      className="h-10 w-14 cursor-pointer rounded-lg border border-input bg-background"
                    />
                    <Input
                      value={brandColor}
                      onChange={(e) => updateBrandColor("brand.primaryColor", e.target.value)}
                      className="w-32 font-mono text-sm"
                    />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        onClick={() => updateBrandColor("brand.primaryColor", hex)}
                        className={cn(
                          "h-7 w-7 rounded-full border-2 transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                          brandColor === hex ? "border-foreground" : "border-transparent"
                        )}
                        style={{ backgroundColor: hex }}
                        aria-label={`Use ${hex} as brand color`}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <Label htmlFor="brand-accent-color">Accent color</Label>
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      id="brand-accent-color"
                      type="color"
                      value={isHexColor(accentColor) ? accentColor : "#E63329"}
                      onChange={(e) => updateBrandColor("brand.accentColor", e.target.value)}
                      className="h-10 w-14 cursor-pointer rounded-lg border border-input bg-background"
                    />
                    <Input
                      value={accentColor}
                      onChange={(e) => updateBrandColor("brand.accentColor", e.target.value)}
                      className="w-32 font-mono text-sm"
                    />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {CHART_PALETTE.map((hex) => (
                      <button
                        key={hex}
                        onClick={() => updateBrandColor("brand.accentColor", hex)}
                        className={cn(
                          "h-7 w-7 rounded-full border-2 transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                          accentColor === hex ? "border-foreground" : "border-transparent"
                        )}
                        style={{ backgroundColor: hex }}
                        aria-label={`Use ${hex} as accent color`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <Separator />

              <div>
                <div className="mb-4">
                  <p className="text-sm font-semibold">Surfaces & shape</p>
                  <p className="text-xs text-muted-foreground">Customize the workspace canvas, cards, navigation and component roundness. Surface colors apply to light mode; dark mode remains contrast-safe.</p>
                </div>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                  {SURFACE_COLORS.map((field) => {
                    const value = values[field.key];
                    return (
                      <div key={field.key}>
                        <Label htmlFor={field.key}>{field.label}</Label>
                        <div className="mt-2 flex items-center gap-2">
                          <input
                            id={field.key}
                            type="color"
                            value={isHexColor(value) ? value : "#FFFFFF"}
                            onChange={(event) => updateBrandColor(field.key, event.target.value)}
                            className="h-10 w-14 cursor-pointer rounded-lg border border-input bg-background"
                          />
                          <Input
                            value={value}
                            maxLength={7}
                            aria-invalid={!isHexColor(value)}
                            onChange={(event) => updateBrandColor(field.key, event.target.value)}
                            className={cn("w-32 font-mono text-sm", !isHexColor(value) && "border-destructive")}
                          />
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">{field.hint}</p>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-5">
                  <Label>Corner style</Label>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
                    {CORNER_STYLES.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => updateRadius(option.value)}
                        aria-pressed={values["brand.radius"] === option.value}
                        className={cn(
                          "flex h-12 items-center justify-center border bg-card text-xs font-semibold transition hover:border-primary/50",
                          values["brand.radius"] === option.value && "border-primary bg-primary/5 text-primary ring-1 ring-primary/30",
                        )}
                        style={{ borderRadius: option.value }}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <Separator />

              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                <FontField id="brand-font" label="Body font" value={values["brand.fontFamily"] || "DM Sans"} sample="The quick brown fox jumps over the lazy dog" onChange={(f) => updateBrandFont("brand.fontFamily", f)} />
                <FontField id="brand-heading-font" label="Heading font" value={values["brand.headingFont"] || "Plus Jakarta Sans"} sample="Welcome back to class" onChange={(f) => updateBrandFont("brand.headingFont", f)} />
              </div>

              <div className="border border-border p-4" style={{ backgroundColor: values["brand.cardColor"], borderRadius: values["brand.radius"] }}>
                <p className="mb-3 text-xs font-medium text-muted-foreground">Live Preview</p>
                <div className="flex items-center gap-3">
                  <span className="rounded-lg px-4 py-2 text-sm font-semibold text-white" style={{ backgroundColor: brandColor }}>
                    Primary Button
                  </span>
                  <span className="rounded-full px-3 py-1 text-xs font-semibold" style={{ backgroundColor: `${accentColor}1A`, color: accentColor }}>
                    Accent Badge
                  </span>
                </div>
              </div>
              </fieldset>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="notifications">
          <Card>
            <CardHeader>
              <CardTitle>Notification Preferences</CardTitle>
              <CardDescription>Control which system events trigger admin notifications.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-1">
              {NOTIFICATION_ROWS.map((item, i) => (
                <div key={item.key}>
                  {i > 0 && <Separator className="my-1" />}
                  <div className="flex items-center justify-between gap-4 py-3">
                    <div>
                      <p className="text-sm font-semibold text-foreground">{item.label}</p>
                      <p className="text-xs text-muted-foreground">{item.description}</p>
                    </div>
                    <Switch aria-label={item.label}
                      checked={values[item.key] === "true"}
                      onCheckedChange={(checked) => setValue(item.key, checked ? "true" : "false")}
                    />
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="mt-6">
            <CardHeader>
              <CardTitle>Fee Collection Timing</CardTitle>
              <CardDescription>
                These used to be fixed in code. Controls when a payment reminder goes out and how
                long an account can stay overdue before access is automatically suspended.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="billing-reminder-days">Payment reminder lead time (days)</Label>
                <Input placeholder="Enter payment reminder lead time"
                  id="billing-reminder-days"
                  type="number"
                  min={0}
                  value={values["billing.reminderDaysBeforeDue"]}
                  onChange={(e) => setValue("billing.reminderDaysBeforeDue", e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  A reminder email goes out once an invoice is within this many days of its due date (and daily while overdue).
                </p>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="billing-suspension-grace">Suspension grace period (days)</Label>
                <Input placeholder="Enter suspension grace period"
                  id="billing-suspension-grace"
                  type="number"
                  min={0}
                  value={values["billing.suspensionGraceDays"]}
                  onChange={(e) => setValue("billing.suspensionGraceDays", e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  How many days an invoice can stay overdue before the parent's account is automatically suspended. 0 = suspend as soon as it's overdue.
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="mt-6">
            <CardHeader>
              <CardTitle>Admission &amp; Class Policies</CardTitle>
              <CardDescription>
                The Terms &amp; Conditions parents must accept before every payment, and how close to a class parents can still
                cancel it online.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4">
              <div className="grid gap-1.5">
                <Label htmlFor="admission-terms-url">Terms &amp; Conditions link</Label>
                <Input
                  id="admission-terms-url"
                  type="url"
                  placeholder="https://…"
                  value={values["admission.termsUrl"]}
                  onChange={(e) => setValue("admission.termsUrl", e.target.value)}
                />
                <p className="text-xs text-muted-foreground">Shown as a link next to the "I accept" checkbox on every payment screen.</p>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="admission-terms-text">Terms &amp; Conditions text (optional)</Label>
                <Textarea
                  id="admission-terms-text"
                  rows={5}
                  maxLength={2000}
                  value={values["admission.termsText"]}
                  onChange={(e) => setValue("admission.termsText", e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Optional short summary shown on the payment screen (up to 2000 characters). The full Terms &amp; Conditions are always linked from the payment screen at /terms.
                </p>
              </div>
              <div className="grid gap-1.5 sm:max-w-xs">
                <Label htmlFor="parent-cancel-cutoff">Class cancellation cut-off (minutes before class)</Label>
                <Input placeholder="Enter class cancellation cut-off"
                  id="parent-cancel-cutoff"
                  type="number"
                  min={0}
                  value={values["parent.cancelCutoffMinutes"]}
                  onChange={(e) => setValue("parent.cancelCutoffMinutes", e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Parents can cancel or apply for leave until this many minutes before the class starts (60 = a 4:00 PM class can be
                  cancelled until 3:00 PM). After that the option is disabled.
                </p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="menus">
          <MenuManager />
        </TabsContent>

        <TabsContent value="payroll" className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Attendance &amp; No-Show Thresholds</CardTitle>
              <CardDescription>
                Any class that runs shorter than its scheduled duration is sent to Payout Approvals for an
                Admin / Management decision before its payout can be finalized.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="payroll-noshow-grace">No-show detection grace period (minutes)</Label>
                <Input placeholder="Enter no-show detection grace period"
                  id="payroll-noshow-grace"
                  type="number"
                  min={1}
                  value={values["payroll.noShowGraceMinutes"]}
                  onChange={(e) => setValue("payroll.noShowGraceMinutes", e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  How long after a session's scheduled start with no student joined before it's auto-marked. A teacher no-show is only marked at midnight (India time) on the day of the class.
                </p>
              </div>
            </CardContent>
          </Card>
          <PayoutRatesManager />
        </TabsContent>

        <TabsContent value="leave" className="flex flex-col gap-6">
          <LeaveAllowanceManager />
        </TabsContent>

        <TabsContent value="widgets">
          <Card>
            <CardHeader>
              <CardTitle>Floating Notes Widget</CardTitle>
              <CardDescription>
                Choose which portals show the personal floating notes bubble. Each signed-in user's notes are private
                to them — this only controls whether the widget appears at all.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-1">
              {PORTALS.map((portal, i) => {
                const enabledPortals = parsePortalList(values[WIDGET_NOTES_KEY]);
                const checked = enabledPortals.includes(portal);
                return (
                  <div key={portal}>
                    {i > 0 && <Separator className="my-1" />}
                    <div className="flex items-center justify-between gap-4 py-3">
                      <p className="text-sm font-semibold text-foreground">{portal[0].toUpperCase() + portal.slice(1)}</p>
                      <Switch aria-label={`${portal[0].toUpperCase() + portal.slice(1)} portal`}
                        checked={checked}
                        onCheckedChange={(next) => {
                          const nextList = next ? [...enabledPortals, portal] : enabledPortals.filter((p) => p !== portal);
                          setValue(WIDGET_NOTES_KEY, JSON.stringify(nextList));
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <Card className="mt-6">
            <CardHeader>
              <CardTitle>Ask a Doubt Chatbot Widget</CardTitle>
              <CardDescription>
                Choose which portals show the "Ask a Doubt" chatbot bubble. It answers common questions from the FAQ
                knowledge base (managed under Insights → Doubt Chatbot) and forwards anything it can't answer to a
                teacher — this only controls whether the widget appears at all.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-1">
              {PORTALS.map((portal, i) => {
                const enabledPortals = parsePortalList(values[WIDGET_CHATBOT_KEY]);
                const checked = enabledPortals.includes(portal);
                return (
                  <div key={portal}>
                    {i > 0 && <Separator className="my-1" />}
                    <div className="flex items-center justify-between gap-4 py-3">
                      <p className="text-sm font-semibold text-foreground">{portal[0].toUpperCase() + portal.slice(1)}</p>
                      <Switch aria-label={`${portal[0].toUpperCase() + portal.slice(1)} portal`}
                        checked={checked}
                        onCheckedChange={(next) => {
                          const nextList = next ? [...enabledPortals, portal] : enabledPortals.filter((p) => p !== portal);
                          setValue(WIDGET_CHATBOT_KEY, JSON.stringify(nextList));
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}

/** DB-backed sidebar menu manager: per-portal item list with add/edit/delete. */
function MenuManager() {
  const { toast } = useToast();
  const [portal, setPortal] = useState<string>("admin");
  const [items, setItems] = useState<ApiMenuItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<SaveMenuItemRequest | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ApiMenuItem | null>(null);
  const [dependencyTarget, setDependencyTarget] = useState<{ item: ApiMenuItem; related: ApiMenuItem[] } | null>(null);
  const [bulkSection, setBulkSection] = useState<string>("__all");
  const [copySource, setCopySource] = useState<string>("teacher");
  const [menuSearch, setMenuSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sectionFilter, setSectionFilter] = useState("all");
  const [moduleFilter, setModuleFilter] = useState("all");
  const formRef = useRef<HTMLDivElement>(null);

  const filteredItems = useMemo(() => {
    const query = menuSearch.trim().toLowerCase();
    return items.filter((item) =>
      (!query || item.label.toLowerCase().includes(query) || item.path.toLowerCase().includes(query))
      && (statusFilter === "all" || (statusFilter === "enabled" ? item.isActive : !item.isActive))
      && (sectionFilter === "all" || (sectionFilter === "none" ? !item.section : item.section === sectionFilter))
      && (moduleFilter === "all" || (moduleFilter === "none" ? !item.requiredModule : item.requiredModule === moduleFilter)));
  }, [items, menuSearch, statusFilter, sectionFilter, moduleFilter]);

  const iconNames = useMemo(() => Object.keys(MENU_ICONS).sort(), []);
  // The real, current module catalog (built-in + any Admin-defined custom ones) — a menu
  // item's gate isn't limited to the 12 built-ins any more.
  const { data: modules } = useApiData(
    () => listPermissionModules().then((list) => list.map((m) => ({ value: m.key, label: m.label }))),
    [...DEMO_PERMISSION_MODULES]
  );

  // Same reasoning as IntegrationsManager: the form renders above the (possibly long,
  // multi-section) item list, so editing an item further down opens a form the user
  // can't see without manually scrolling back up themselves.
  useEffect(() => {
    if (form) {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [form]);

  async function reload(nextPortal = portal) {
    if (!apiEnabled()) return;
    try {
      setItems(await listMenuItems(nextPortal));
      setError(null);
    } catch (err) {
      setError(userMessage(err, "Could not load menu items."));
    }
  }

  useEffect(() => {
    void reload(portal);
    if (copySource === portal) setCopySource(MENU_PORTALS.find((entry) => entry !== portal) ?? "admin");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portal]);

  function startAdd() {
    const maxSection = items.reduce((max, i) => Math.max(max, i.sectionOrder), 0);
    setEditingId(null);
    setForm({ ...EMPTY_MENU_FORM, portal, sectionOrder: maxSection });
  }

  function startEdit(item: ApiMenuItem) {
    setEditingId(item.id);
    setForm({
      portal: item.portal,
      section: item.section,
      sectionOrder: item.sectionOrder,
      label: item.label,
      path: item.path,
      icon: item.icon,
      sortOrder: item.sortOrder,
      isActive: item.configuredIsActive,
      activeFromUtc: item.activeFromUtc,
      activeUntilUtc: item.activeUntilUtc,
      disabledMessage: item.disabledMessage,
      requiredModule: item.requiredModule,
    });
  }

  async function submitForm() {
    if (!form) return;
    setBusy(true);
    try {
      if (editingId) await updateMenuItem(editingId, form);
      else await createMenuItem(form);
      setForm(null);
      setEditingId(null);
      await reload();
      toast({ variant: "success", title: editingId ? "Menu item updated" : "Menu item created" });
    } catch (err) {
      const message = userMessage(err, "Could not save the menu item.");
      setError(message);
      toast({ variant: "error", title: "Couldn't save menu item", description: message });
    } finally {
      setBusy(false);
    }
  }

  async function remove(item: ApiMenuItem) {
    setBusy(true);
    try {
      await deleteMenuItem(item.id);
      await reload();
      toast({ variant: "success", title: `"${item.label}" removed` });
    } catch (err) {
      const message = userMessage(err, "Could not delete the menu item.");
      setError(message);
      toast({ variant: "error", title: "Couldn't delete menu item", description: message });
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(item: ApiMenuItem, related: ApiMenuItem[] = [item]) {
    setBusy(true);
    try {
      await updateMenuAccess(related.map((entry) => ({
        id: entry.id,
        isActive: !item.configuredIsActive,
        activeFromUtc: entry.activeFromUtc,
        activeUntilUtc: entry.activeUntilUtc,
      })));
      await reload();
      toast({ variant: "success", title: `${related.length > 1 ? `${related.length} related features` : item.label} ${item.configuredIsActive ? "disabled" : "enabled"}`, description: `This change applies academy-wide to everyone using the ${item.portal} portal.` });
    } catch (err) {
      setError(userMessage(err, "Could not update the menu item."));
    } finally {
      setBusy(false);
    }
  }

  async function applyBulk(entries: ApiMenuItem[], isActive: boolean, message: string) {
    const affectedModules = new Set(entries.map((entry) => entry.requiredModule).filter(Boolean));
    const affected = items.filter((entry) => entries.some((selected) => selected.id === entry.id)
      || (entry.requiredModule != null && affectedModules.has(entry.requiredModule)));
    const changeable = affected.filter((entry) =>
      entry.configuredIsActive !== isActive
      && !isRecoveryMenuItem(entry));
    if (changeable.length === 0) {
      toast({ title: "No changes needed", description: message });
      return;
    }
    setBusy(true);
    try {
      await updateMenuAccess(changeable.map((entry) => ({
        id: entry.id,
        isActive,
        activeFromUtc: isActive ? null : entry.activeFromUtc,
        activeUntilUtc: isActive ? null : entry.activeUntilUtc,
      })));
      await reload();
      toast({ variant: "success", title: `${changeable.length} features updated`, description: message });
    } catch (err) {
      const message = userMessage(err, "Could not update the selected features.");
      setError(message);
      toast({ variant: "error", title: "Bulk update failed", description: message });
    } finally {
      setBusy(false);
    }
  }

  async function copyPortalConfiguration() {
    setBusy(true);
    try {
      const source = await listMenuItems(copySource);
      const stateBySuffix = new Map(source.map((entry) => [entry.path.replace(/^\/[^/]+/, ""), entry.configuredIsActive]));
      const matched = items.filter((entry) => stateBySuffix.has(entry.path.replace(/^\/[^/]+/, "")));
      await updateMenuAccess(matched.map((entry) => ({
        id: entry.id,
        isActive: stateBySuffix.get(entry.path.replace(/^\/[^/]+/, ""))!,
        activeFromUtc: null,
        activeUntilUtc: null,
      })));
      await reload();
      toast({ variant: "success", title: "Portal configuration copied", description: `${matched.length} matching feature paths were copied from ${copySource} to ${portal}.` });
    } catch (err) {
      const message = userMessage(err, "Could not copy the portal configuration.");
      setError(message);
      toast({ variant: "error", title: "Copy failed", description: message });
    } finally {
      setBusy(false);
    }
  }

  if (!apiEnabled()) {
    return (
      <EmptyState
        icon={ListTree}
        title="Demo mode"
        description="Menus are maintained in the database. Connect the API (VITE_API_BASE_URL) to manage them; demo mode uses the built-in navigation."
      />
    );
  }

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle>Academy Feature Access</CardTitle>
          <CardDescription>Enable or disable features for everyone in each academy portal. Disabled features disappear from navigation and cannot be opened from a direct link.</CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Select value={portal} onValueChange={setPortal}>
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MENU_PORTALS.map((p) => (
                <SelectItem key={p} value={p}>
                  {p[0].toUpperCase() + p.slice(1)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button size="sm" onClick={startAdd}>
            <Plus className="h-3.5 w-3.5" /> Add Item
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {error && <InlineAlert variant="warning" className="mb-3">{error}</InlineAlert>}

        <div className="mb-4 grid gap-3 rounded-xl border border-border bg-muted/20 p-3 lg:grid-cols-2">
          <div className="flex flex-wrap items-center gap-2">
            <Select value={bulkSection} onValueChange={setBulkSection}>
              <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__all">Entire portal</SelectItem>
                {[...new Set(items.map((item) => item.section).filter(Boolean))].map((section) => <SelectItem key={section!} value={section!}>{section}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void applyBulk(items.filter((item) => bulkSection === "__all" || item.section === bulkSection), true, `${bulkSection === "__all" ? "Portal" : bulkSection} features enabled.`)}>Enable</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void applyBulk(items.filter((item) => bulkSection === "__all" || item.section === bulkSection), false, `${bulkSection === "__all" ? "Portal" : bulkSection} features disabled.`)}>Disable</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void applyBulk(items, true, "Recommended academy defaults restored.")}>Restore defaults</Button>
          </div>
          <div className="flex flex-wrap items-center justify-start gap-2 lg:justify-end">
            <span className="text-xs text-muted-foreground">Copy matching paths from</span>
            <Select value={copySource} onValueChange={setCopySource}>
              <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
              <SelectContent>{MENU_PORTALS.filter((entry) => entry !== portal).map((entry) => <SelectItem key={entry} value={entry}>{entry[0].toUpperCase() + entry.slice(1)}</SelectItem>)}</SelectContent>
            </Select>
            <Button size="sm" variant="outline" disabled={busy || copySource === portal} onClick={() => void copyPortalConfiguration()}>Copy</Button>
          </div>
        </div>

        <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Input aria-label="Search academy features" value={menuSearch} onChange={(event) => setMenuSearch(event.target.value)} placeholder="Search label or path…" />
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="enabled">Currently enabled</SelectItem><SelectItem value="disabled">Disabled or scheduled</SelectItem></SelectContent>
          </Select>
          <Select value={sectionFilter} onValueChange={setSectionFilter}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">All sections</SelectItem><SelectItem value="none">No section</SelectItem>{[...new Set(items.map((item) => item.section).filter(Boolean))].map((section) => <SelectItem key={section!} value={section!}>{section}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={moduleFilter} onValueChange={setModuleFilter}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">All modules</SelectItem><SelectItem value="none">No module</SelectItem>{modules.map((module) => <SelectItem key={module.value} value={module.value}>{module.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>

        {form && (
          <div ref={formRef} className="mb-4 grid grid-cols-1 gap-3 rounded-xl border border-border bg-muted/20 p-4 sm:grid-cols-2 lg:grid-cols-4 scroll-mt-4">
            <div className="grid gap-1.5">
              <Label htmlFor="menu-item-label">Label</Label>
              <Input id="menu-item-label" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="e.g. Courses" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="menu-item-path">Path</Label>
              <Input id="menu-item-path" value={form.path} onChange={(e) => setForm({ ...form, path: e.target.value })} placeholder={`/${portal}/…`} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="menu-item-section">Section</Label>
              <Input
                id="menu-item-section"
                value={form.section ?? ""}
                onChange={(e) => setForm({ ...form, section: e.target.value || null })}
                placeholder="Empty = top block"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="menu-required-module-select">Required module</Label>
              <Select
                value={form.requiredModule ?? "__none"}
                onValueChange={(v) =>
                  setForm({ ...form, requiredModule: v === "__none" ? null : (v as SaveMenuItemRequest["requiredModule"]) })
                }
              >
                <SelectTrigger id="menu-required-module-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none">Unassigned — visible to everyone</SelectItem>
                  {modules.map((m) => (
                    <SelectItem key={m.value} value={m.value}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="menu-icon-select">Icon</Label>
              <Select value={form.icon} onValueChange={(icon) => setForm({ ...form, icon })}>
                <SelectTrigger id="menu-icon-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="max-h-64">
                  {iconNames.map((name) => (
                    <SelectItem key={name} value={name}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="menu-item-section-order">Section order</Label>
              <Input
                id="menu-item-section-order"
                type="number"
                value={form.sectionOrder}
                onChange={(e) => setForm({ ...form, sectionOrder: Number(e.target.value) })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="menu-item-sort-order">Item order</Label>
              <Input id="menu-item-sort-order" type="number" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })} />
            </div>
            <div className="flex items-end gap-2 pb-1">
              <Switch aria-label="Active" checked={form.isActive} onCheckedChange={(isActive) => setForm({ ...form, isActive })} />
              <span className="text-sm text-muted-foreground">Active</span>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="menu-active-from">Activate from</Label>
              <Input id="menu-active-from" type="datetime-local" value={form.activeFromUtc ? new Date(new Date(form.activeFromUtc).getTime() - new Date(form.activeFromUtc).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : ""} onChange={(e) => setForm({ ...form, activeFromUtc: e.target.value ? new Date(e.target.value).toISOString() : null })} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="menu-active-until">Deactivate after</Label>
              <Input id="menu-active-until" type="datetime-local" value={form.activeUntilUtc ? new Date(new Date(form.activeUntilUtc).getTime() - new Date(form.activeUntilUtc).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : ""} onChange={(e) => setForm({ ...form, activeUntilUtc: e.target.value ? new Date(e.target.value).toISOString() : null })} />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="menu-disabled-message">Message shown while disabled</Label>
              <Input id="menu-disabled-message" maxLength={300} value={form.disabledMessage ?? ""} onChange={(e) => setForm({ ...form, disabledMessage: e.target.value || null })} placeholder="Contact your academy administrator for access." />
            </div>
            <div className="flex items-end justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setForm(null);
                  setEditingId(null);
                }}
              >
                Cancel
              </Button>
              <Button size="sm" onClick={submitForm} disabled={busy}>
                {editingId ? "Update Item" : "Add Item"}
              </Button>
            </div>
          </div>
        )}

        <div className="overflow-x-auto rounded-xl border border-border">
          <Table className="min-w-[720px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Section</TableHead>
                <TableHead>Label</TableHead>
                <TableHead>Path</TableHead>
                <TableHead>Required Module</TableHead>
                <TableHead className="text-center">Order</TableHead>
                <TableHead className="text-center">Academy access</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredItems.map((item) => {
                const Icon = resolveMenuIcon(item.icon);
                const isRecoveryControl = isRecoveryMenuItem(item);
                return (
                  <TableRow key={item.id} className={cn(!item.isActive && "opacity-50")}>
                    <TableCell className="text-xs font-medium text-muted-foreground">{item.section ?? "—"}</TableCell>
                    <TableCell>
                      <span className="flex items-center gap-2 font-medium text-foreground">
                        <Icon className="h-4 w-4 text-muted-foreground" />
                        {item.label}
                      </span>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{item.path}</TableCell>
                    <TableCell>
                      {item.requiredModule ? (
                        <Badge variant="secondary">
                          {modules.find((m) => m.value === item.requiredModule)?.label ?? item.requiredModule}
                        </Badge>
                      ) : (
                        <Badge variant="muted">Unassigned — everyone</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-center text-xs text-muted-foreground">
                      {item.sectionOrder}.{item.sortOrder}
                    </TableCell>
                    <TableCell className="text-center">
                      <div className="flex flex-col items-center gap-1">
                        <Switch
                          aria-label={`${item.label} enabled for the academy`}
                          checked={item.configuredIsActive}
                          onCheckedChange={() => {
                            const related = item.configuredIsActive && item.requiredModule
                              ? items.filter((candidate) => candidate.configuredIsActive && candidate.requiredModule === item.requiredModule)
                              : [item];
                            if (related.length > 1) setDependencyTarget({ item, related });
                            else void toggleActive(item);
                          }}
                          disabled={busy || isRecoveryControl}
                        />
                        {isRecoveryControl && <span className="text-[10px] font-medium text-muted-foreground">Required</span>}
                        {!isRecoveryControl && item.configuredIsActive && !item.isActive && <span className="text-[10px] font-medium text-amber-600">Scheduled</span>}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" onClick={() => startEdit(item)} aria-label={`Edit ${item.label}`}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(item)} disabled={busy} aria-label={`Delete ${item.label}`}>
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
              {filteredItems.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="px-4 py-8 text-center text-sm text-muted-foreground">
                    {items.length === 0 ? "No menu items configured for this portal yet." : "No features match the current filters."}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Changes apply to the entire academy. Portal dashboards and Admin Settings remain enabled as required recovery paths.
        </p>
      </CardContent>
      <ConfirmDialog
        open={!!dependencyTarget}
        onOpenChange={(open) => !open && setDependencyTarget(null)}
        title={`Disable ${dependencyTarget?.related.length ?? 0} related features?`}
        description={dependencyTarget ? `These features share the ${dependencyTarget.item.requiredModule} permission module and must be disabled together: ${dependencyTarget.related.map((item) => item.label).join(", ")}.` : undefined}
        confirmLabel="Disable Related Features"
        destructive
        onConfirm={() => dependencyTarget ? toggleActive(dependencyTarget.item, dependencyTarget.related) : undefined}
      />
      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={`Delete "${deleteTarget?.label}"?`}
        description="This removes it from every sidebar it appears on immediately. If nothing else covers that path, it becomes unreachable from navigation until re-added."
        confirmLabel="Delete Item"
        destructive
        onConfirm={() => (deleteTarget ? remove(deleteTarget) : undefined)}
      />
    </Card>
  );
}

/** Sentinel for the centre-wide default rate card (a null TeacherProfileId in the API). */
const DEFAULT_RATE_CARD = "__default";

type RateCardRow = {
  key: string;
  label: string;
  ratePerMinute: number;
  penaltyPercent: number;
};

/** One summary row per card (default + each teacher) -- priced per minute of a session's own scheduled duration. */
function buildRateCardRows(allRates: ApiPayoutRate[]): RateCardRow[] {
  const map = new Map<string, RateCardRow>();
  // listPayoutRates() orders newest-EffectiveFrom-first within each teacher group, so
  // the first row seen per card here is always the live one.
  for (const rate of allRates) {
    const key = rate.teacherProfileId ?? DEFAULT_RATE_CARD;
    if (!map.has(key)) {
      map.set(key, { key, label: rate.teacherName, ratePerMinute: rate.ratePerMinute, penaltyPercent: rate.teacherNoShowPenaltyPercent });
    }
  }
  return [...map.values()].sort((a, b) => (a.key === DEFAULT_RATE_CARD ? -1 : b.key === DEFAULT_RATE_CARD ? 1 : a.label.localeCompare(b.label)));
}

/**
 * Teacher payout rate cards (WBS p.31 "tutor payout rules" / "Penalty configuration"):
 * one per-minute rate (applied to a session's own scheduled duration) plus the teacher
 * no-show penalty. A card with no teacher is the centre-wide default that pays anyone
 * without their own card; a teacher's own card overrides it for that teacher only.
 */
function PayoutRatesManager() {
  const { toast } = useToast();
  const [allRates, setAllRates] = useState<ApiPayoutRate[]>([]);
  const [loaded, setLoaded] = useState(!apiEnabled());
  const [error, setError] = useState<string | null>(null);

  const { data: teacherOptions } = useApiData(
    () => listTeacherOptions().then((list) => list.map((t) => ({ id: t.teacherProfileId, name: t.fullName }))),
    []
  );

  async function reload() {
    if (!apiEnabled()) return;
    try {
      setAllRates(await listPayoutRates());
      setError(null);
    } catch (err) {
      setError(userMessage(err, "Could not load payout rate cards."));
    } finally {
      setLoaded(true);
    }
  }

  useEffect(() => {
    void reload();
  }, []);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogTeacherId, setDialogTeacherId] = useState<string>(DEFAULT_RATE_CARD);
  const [ratePerMinute, setRatePerMinute] = useState("0");
  const [penaltyPercent, setPenaltyPercent] = useState(100);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const cardRows = useMemo(() => buildRateCardRows(allRates), [allRates]);

  function openDialog(cardKey: string) {
    setDialogTeacherId(cardKey);
    setSaved(false);
    setDialogOpen(true);
  }

  // Prefill from whatever's already loaded for this card — no extra round trip.
  useEffect(() => {
    if (!dialogOpen) return;
    const existing = cardRows.find((r) => r.key === dialogTeacherId);
    setRatePerMinute(existing ? String(existing.ratePerMinute) : "0");
    setPenaltyPercent(existing ? existing.penaltyPercent : 100);
  }, [dialogOpen, dialogTeacherId, cardRows]);

  const rateError =
    !Number.isFinite(Number(ratePerMinute)) || Number(ratePerMinute) < 0
      ? "Rate must be zero or a positive amount."
      : null;

  async function handleSave() {
    if (!apiEnabled()) {
      setSaved(true);
      return;
    }
    if (rateError) return;
    setSaving(true);
    setError(null);
    const today = new Date().toISOString().slice(0, 10);
    try {
      await savePayoutRate({
        teacherProfileId: dialogTeacherId === DEFAULT_RATE_CARD ? undefined : dialogTeacherId,
        ratePerMinute: Number(ratePerMinute) || 0,
        teacherNoShowPenaltyPercent: penaltyPercent,
        effectiveFrom: today,
      });
      setSaved(true);
      await reload();
      toast({ variant: "success", title: "Rate card saved" });
    } catch (err) {
      const message = userMessage(err, "Could not save the rate card.");
      setError(message);
      toast({ variant: "error", title: "Couldn't save the rate card", description: message });
    } finally {
      setSaving(false);
    }
  }

  if (!apiEnabled()) {
    return (
      <EmptyState
        icon={Wallet}
        title="Demo mode"
        description="Rate cards are maintained in the database. Connect the API (VITE_API_BASE_URL) to manage them; demo mode has no payout data."
      />
    );
  }

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle>Teacher Payout Rates</CardTitle>
          <CardDescription>
            A rate per minute, applied to each session's own scheduled duration, plus the teacher no-show penalty.
            The default card pays any teacher without a rate of their own; a teacher's own card overrides it just
            for them.
          </CardDescription>
        </div>
        <Button size="sm" onClick={() => openDialog(DEFAULT_RATE_CARD)}>
          <Plus className="h-3.5 w-3.5" /> Add Rate Card
        </Button>
      </CardHeader>
      <CardContent>
        {error && <InlineAlert variant="warning" className="mb-3">{error}</InlineAlert>}

        {!loaded ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
        ) : cardRows.length === 0 ? (
          <EmptyState
            icon={Wallet}
            title="No rate cards configured yet"
            description="Set up the default rate card first — it pays every teacher until they have a card of their own."
            action={
              <Button size="sm" onClick={() => openDialog(DEFAULT_RATE_CARD)}>
                <Plus className="h-3.5 w-3.5" /> Configure Default Rate Card
              </Button>
            }
          />
        ) : (
          <div className="flex flex-col">
            {cardRows.map((row, i) => (
              <div key={row.key}>
                {i > 0 && <Separator className="my-1" />}
                <div className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      {row.key === DEFAULT_RATE_CARD ? "All teachers (default)" : row.label}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatCurrency(row.ratePerMinute)} per minute · No-show penalty {row.penaltyPercent}%
                    </p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => openDialog(row.key)}>
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          {dialogOpen && (
            <>
              <DialogHeader>
                <DialogTitle>Configure Rate Card</DialogTitle>
                <DialogDescription>Set the per-minute payout rate and the no-show penalty.</DialogDescription>
              </DialogHeader>
              <div className="grid gap-4">
                <div className="grid gap-1.5">
                  <Label htmlFor="rate-card-applies-to-select">Applies to</Label>
                  <Select value={dialogTeacherId} onValueChange={setDialogTeacherId}>
                    <SelectTrigger id="rate-card-applies-to-select">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={DEFAULT_RATE_CARD}>All teachers (default rate card)</SelectItem>
                      {teacherOptions.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="rate-per-minute">Rate per minute ({currencySymbol()})</Label>
                  <Input placeholder="Enter rate per minute"
                    id="rate-per-minute"
                    type="number"
                    min={0}
                    value={ratePerMinute}
                    onChange={(e) => setRatePerMinute(e.target.value)}
                  />
                  {rateError && (
                    <p role="alert" className="text-xs font-medium text-destructive">
                      {rateError}
                    </p>
                  )}
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="payroll-noshow-penalty">No-show penalty (% of session rate)</Label>
                  <Input placeholder="Enter no-show penalty"
                    id="payroll-noshow-penalty"
                    type="number"
                    min={0}
                    max={300}
                    value={penaltyPercent}
                    onChange={(e) => setPenaltyPercent(Number(e.target.value))}
                  />
                  <p className="text-xs text-muted-foreground">
                    Deducted when a session is marked teacher no-show: 100 deducts the full session rate, 0 disables the deduction.
                  </p>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setDialogOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={handleSave} disabled={saving || !!rateError}>
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : saved ? <CheckCircle2 className="h-4 w-4" /> : <Settings2 className="h-4 w-4" />}
                  {saving ? "Saving…" : saved ? "Saved!" : "Save Rate Card"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

/** Sentinel for the centre-wide default allowance card (a null TeacherProfileId in the API) —
 *  same convention as PayoutRatesManager's DEFAULT_RATE_CARD above. */
const DEFAULT_ALLOWANCE_CARD = "__default";

type AllowanceCardRow = {
  key: string;
  label: string;
  monthlyAllowance: number;
};

function buildAllowanceCardRows(allowances: ApiLeaveAllowance[]): AllowanceCardRow[] {
  return allowances
    .map((a) => ({ key: a.teacherProfileId ?? DEFAULT_ALLOWANCE_CARD, label: a.teacherName, monthlyAllowance: a.monthlyAllowance }))
    .sort((a, b) => (a.key === DEFAULT_ALLOWANCE_CARD ? -1 : b.key === DEFAULT_ALLOWANCE_CARD ? 1 : a.label.localeCompare(b.label)));
}

/**
 * Class-wise-cancellation monthly allowance (WBS Round 2 feedback #23: "teachers have a
 * certain number of session cancellations allowed based on their total monthly sessions" —
 * client chose admin-configurable per teacher/role over a fixed formula). Same
 * default-plus-per-teacher-override shape as PayoutRatesManager above: a card with no
 * teacher is the centre-wide default that applies to anyone without their own card.
 */
function LeaveAllowanceManager() {
  const { toast } = useToast();
  const [allAllowances, setAllAllowances] = useState<ApiLeaveAllowance[]>([]);
  const [loaded, setLoaded] = useState(!apiEnabled());
  const [error, setError] = useState<string | null>(null);

  const { data: teacherOptions } = useApiData(
    () => listTeacherOptions().then((list) => list.map((t) => ({ id: t.teacherProfileId, name: t.fullName }))),
    []
  );

  async function reload() {
    if (!apiEnabled()) return;
    try {
      setAllAllowances(await listLeaveAllowances());
      setError(null);
    } catch (err) {
      setError(userMessage(err, "Could not load leave allowances."));
    } finally {
      setLoaded(true);
    }
  }

  useEffect(() => {
    void reload();
  }, []);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogTeacherId, setDialogTeacherId] = useState<string>(DEFAULT_ALLOWANCE_CARD);
  const [monthlyAllowance, setMonthlyAllowance] = useState("0");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const cardRows = useMemo(() => buildAllowanceCardRows(allAllowances), [allAllowances]);

  function openDialog(cardKey: string) {
    setDialogTeacherId(cardKey);
    setSaved(false);
    setDialogOpen(true);
  }

  useEffect(() => {
    if (!dialogOpen) return;
    const existing = cardRows.find((r) => r.key === dialogTeacherId);
    setMonthlyAllowance(existing ? String(existing.monthlyAllowance) : "0");
  }, [dialogOpen, dialogTeacherId, cardRows]);

  const allowanceError =
    !Number.isFinite(Number(monthlyAllowance)) || Number(monthlyAllowance) < 0
      ? "Allowance must be zero or a positive whole number."
      : null;

  async function handleSave() {
    if (!apiEnabled()) {
      setSaved(true);
      return;
    }
    if (allowanceError) return;
    setSaving(true);
    setError(null);
    try {
      await saveLeaveAllowance({
        teacherProfileId: dialogTeacherId === DEFAULT_ALLOWANCE_CARD ? undefined : dialogTeacherId,
        monthlyAllowance: Math.round(Number(monthlyAllowance)),
      });
      setSaved(true);
      await reload();
      toast({ variant: "success", title: "Leave allowance saved" });
    } catch (err) {
      const message = userMessage(err, "Could not save the leave allowance.");
      setError(message);
      toast({ variant: "error", title: "Couldn't save the leave allowance", description: message });
    } finally {
      setSaving(false);
    }
  }

  if (!apiEnabled()) {
    return (
      <EmptyState
        icon={CalendarOff}
        title="Demo mode"
        description="Leave allowances are maintained in the database. Connect the API (VITE_API_BASE_URL) to manage them; demo mode has no leave-allowance data."
      />
    );
  }

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle>Class-Wise Cancellation Allowance</CardTitle>
          <CardDescription>
            How many individual classes a teacher may self-cancel per calendar month without a full leave review —
            within this limit, picking specific classes to cancel is approved instantly. The default card covers any
            teacher without an allowance of their own; a teacher's own card overrides it just for them.
          </CardDescription>
        </div>
        <Button size="sm" onClick={() => openDialog(DEFAULT_ALLOWANCE_CARD)}>
          <Plus className="h-3.5 w-3.5" /> Add Allowance
        </Button>
      </CardHeader>
      <CardContent>
        {error && <InlineAlert variant="warning" className="mb-3">{error}</InlineAlert>}

        {!loaded ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
        ) : cardRows.length === 0 ? (
          <EmptyState
            icon={CalendarOff}
            title="No allowances configured yet"
            description="Set up the default allowance first — it applies to every teacher until they have one of their own. Until then, every class-wise request needs admin review."
            action={
              <Button size="sm" onClick={() => openDialog(DEFAULT_ALLOWANCE_CARD)}>
                <Plus className="h-3.5 w-3.5" /> Configure Default Allowance
              </Button>
            }
          />
        ) : (
          <div className="flex flex-col">
            {cardRows.map((row, i) => (
              <div key={row.key}>
                {i > 0 && <Separator className="my-1" />}
                <div className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      {row.key === DEFAULT_ALLOWANCE_CARD ? "All teachers (default)" : row.label}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {row.monthlyAllowance} class{row.monthlyAllowance === 1 ? "" : "es"} per month
                    </p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => openDialog(row.key)}>
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          {dialogOpen && (
            <>
              <DialogHeader>
                <DialogTitle>Configure Cancellation Allowance</DialogTitle>
                <DialogDescription>Set how many classes may be self-cancelled per calendar month.</DialogDescription>
              </DialogHeader>
              <div className="grid gap-4">
                <div className="grid gap-1.5">
                  <Label htmlFor="allowance-applies-to-select">Applies to</Label>
                  <Select value={dialogTeacherId} onValueChange={setDialogTeacherId}>
                    <SelectTrigger id="allowance-applies-to-select">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={DEFAULT_ALLOWANCE_CARD}>All teachers (default allowance)</SelectItem>
                      {teacherOptions.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="monthly-allowance">Classes per month</Label>
                  <Input placeholder="Enter classes per month"
                    id="monthly-allowance"
                    type="number"
                    min={0}
                    step={1}
                    value={monthlyAllowance}
                    onChange={(e) => setMonthlyAllowance(e.target.value)}
                  />
                  {allowanceError && (
                    <p role="alert" className="text-xs font-medium text-destructive">
                      {allowanceError}
                    </p>
                  )}
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setDialogOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={handleSave} disabled={saving || !!allowanceError}>
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : saved ? <CheckCircle2 className="h-4 w-4" /> : <Settings2 className="h-4 w-4" />}
                  {saving ? "Saving…" : saved ? "Saved!" : "Save Allowance"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

const CATEGORY_META: Record<IntegrationCategoryName, { label: string; icon: LucideIcon; color: string }> = {
  Email: { label: "Email", icon: Mail, color: CHART_PALETTE[0] },
  Messaging: { label: "Messaging", icon: MessageCircle, color: CHART_PALETTE[1] },
  PaymentGateway: { label: "Payment Gateways", icon: CreditCard, color: CHART_PALETTE[4] },
  VideoConferencing: { label: "Video Conferencing", icon: Video, color: CHART_PALETTE[2] },
  Other: { label: "Other", icon: Puzzle, color: CHART_PALETTE[6] },
};

const CATEGORY_ORDER: IntegrationCategoryName[] = ["Email", "Messaging", "PaymentGateway", "VideoConferencing", "Other"];

type ConfigRow = { key: string; value: string };

/** Mirrors the backend's IsSecretField heuristic so a Razorpay/Cashfree key or secret is masked while typing, not just on read. */
const SECRET_FIELD_HINTS = ["secret", "key", "token", "password"];
function isSecretField(fieldName: string): boolean {
  const lower = fieldName.toLowerCase();
  return SECRET_FIELD_HINTS.some((hint) => lower.includes(hint));
}

function configToRows(config: Record<string, string | null>): ConfigRow[] {
  const rows = Object.entries(config).map(([key, value]) => ({ key, value: value ?? "" }));
  return rows.length > 0 ? rows : [{ key: "", value: "" }];
}

/**
 * Credentials each payment gateway's adapter requires to run live (see
 * RazorpayGateway/CashfreeGateway.IsConfigured). Aliases mirror the field names
 * the adapters also accept, so an existing "razorpayKey" row counts as keyId.
 */
const GATEWAY_REQUIRED_FIELDS: Record<string, { field: string; label: string; aliases: string[] }[]> = {
  razorpay: [
    { field: "keyId", label: "Key Id", aliases: ["keyid", "razorpaykey", "apikey"] },
    { field: "keySecret", label: "Key Secret", aliases: ["razorpaysecret", "secret", "apisecret"] },
  ],
  cashfree: [
    { field: "appId", label: "App Id", aliases: [] },
    { field: "secretKey", label: "Secret Key", aliases: [] },
  ],
};

function requiredFieldsFor(integrationKey: string) {
  return GATEWAY_REQUIRED_FIELDS[integrationKey.trim().toLowerCase()] ?? [];
}

function rowSatisfies(row: ConfigRow, spec: { field: string; aliases: string[] }): boolean {
  const key = row.key.trim().toLowerCase();
  return key === spec.field.toLowerCase() || spec.aliases.includes(key);
}

/** Pre-adds empty rows for a gateway's required credentials so they can't be missed. */
function withRequiredRows(integrationKey: string, rows: ConfigRow[]): ConfigRow[] {
  const missing = requiredFieldsFor(integrationKey).filter((spec) => !rows.some((row) => rowSatisfies(row, spec)));
  if (missing.length === 0) return rows;
  const base = rows.length === 1 && rows[0].key === "" && rows[0].value === "" ? [] : rows;
  return [...base, ...missing.map((spec) => ({ key: spec.field, value: "" }))];
}

/** Required credentials that are absent or blank — the gateway can't go live without them. */
function missingRequiredFields(integrationKey: string, rows: ConfigRow[]): string[] {
  return requiredFieldsFor(integrationKey)
    .filter((spec) => !rows.some((row) => rowSatisfies(row, spec) && row.value.trim().length > 0))
    .map((spec) => `${spec.label} (${spec.field})`);
}

/**
 * Razorpay Key IDs always start with "rzp_test_"/"rzp_live_"; anything else in the
 * keyId field (most commonly the secret pasted twice) guarantees a 401 at payment time.
 */
function configFormatWarning(integrationKey: string, rows: ConfigRow[]): string | null {
  if (integrationKey.trim().toLowerCase() !== "razorpay") return null;
  const keyIdSpec = GATEWAY_REQUIRED_FIELDS.razorpay[0];
  const keyIdRow = rows.find((row) => rowSatisfies(row, keyIdSpec) && row.value.trim().length > 0);
  if (keyIdRow && !keyIdRow.value.trim().startsWith("rzp_")) {
    return `The value in "${keyIdRow.key.trim()}" doesn't look like a Razorpay Key Id — it should start with rzp_test_ or rzp_live_. If you pasted the Key Secret there, payments will fail with a 401.`;
  }
  return null;
}

function rowsToConfig(rows: ConfigRow[]): Record<string, string | null> {
  return Object.fromEntries(rows.filter((r) => r.key.trim().length > 0).map((r) => [r.key.trim(), r.value]));
}

const EMPTY_INTEGRATION_FORM: SaveIntegrationRequest = {
  key: "",
  name: "",
  category: "Other",
  description: "",
  isEnabled: false,
  config: {},
};

const EMPTY_JITSI_FORM = {
  domain: "",
  appId: "",
  appSecret: "",
  autoRecord: true,
  defaultLobby: true,
  recordingMode: "server" as "server" | "browser" | "smart",
  teacherRecordingChoice: true,
};

const RECORDING_MODES: { value: "server" | "browser" | "smart"; title: string; detail: string; badge?: string }[] = [
  {
    value: "smart",
    title: "Smart",
    detail: "Records in the teacher's browser on a computer, on the server otherwise — and switches to the other one if a recording can't start.",
    badge: "Recommended",
  },
  {
    value: "browser",
    title: "Teacher's browser",
    detail: "No recording-server cost. Needs Chrome or Edge on a computer, and the class tab kept open until the recording says saved.",
    badge: "Lowest cost",
  },
  {
    value: "server",
    title: "Recording server",
    detail: "Best quality and independent of the teacher's computer. Each class uses a recording server for its whole length.",
  },
];

/**
 * Purpose-built form for the one integration every class actually depends on, instead of
 * making an admin edit "domain"/"appId"/"appSecret"/"autoRecord" as raw key-value rows in
 * the generic editor below. Reads/writes the exact same `Integration` row (key="jitsi") via
 * the same create/update API — this is a friendlier front end for that data, not a separate
 * config store. autoRecord is stored as the string "true"/"false" because Integration.config
 * is Dictionary<string,string> end to end (see JITSI_ARCHITECTURE.md / SessionService.ReadAutoRecordEnabled).
 */
export function JitsiRecordingSettings({ api = academyIntegrationsApi }: { api?: IntegrationsApi } = {}) {
  const { toast } = useToast();
  const [integration, setIntegration] = useState<ApiIntegration | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [form, setForm] = useState(EMPTY_JITSI_FORM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [revealSecret, setRevealSecret] = useState(false);

  async function reload() {
    if (!apiEnabled()) return;
    try {
      const all = await api.list();
      const jitsi = all.find((i) => i.key.trim().toLowerCase() === "jitsi") ?? null;
      setIntegration(jitsi);
      setForm({
        domain: jitsi?.config.domain ?? "",
        appId: jitsi?.config.appId ?? "",
        appSecret: jitsi?.config.appSecret ?? "",
        autoRecord: jitsi ? (jitsi.config.autoRecord ?? "true") !== "false" : true,
        defaultLobby: jitsi ? (jitsi.config.defaultLobby ?? "true") !== "false" : true,
        recordingMode: jitsi?.config.recordingMode === "browser" || jitsi?.config.recordingMode === "smart" ? jitsi.config.recordingMode : "server",
        teacherRecordingChoice: jitsi ? (jitsi.config.teacherRecordingChoice ?? "true") !== "false" : true,
      });
      setError(null);
    } catch (err) {
      setError(userMessage(err, "Could not load Jitsi settings."));
    } finally {
      setLoaded(true);
    }
  }

  // Reload whenever the api changes (the platform page swaps it per tenant), or one tenant would see the previous one's data.
  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api]);

  async function save() {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const request: SaveIntegrationRequest = {
        key: "jitsi",
        name: integration?.name ?? "Jitsi Meet",
        category: "VideoConferencing",
        description: integration?.description ?? "Self-hosted Jitsi Meet for live classes and recordings.",
        isEnabled: integration?.isEnabled ?? true,
        config: {
          domain: form.domain.trim(),
          appId: form.appId.trim(),
          appSecret: form.appSecret,
          autoRecord: form.autoRecord ? "true" : "false",
          defaultLobby: form.defaultLobby ? "true" : "false",
          recordingMode: form.recordingMode,
          teacherRecordingChoice: form.teacherRecordingChoice ? "true" : "false",
        },
      };
      if (integration) await api.update(integration.id, request);
      else await api.create(request);
      await reload();
      setSaved(true);
      toast({ variant: "success", title: "Jitsi settings saved" });
    } catch (err) {
      const message = userMessage(err, "Could not save Jitsi settings.");
      setError(message);
      toast({ variant: "error", title: "Couldn't save Jitsi settings", description: message });
    } finally {
      setBusy(false);
    }
  }

  if (!apiEnabled()) {
    return (
      <EmptyState
        icon={Video}
        title="Demo mode"
        description="Connect the API (VITE_API_BASE_URL) to manage the live classroom domain and auto-record."
      />
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Video className="h-4 w-4 text-primary" /> Jitsi Meet &amp; Recording
        </CardTitle>
        <CardDescription>
          The self-hosted Jitsi deployment every live class and recording runs through — one place for the domain and
          the auto-record toggle, instead of raw config rows.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {error && <InlineAlert variant="warning">{error}</InlineAlert>}
        {saved && !error && <InlineAlert variant="success">Saved.</InlineAlert>}

        {!loaded ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="jitsi-domain">Domain</Label>
              <Input
                id="jitsi-domain"
                value={form.domain}
                onChange={(e) => setForm({ ...form, domain: e.target.value })}
                placeholder="e.g. meettomanage.cloud"
                className="font-mono text-sm"
              />
              <p className="text-2xs text-muted-foreground">
                Bare host only, no https:// — this is where JitsiLive embeds the classroom and where Jibri (recording)
                is deployed.
              </p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="jitsi-app-id">App Id</Label>
              <Input
                id="jitsi-app-id"
                value={form.appId}
                onChange={(e) => setForm({ ...form, appId: e.target.value })}
                placeholder="Optional — only for JWT-secured rooms"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="jitsi-app-secret">App Secret</Label>
              <div className="relative">
                <Input
                  id="jitsi-app-secret"
                  type={revealSecret ? "text" : "password"}
                  value={form.appSecret}
                  onChange={(e) => setForm({ ...form, appSecret: e.target.value })}
                  placeholder="Optional — only for JWT-secured rooms"
                  autoComplete="off"
                  className="pr-9"
                />
                <button
                  type="button"
                  onClick={() => setRevealSecret((r) => !r)}
                  className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-muted-foreground hover:text-foreground"
                  aria-label={revealSecret ? "Hide value" : "Show value"}
                >
                  {revealSecret ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
            <div className="flex items-center justify-between gap-4 rounded-xl border border-border px-4 py-3 sm:col-span-2">
              <div>
                <p className="text-sm font-semibold text-foreground">Auto-record every class</p>
                <p className="text-xs text-muted-foreground">
                  On: recording starts automatically when the teacher joins. Off: teachers use the manual "Recording"
                  button on My Classes instead.
                </p>
              </div>
              <Switch aria-label="Auto-record every class" checked={form.autoRecord} onCheckedChange={(autoRecord) => setForm({ ...form, autoRecord })} />
            </div>
            <div className="space-y-2 rounded-xl border border-border px-4 py-3 sm:col-span-2">
              <div>
                <p className="text-sm font-semibold text-foreground">Where classes are recorded</p>
                <p className="text-xs text-muted-foreground">
                  Recording in the teacher's browser saves the cost of running recording servers. Students are told
                  whenever a class is being recorded, either way.
                </p>
              </div>
              <div role="radiogroup" aria-label="Where classes are recorded" className="grid gap-2 md:grid-cols-3">
                {RECORDING_MODES.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    role="radio"
                    aria-checked={form.recordingMode === m.value}
                    onClick={() => setForm({ ...form, recordingMode: m.value })}
                    className={cn(
                      "rounded-lg border p-3 text-left transition-colors",
                      form.recordingMode === m.value ? "border-primary bg-primary/5" : "border-border hover:bg-accent"
                    )}
                  >
                    <span className="flex items-center gap-2 text-sm font-medium">
                      {m.title}
                      {m.badge && <span className="rounded-full bg-success/15 px-1.5 py-0.5 text-2xs font-semibold text-success">{m.badge}</span>}
                    </span>
                    <span className="mt-1 block text-xs text-muted-foreground">{m.detail}</span>
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between gap-4 pt-1">
                <p className="text-xs text-muted-foreground">Let teachers switch between the server and their browser during a class</p>
                <Switch
                  checked={form.teacherRecordingChoice}
                  onCheckedChange={(teacherRecordingChoice) => setForm({ ...form, teacherRecordingChoice })}
                  aria-label="Let teachers switch recording place"
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-4 rounded-xl border border-border px-4 py-3 sm:col-span-2">
              <div>
                <p className="text-sm font-semibold text-foreground">Start every class with the waiting room on</p>
                <p className="text-xs text-muted-foreground">
                  On: a student joining before the teacher waits to be let in, instead of landing in an unattended
                  room. Off: anyone can join directly the moment class opens — the teacher can still turn the waiting
                  room on mid-class from the call's own "Waiting Room" button either way.
                </p>
              </div>
              <Switch aria-label="Start every class with the waiting room on" checked={form.defaultLobby} onCheckedChange={(defaultLobby) => setForm({ ...form, defaultLobby })} />
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <Button size="sm" onClick={save} disabled={busy || !loaded || !form.domain.trim()}>
            <Save className="h-3.5 w-3.5" /> Save Jitsi Settings
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * DB-backed integrations master: Email, WhatsApp, Razorpay, Cashfree, Zoom, Jitsi Meet and any
 * custom ones the admin adds. Exported so the Sub Admin portal's own Integrations page
 * (`src/features/subadmin/Integrations.tsx`, shown only with Settings access) can reuse the
 * exact same editor rather than duplicating it — one implementation, gated by permission
 * rather than by which portal you're in.
 */
export function IntegrationsManager({ api = academyIntegrationsApi, canEdit: canEditOverride }: { api?: IntegrationsApi; canEdit?: boolean } = {}) {
  const { hasPermission } = useSession();
  // Create/update/delete all require Settings:Edit server-side (IntegrationsController) --
  // this component is shared by the Admin portal (implicit full access) and the Sub Admin
  // Integrations page, which only gates the whole screen on Settings:View.
  const canEdit = canEditOverride ?? hasPermission("Settings", "Edit");
  const [integrations, setIntegrations] = useState<ApiIntegration[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [form, setForm] = useState<SaveIntegrationRequest | null>(null);
  const [configRows, setConfigRows] = useState<ConfigRow[]>([]);
  const [revealedRows, setRevealedRows] = useState<Set<number>>(new Set());
  const [deleteTarget, setDeleteTarget] = useState<ApiIntegration | null>(null);
  const formRef = useRef<HTMLDivElement>(null);

  // The edit form always renders above the (possibly long) grouped list, so clicking
  // "Configure" on an item further down opens a form the user can't see without
  // scrolling all the way back up themselves — nothing on screen even hints it opened.
  useEffect(() => {
    if (form) {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [form]);

  async function reload() {
    if (!apiEnabled()) return;
    try {
      setIntegrations(await api.list());
      setError(null);
    } catch (err) {
      setError(userMessage(err, "Could not load integrations."));
    } finally {
      setLoaded(true);
    }
  }

  // Reload whenever the api changes (the platform page swaps it per tenant), or one tenant would see the previous one's data.
  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api]);

  function startEdit(integration: ApiIntegration) {
    setEditingId(integration.id);
    setIsNew(false);
    setForm({
      key: integration.key,
      name: integration.name,
      category: integration.category,
      description: integration.description ?? "",
      isEnabled: integration.isEnabled,
      config: integration.config,
    });
    setConfigRows(withRequiredRows(integration.key, configToRows(integration.config)));
    setRevealedRows(new Set());
  }

  function startNew() {
    setEditingId(null);
    setIsNew(true);
    setForm({ ...EMPTY_INTEGRATION_FORM });
    setConfigRows([{ key: "", value: "" }]);
    setRevealedRows(new Set());
  }

  function cancelEdit() {
    setEditingId(null);
    setIsNew(false);
    setForm(null);
    setRevealedRows(new Set());
  }

  function toggleRevealed(index: number) {
    setRevealedRows((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  async function toggleEnabled(integration: ApiIntegration) {
    setBusy(true);
    try {
      await api.update(integration.id, {
        key: integration.key,
        name: integration.name,
        category: integration.category,
        description: integration.description,
        isEnabled: !integration.isEnabled,
        config: integration.config,
      });
      await reload();
    } catch (err) {
      setError(userMessage(err, "Could not update the integration."));
    } finally {
      setBusy(false);
    }
  }

  async function submitForm() {
    if (!form) return;
    setBusy(true);
    try {
      const request: SaveIntegrationRequest = { ...form, config: rowsToConfig(configRows) };
      if (isNew) await api.create(request);
      else if (editingId) await api.update(editingId, request);
      cancelEdit();
      await reload();
    } catch (err) {
      setError(userMessage(err, "Could not save the integration."));
    } finally {
      setBusy(false);
    }
  }

  async function remove(integration: ApiIntegration) {
    setBusy(true);
    try {
      await api.remove(integration.id);
      await reload();
    } catch (err) {
      setError(userMessage(err, "Could not delete the integration."));
    } finally {
      setBusy(false);
    }
  }

  if (!apiEnabled()) {
    return (
      <EmptyState
        icon={Plug}
        title="Demo mode"
        description="Integrations are maintained in the database. Connect the API (VITE_API_BASE_URL) to manage them."
      />
    );
  }

  const grouped = CATEGORY_ORDER.map((category) => ({
    category,
    items: integrations.filter((i) => i.category === category),
  })).filter((g) => g.items.length > 0);

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle>Connected Integrations</CardTitle>
          <CardDescription>
            Master list of third-party services — Email, WhatsApp, Razorpay, Cashfree, Zoom, Jitsi Meet and any custom ones you add.
          </CardDescription>
        </div>
        {canEdit && (
          <Button size="sm" onClick={startNew}>
            <Plus className="h-3.5 w-3.5" /> Add Integration
          </Button>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {error && <InlineAlert variant="warning">{error}</InlineAlert>}

        {form && (
          <div ref={formRef} className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-muted/20 p-4 sm:grid-cols-2 scroll-mt-4">
            <div className="grid gap-1.5">
              <Label htmlFor="integration-key">Key</Label>
              <Input
                id="integration-key"
                value={form.key}
                onChange={(e) => setForm({ ...form, key: e.target.value })}
                placeholder="e.g. sms-gateway"
                disabled={!isNew}
                className="font-mono text-sm"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="integration-name">Name</Label>
              <Input id="integration-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. SMS Gateway" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="integration-category-select">Category</Label>
              <Select value={form.category} onValueChange={(category: IntegrationCategoryName) => setForm({ ...form, category })}>
                <SelectTrigger id="integration-category-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORY_ORDER.map((c) => (
                    <SelectItem key={c} value={c}>
                      {CATEGORY_META[c].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="integration-description">Description</Label>
              <Input
                id="integration-description"
                value={form.description ?? ""}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="What this integration is for"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="mb-1.5 flex items-center justify-between">
                <Label id="integration-config-fields-label">Configuration fields</Label>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setConfigRows([...configRows, { key: "", value: "" }])}
                  type="button"
                >
                  <Plus className="h-3.5 w-3.5" /> Add field
                </Button>
              </div>
              <div className="flex flex-col gap-2" role="group" aria-labelledby="integration-config-fields-label">
                {configRows.map((row, i) => {
                  const secret = isSecretField(row.key);
                  const revealed = revealedRows.has(i);
                  return (
                    <div key={i} className="flex items-center gap-2">
                      <Input
                        value={row.key}
                        onChange={(e) => setConfigRows(configRows.map((r, ri) => (ri === i ? { ...r, key: e.target.value } : r)))}
                        placeholder="field name, e.g. apiKey"
                        aria-label={`Configuration field ${i + 1} name`}
                        className="w-48 font-mono text-xs"
                      />
                      <div className="relative flex-1">
                        <Input
                          type={secret && !revealed ? "password" : "text"}
                          value={row.value}
                          onChange={(e) => setConfigRows(configRows.map((r, ri) => (ri === i ? { ...r, value: e.target.value } : r)))}
                          placeholder="value"
                          aria-label={`Configuration field ${i + 1} value`}
                          className={cn(secret && "pr-9")}
                          autoComplete="off"
                        />
                        {secret && (
                          <button
                            type="button"
                            onClick={() => toggleRevealed(i)}
                            className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-muted-foreground hover:text-foreground"
                            aria-label={revealed ? "Hide value" : "Show value"}
                          >
                            {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </button>
                        )}
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        type="button"
                        onClick={() => setConfigRows(configRows.filter((_, ri) => ri !== i))}
                      >
                        <X className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    </div>
                  );
                })}
              </div>
              <p className="mt-1.5 text-2xs text-muted-foreground">
                Fields named with "key", "secret", "token" or "password" (e.g. Razorpay's keyId/keySecret) are masked while typing.
              </p>
              {missingRequiredFields(form.key, configRows).length > 0 && (
                <InlineAlert variant="warning" className="mt-1.5">
                  {form.name || form.key} can't process live payments yet — missing:{" "}
                  {missingRequiredFields(form.key, configRows).join(", ")}. Parents who pick this gateway will see a
                  "not fully configured" message until these are filled in.
                </InlineAlert>
              )}
              {configFormatWarning(form.key, configRows) && (
                <InlineAlert variant="error" className="mt-1.5">
                  {configFormatWarning(form.key, configRows)}
                </InlineAlert>
              )}
            </div>

            <div className="flex items-center gap-2 pb-1">
              <Switch aria-label="Enabled" checked={form.isEnabled} onCheckedChange={(isEnabled) => setForm({ ...form, isEnabled })} />
              <span className="text-sm text-muted-foreground">Enabled</span>
            </div>
            <div className="flex items-end justify-end gap-2 sm:col-span-2">
              <Button variant="outline" size="sm" onClick={cancelEdit}>
                Cancel
              </Button>
              <Button size="sm" onClick={submitForm} disabled={busy || !form.key || !form.name}>
                {isNew ? "Create Integration" : "Save Changes"}
              </Button>
            </div>
          </div>
        )}

        {loaded && grouped.length === 0 && !form && (
          <p className="py-8 text-center text-sm text-muted-foreground">No integrations configured yet.</p>
        )}

        {grouped.map(({ category, items }) => {
          const meta = CATEGORY_META[category];
          const Icon = meta.icon;
          return (
            <div key={category}>
              <p className="mb-2 flex items-center gap-2 text-xs font-medium text-muted-foreground">
                <Icon className="h-3.5 w-3.5" /> {meta.label}
              </p>
              <div className="flex flex-col gap-1 rounded-xl border border-border">
                {items.map((integration, i) => (
                  <div key={integration.id}>
                    {i > 0 && <Separator />}
                    <div className="flex items-center justify-between gap-4 px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span
                          className={cn(INITIALS_TEXT, "flex h-10 w-10 items-center justify-center rounded-xl text-sm font-bold")}
                          style={initialsStyle(meta.color, "1A")}
                        >
                          {integration.name[0]}
                        </span>
                        <div>
                          <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                            {integration.name}
                            {integration.isSystem && <span className="text-2xs font-normal text-muted-foreground">system</span>}
                          </p>
                          <p className="text-xs text-muted-foreground">{integration.description}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <Switch aria-label={`${integration.name} enabled`} checked={integration.isEnabled} onCheckedChange={() => toggleEnabled(integration)} disabled={busy || !canEdit} />
                        {canEdit && (
                          <Button variant="outline" size="sm" onClick={() => startEdit(integration)}>
                            <Pencil className="h-3.5 w-3.5" /> Configure
                          </Button>
                        )}
                        {!integration.isSystem && canEdit && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDeleteTarget(integration)}
                            disabled={busy}
                            aria-label={`Delete ${integration.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </CardContent>
      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={`Delete "${deleteTarget?.name}"?`}
        description={
          deleteTarget?.isEnabled
            ? "This integration is currently enabled — anything using it (payments, notifications, meeting links) stops working immediately. This can't be undone."
            : "This can't be undone."
        }
        confirmLabel="Delete Integration"
        destructive
        onConfirm={() => (deleteTarget ? remove(deleteTarget) : undefined)}
      />
    </Card>
  );
}

/**
 * "Check email delivery" — reported live: parents never received their PIN-reset emails and
 * nothing showed why (normal sending never reports a problem). Sends a real test email and shows
 * the exact reason when it can't be delivered.
 */
export function EmailDeliveryCheck({ api = academyIntegrationsApi, canEdit: canEditOverride }: { api?: IntegrationsApi; canEdit?: boolean } = {}) {
  const { hasPermission } = useSession();
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  if (!apiEnabled() || !(canEditOverride ?? hasPermission("Settings", "Edit"))) return null;

  async function run() {
    if (!isValidEmail(to.trim()) || busy) return;
    setBusy(true);
    setResult(null);
    try {
      setResult(await api.testEmail(to.trim()));
    } catch (err) {
      setResult({ ok: false, message: userMessage(err, "Couldn't run the email check.") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Check email delivery</CardTitle>
        <CardDescription>
          Send a test email to any address (for example a Gmail you can open) to confirm that parents will receive
          PIN-reset links, logins and other emails. If something is wrong, you'll see exactly what.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input type="email" placeholder="name@gmail.com" value={to} onChange={(e) => setTo(e.target.value)} className="sm:max-w-sm" />
          <Button onClick={run} disabled={busy || !isValidEmail(to.trim())}>
            {busy ? "Sending…" : "Send test email"}
          </Button>
        </div>
        {result && (
          <p className={result.ok ? "text-sm font-medium text-success" : "text-sm font-medium text-destructive"}>{result.message}</p>
        )}
      </CardContent>
    </Card>
  );
}

