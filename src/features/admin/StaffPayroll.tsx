import { useState } from "react";
import { Banknote, Loader2, Settings2, Trash2, Wallet } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { InlineAlert } from "@/components/InlineAlert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useApiData } from "@/api/hooks";
import {
  addManualCollection,
  deleteManualCollection,
  formatStaffPayoutPeriod,
  getStaffEarningsForUser,
  listEligibleStaff,
  listManualCollections,
  markStaffPayoutPaid,
  setStaffCompensation,
  type ApiEligibleStaff,
  type ApiManualCollection,
  type ApiStaffEarnings,
  type CompensationBasis,
} from "@/api/staffPayouts";
import { toast } from "@/hooks/use-toast";
import { apiEnabled, userMessage } from "@/lib/api";
import { formatCurrency } from "@/lib/utils";
import { StaffPayoutMonthRow } from "./StaffPayoutMonthRow";
import { currencySymbol } from "@/lib/currency";
import { MoneyIcon } from "@/components/MoneyIcon";

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function compensationSummary(staff: ApiEligibleStaff): string {
  const c = staff.compensation;
  if (!c) return "Not set";
  if (c.basis === "FixedMonthly") return `Fixed — ${formatCurrency(c.fixedMonthlyAmount ?? 0)}/month`;
  return `${c.collectionPercentage ?? 0}% of monthly collection`;
}

/**
 * Admin/Management sets and edits non-teacher staff compensation — fixed monthly salary
 * (Coordinator, Relationship Manager, Admin) or a percentage of monthly collection (Admission),
 * per client requirement. Teachers keep their own per-batch/per-minute rate cards under
 * Teacher Payouts / Settings → Payroll.
 */
export default function StaffPayroll() {
  const { data: staff, loading, error, reload } = useApiData(() => listEligibleStaff(), [] as ApiEligibleStaff[]);

  const [editing, setEditing] = useState<ApiEligibleStaff | null>(null);
  const [basis, setBasis] = useState<CompensationBasis>("FixedMonthly");
  const [fixedAmount, setFixedAmount] = useState("");
  const [percentage, setPercentage] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(todayIso());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [viewing, setViewing] = useState<ApiEligibleStaff | null>(null);
  const [earnings, setEarnings] = useState<ApiStaffEarnings | null>(null);
  const [earningsLoading, setEarningsLoading] = useState(false);
  const [markingId, setMarkingId] = useState<string | null>(null);

  // Cash collected offline: the admin team adds it so it counts toward the counselor's collection
  // (and so their salary/incentive), same as a portal payment.
  const [cashFor, setCashFor] = useState<ApiEligibleStaff | null>(null);
  const [cashAmount, setCashAmount] = useState("");
  const [cashDate, setCashDate] = useState(todayIso());
  const [cashReference, setCashReference] = useState("");
  const [cashNote, setCashNote] = useState("");
  const [cashSaving, setCashSaving] = useState(false);
  const [cashError, setCashError] = useState<string | null>(null);
  const [cashEntries, setCashEntries] = useState<ApiManualCollection[]>([]);

  function openCash(row: ApiEligibleStaff) {
    setCashError(null);
    setCashAmount("");
    setCashDate(todayIso());
    setCashReference("");
    setCashNote("");
    setCashFor(row);
  }

  async function loadCashEntries(userId: string) {
    const now = new Date();
    try {
      setCashEntries(await listManualCollections(userId, now.getFullYear(), now.getMonth() + 1));
    } catch {
      setCashEntries([]);
    }
  }

  async function saveCash() {
    if (!cashFor) return;
    const amount = Number(cashAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setCashError("Enter the amount collected.");
      return;
    }
    if (!apiEnabled()) {
      toast({ variant: "success", title: "Demo mode", description: "Cash isn't saved without the API." });
      setCashFor(null);
      return;
    }
    setCashSaving(true);
    setCashError(null);
    try {
      await addManualCollection({
        userId: cashFor.userId,
        amount,
        collectedOn: cashDate,
        reference: cashReference.trim() || undefined,
        note: cashNote.trim() || undefined,
      });
      toast({ variant: "success", title: "Cash added", description: `${formatCurrency(amount)} added to ${cashFor.name}'s collection.` });
      setCashFor(null);
      if (viewing?.userId === cashFor.userId) {
        setEarnings(await getStaffEarningsForUser(cashFor.userId));
        void loadCashEntries(cashFor.userId);
      }
    } catch (err) {
      setCashError(userMessage(err, "Could not save this."));
    } finally {
      setCashSaving(false);
    }
  }

  async function removeCash(entry: ApiManualCollection) {
    try {
      await deleteManualCollection(entry.id);
      toast({ variant: "success", title: "Entry removed" });
      if (viewing) {
        setEarnings(await getStaffEarningsForUser(viewing.userId));
        void loadCashEntries(viewing.userId);
      }
    } catch (err) {
      toast({ variant: "error", title: "Couldn't remove it", description: userMessage(err, "Please try again.") });
    }
  }

  function openEdit(row: ApiEligibleStaff) {
    setFormError(null);
    setBasis(row.compensation?.basis ?? "FixedMonthly");
    setFixedAmount(row.compensation?.fixedMonthlyAmount != null ? String(row.compensation.fixedMonthlyAmount) : "");
    setPercentage(row.compensation?.collectionPercentage != null ? String(row.compensation.collectionPercentage) : "");
    setEffectiveFrom(todayIso());
    setEditing(row);
  }

  async function saveCompensation() {
    if (!editing) return;
    if (basis === "FixedMonthly" && !fixedAmount.trim()) {
      setFormError("Enter the fixed monthly amount.");
      return;
    }
    if (basis === "PercentOfMonthlyCollection" && !percentage.trim()) {
      setFormError("Enter the collection percentage.");
      return;
    }
    if (!apiEnabled()) {
      toast({ variant: "success", title: "Demo mode", description: "Compensation isn't saved without the API." });
      setEditing(null);
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await setStaffCompensation(editing.userId, {
        basis,
        fixedMonthlyAmount: basis === "FixedMonthly" ? Number(fixedAmount) : undefined,
        collectionPercentage: basis === "PercentOfMonthlyCollection" ? Number(percentage) : undefined,
        effectiveFrom,
      });
      toast({ variant: "success", title: "Compensation saved", description: `${editing.name}'s pay is now set.` });
      setEditing(null);
      reload();
    } catch (err) {
      setFormError(userMessage(err, "Could not save this."));
    } finally {
      setSaving(false);
    }
  }

  async function openView(row: ApiEligibleStaff) {
    setViewing(row);
    setEarnings(null);
    setCashEntries([]);
    setEarningsLoading(true);
    void loadCashEntries(row.userId);
    try {
      const data = await getStaffEarningsForUser(row.userId);
      setEarnings(data);
    } catch (err) {
      toast({ variant: "error", title: "Couldn't load earnings", description: userMessage(err, "Please try again.") });
      setViewing(null);
    } finally {
      setEarningsLoading(false);
    }
  }

  async function markPaid(id: string) {
    setMarkingId(id);
    try {
      await markStaffPayoutPaid(id);
      toast({ variant: "success", title: "Marked as paid" });
      if (viewing) {
        const data = await getStaffEarningsForUser(viewing.userId);
        setEarnings(data);
      }
    } catch (err) {
      toast({ variant: "error", title: "Couldn't mark paid", description: userMessage(err, "Please try again.") });
    } finally {
      setMarkingId(null);
    }
  }

  return (
    <div>
      <PageHeader
        title="Staff Payroll"
        description="Fixed monthly salary for Coordinators, Relationship Managers and Admin, and a collection percentage for Admission Counsellors. Teachers are paid per batch/class — see Teacher Payouts."
      />

      {apiEnabled() && error && (
        <InlineAlert variant="warning" className="mb-4">
          Could not load staff ({error}).{" "}
          <button type="button" className="underline" onClick={() => reload()}>Retry</button>
        </InlineAlert>
      )}

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : apiEnabled() && error ? null : staff.length === 0 ? (
        <EmptyState icon={Wallet} title="No eligible staff found" description="Coordinator, Relationship Manager, Admission and Admin accounts show up here." />
      ) : (
        <Card className="overflow-hidden p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/30 hover:bg-muted/30">
                <TableHead>Name</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Compensation</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {staff.map((row) => (
                <TableRow key={row.userId}>
                  <TableCell>
                    <p className="font-medium text-foreground">{row.name}</p>
                    <p className="text-xs text-muted-foreground">{row.email}</p>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">{row.roleName ?? row.role}</TableCell>
                  <TableCell>
                    <Badge variant={row.compensation ? "default" : "warning"}>{compensationSummary(row)}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => void openView(row)}>View</Button>
                      {row.role === "AdmissionTeam" && (
                        <Button size="sm" variant="outline" onClick={() => openCash(row)}>
                          <Banknote className="h-3.5 w-3.5" /> Add cash
                        </Button>
                      )}
                      <Button size="sm" variant="outline" onClick={() => openEdit(row)}>
                        <Settings2 className="h-3.5 w-3.5" /> {row.compensation ? "Edit" : "Set"}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <Dialog open={editing !== null} onOpenChange={(open) => !saving && !open && setEditing(null)}>
        <DialogContent className="max-w-md">
          {editing && (
            <>
              <DialogHeader>
                <DialogTitle>{editing.name}'s compensation</DialogTitle>
                <DialogDescription>Takes effect from the date below onward — months already on record are never changed.</DialogDescription>
              </DialogHeader>
              <div className="grid gap-3">
                <div className="grid gap-1.5">
                  <Label>Basis</Label>
                  <Select value={basis} onValueChange={(v) => setBasis(v as CompensationBasis)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="FixedMonthly">Fixed monthly salary</SelectItem>
                      <SelectItem value="PercentOfMonthlyCollection">Percentage of monthly collection</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {basis === "FixedMonthly" ? (
                  <div className="grid gap-1.5">
                    <Label htmlFor="fixed-amount">Monthly amount ({currencySymbol()})</Label>
                    <Input placeholder="Enter monthly amount" id="fixed-amount" type="number" min={0} value={fixedAmount} onChange={(e) => setFixedAmount(e.target.value)} />
                  </div>
                ) : (
                  <div className="grid gap-1.5">
                    <Label htmlFor="percentage">Percentage (%)</Label>
                    <Input placeholder="Enter percentage" id="percentage" type="number" min={0} max={100} step="0.1" value={percentage} onChange={(e) => setPercentage(e.target.value)} />
                    <p className="text-xs text-muted-foreground">Applied to the month's total collection after it's floored down to the nearest {currencySymbol()}10,000.</p>
                  </div>
                )}
                <div className="grid gap-1.5">
                  <Label htmlFor="effective-from">Effective from</Label>
                  <Input id="effective-from" type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} />
                </div>
                {formError && <InlineAlert variant="error">{formError}</InlineAlert>}
              </div>
              <DialogFooter>
                <Button variant="outline" disabled={saving} onClick={() => setEditing(null)}>Cancel</Button>
                <Button disabled={saving} onClick={() => void saveCompensation()}>
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={cashFor !== null} onOpenChange={(open) => !cashSaving && !open && setCashFor(null)}>
        <DialogContent className="max-w-md">
          {cashFor && (
            <>
              <DialogHeader>
                <DialogTitle>Add cash collected by {cashFor.name}</DialogTitle>
                <DialogDescription>For payments taken in cash outside the portal. It's added to this month's collection, so their salary and incentive include it.</DialogDescription>
              </DialogHeader>
              <div className="grid gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="cash-amount">Amount ({currencySymbol()})</Label>
                  <Input placeholder="Enter amount" id="cash-amount" type="number" min={1} value={cashAmount} onChange={(e) => setCashAmount(e.target.value)} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="cash-date">Date received</Label>
                  <Input id="cash-date" type="date" max={todayIso()} value={cashDate} onChange={(e) => setCashDate(e.target.value)} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="cash-reference">Parent / child and course (optional)</Label>
                  <Input id="cash-reference" value={cashReference} maxLength={300} onChange={(e) => setCashReference(e.target.value)} placeholder="e.g. Rahul Sharma — Phonics Level 3" />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="cash-note">Note (optional)</Label>
                  <Input placeholder="Enter note" id="cash-note" value={cashNote} maxLength={1000} onChange={(e) => setCashNote(e.target.value)} />
                </div>
                {cashError && <InlineAlert variant="error">{cashError}</InlineAlert>}
              </div>
              <DialogFooter>
                <Button variant="outline" disabled={cashSaving} onClick={() => setCashFor(null)}>Cancel</Button>
                <Button disabled={cashSaving} onClick={() => void saveCash()}>
                  {cashSaving && <Loader2 className="h-4 w-4 animate-spin" />} Add cash
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={viewing !== null} onOpenChange={(open) => !open && setViewing(null)}>
        <DialogContent className="max-w-2xl">
          {viewing && (
            <>
              <DialogHeader>
                <DialogTitle>{viewing.name}'s earnings</DialogTitle>
                <DialogDescription>Current month is live. Past months are locked once computed, but an amount can still be corrected with a reason — every correction is kept in its history.</DialogDescription>
              </DialogHeader>
              {earningsLoading || !earnings ? (
                <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
              ) : (
                <div className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto">
                  <div className="flex items-center justify-between rounded-lg border border-dashed border-border p-3">
                    <div>
                      <p className="text-sm font-semibold text-foreground">{formatStaffPayoutPeriod(earnings.currentMonth.periodYear, earnings.currentMonth.periodMonth)} (this month, live)</p>
                      <p className="text-xs text-muted-foreground flex items-center gap-1"><MoneyIcon className="h-3 w-3" /> not yet finalized</p>
                    </div>
                    <span className="font-bold text-foreground">{formatCurrency(earnings.currentMonth.amount)}</span>
                  </div>
                  {cashEntries.length > 0 && (
                    <div className="rounded-lg border border-border p-3">
                      <p className="mb-2 text-sm font-semibold text-foreground">Cash added this month</p>
                      <ul className="flex flex-col gap-1.5">
                        {cashEntries.map((entry) => (
                          <li key={entry.id} className="flex items-center justify-between gap-2 text-sm">
                            <span className="min-w-0 truncate text-muted-foreground">
                              {new Date(entry.collectedAtUtc).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                              {entry.reference ? ` — ${entry.reference}` : ""}
                              {entry.enteredByName ? ` (by ${entry.enteredByName})` : ""}
                            </span>
                            <span className="flex shrink-0 items-center gap-2">
                              <span className="font-medium text-foreground">{formatCurrency(entry.amount)}</span>
                              <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Remove this cash entry" onClick={() => void removeCash(entry)}>
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {earnings.history.length === 0 ? (
                    <p className="rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">No past months on record yet.</p>
                  ) : (
                    earnings.history.map((p) => (
                      <StaffPayoutMonthRow
                        key={`${p.periodYear}-${p.periodMonth}`}
                        payout={p}
                        marking={markingId === p.id}
                        onMarkPaid={(id) => void markPaid(id)}
                        onAdjusted={(updated) =>
                          setEarnings((prev) =>
                            prev ? { ...prev, history: prev.history.map((h) => (h.id === updated.id ? updated : h)) } : prev
                          )
                        }
                      />
                    ))
                  )}
                </div>
              )}
              <DialogFooter>
                <Button variant="outline" onClick={() => setViewing(null)}>Close</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
