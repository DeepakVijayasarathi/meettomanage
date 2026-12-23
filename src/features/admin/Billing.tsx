import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, FileText, Loader2, Plus, TimerReset, Undo2 } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { useToast } from "@/hooks/use-toast";
import { InlineAlert } from "@/components/InlineAlert";
import { KpiCard } from "@/components/KpiCard";
import { DataTable, type DataTableColumn } from "@/components/DataTable";
import { FeeStatusBadge } from "@/components/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { InvoiceDetailDialog } from "@/components/InvoiceDetailDialog";
import { NewInvoiceDialog } from "@/components/NewInvoiceDialog";
import { INVOICES } from "@/data/invoices";
import { useApiData } from "@/api/hooks";
import { apiEnabled, userMessage } from "@/lib/api";
import {
  downloadInvoicePdf,
  listInvoiceRows,
  listInvoiceTransactions,
  listInvoices,
  recordPayment,
  requestRefund,
  toFrontendInvoice,
  type ApiPaymentMethod,
  type ApiPaymentTransaction,
  type InvoiceRows,
} from "@/api/billing";
import { CashConfirmationsPanel } from "@/components/CashConfirmationsPanel";
import { RefundRequestsPanel } from "@/components/RefundRequestsPanel";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useSession } from "@/state/session";
import type { Invoice } from "@/types";
import { formatCurrency, formatDate, formatNumber } from "@/lib/utils";
import { CHART_PALETTE } from "@/lib/roles";
import { MoneyIcon } from "@/components/MoneyIcon";

const PAYMENT_METHODS: { value: ApiPaymentMethod; label: string }[] = [
  { value: "Cash", label: "Cash (collected at centre)" },
  { value: "Upi", label: "UPI" },
  { value: "Card", label: "Card" },
  { value: "NetBanking", label: "Net Banking" },
  { value: "Wallet", label: "Wallet" },
  { value: "Other", label: "Other" },
];

// Known departments get a specific color; any admin-added one falls back to a shared tone.
const DEPARTMENT_COLOR: Record<string, string> = {
  Phonics: CHART_PALETTE[3],
  Maths: CHART_PALETTE[4],
};
const FALLBACK_DEPARTMENT_COLOR = CHART_PALETTE[1];
const INVOICE_SEARCH_PAGE_SIZE = 8;

/**
 * Billing & Finance, shared by the admin page and the delegated portals.
 *
 * With `delegated`, each control follows the BillingFinance grant the backend checks for it: View
 * lists, searches and downloads, Edit records a payment, Create requests a refund and raises an
 * invoice (which also needs the student and department lists, so User Management and Course/Batch
 * View). Cash confirmations and refund decisions check Approve inside their own panels. Admins are
 * never limited.
 */
export default function AdminBilling({ delegated = false }: { delegated?: boolean }) {
  const { toast } = useToast();
  const [newInvoiceOpen, setNewInvoiceOpen] = useState(false);
  // Keep the recent invoice page as the source for the default table and dashboard
  // totals. Search requests their own pages so a query never changes those totals.
  const { data: invoiceData, loading: invoicesLoading, error: invoicesError, reload: reloadInvoices } = useApiData(
    () => listInvoiceRows(toFrontendInvoice),
    { rows: INVOICES, totalCount: INVOICES.length },
    { rows: [], totalCount: 0 }
  );
  const invoices = invoiceData.rows;
  const truncated = invoiceData.totalCount > invoices.length;
  const live = apiEnabled();
  const [searchQuery, setSearchQuery] = useState("");
  const [searchPage, setSearchPage] = useState(1);
  const [searchVersion, setSearchVersion] = useState(0);
  const [searchResult, setSearchResult] = useState<{
    key: string;
    data: InvoiceRows<Invoice>;
    error: string | null;
  } | null>(null);
  const search = live ? searchQuery.trim() : "";
  const searchKey = JSON.stringify([search, searchPage, searchVersion]);
  const currentSearch = searchResult?.key === searchKey ? searchResult : null;

  useEffect(() => {
    if (!search) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const result = await listInvoices({ search, page: searchPage, pageSize: INVOICE_SEARCH_PAGE_SIZE });
        if (!cancelled) {
          setSearchResult({
            key: searchKey,
            data: { rows: result.items.map(toFrontendInvoice), totalCount: result.totalCount },
            error: null,
          });
        }
      } catch (err) {
        if (!cancelled) {
          setSearchResult({
            key: searchKey,
            data: { rows: [], totalCount: 0 },
            error: userMessage(err, "Couldn't search invoices."),
          });
        }
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [search, searchPage, searchKey]);

  function reload() {
    reloadInvoices();
    if (search) setSearchVersion((version) => version + 1);
  }

  const { hasPermission } = useSession();
  const allowed = (module: Parameters<typeof hasPermission>[0], action: Parameters<typeof hasPermission>[1]) =>
    !delegated || !apiEnabled() || hasPermission(module, action);
  const canRequestRefund = allowed("BillingFinance", "Create");
  const canRecordPayment = allowed("BillingFinance", "Edit");
  const canCreateInvoice = allowed("BillingFinance", "Create") && allowed("UserManagement", "View") && allowed("CourseBatchManagement", "View");
  const [detail, setDetail] = useState<Invoice | null>(null);
  const [pdfDownloading, setPdfDownloading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  // Record-payment (incl. confirming a parent's cash intent) state
  const [recording, setRecording] = useState(false);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<ApiPaymentMethod>("Cash");
  const [saving, setSaving] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [payConfirmOpen, setPayConfirmOpen] = useState(false);

  // Payment history + refund request state for the open invoice
  const [transactions, setTransactions] = useState<ApiPaymentTransaction[]>([]);
  const [transactionsLoading, setTransactionsLoading] = useState(false);
  const [refundTargetId, setRefundTargetId] = useState<string | null>(null);
  const [refundAmount, setRefundAmount] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [refundSubmitting, setRefundSubmitting] = useState(false);
  const [refundError, setRefundError] = useState<string | null>(null);
  const [refundBanner, setRefundBanner] = useState<string | null>(null);

  const balanceDue = detail ? detail.amount - (detail.amountPaid ?? 0) : 0;

  function openDetail(row: Invoice) {
    setDetail(row);
    setRecording(false);
    setPayError(null);
    setPayMethod("Cash");
    setPayAmount(String(row.amount - (row.amountPaid ?? 0)));
    setTransactions([]);
    setRefundTargetId(null);
    setRefundError(null);
    setRefundBanner(null);
  }

  useEffect(() => {
    if (!live || !detail?.apiId) return;
    let cancelled = false;
    setTransactionsLoading(true);
    listInvoiceTransactions(detail.apiId)
      .then((items) => {
        if (!cancelled) setTransactions(items);
      })
      .catch(() => {
        /* payment history just stays empty — the invoice detail itself still works */
      })
      .finally(() => {
        if (!cancelled) setTransactionsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [live, detail?.apiId]);

  function openRefundForm(transaction: ApiPaymentTransaction) {
    setRefundTargetId(transaction.id);
    // Rounded to paise: 1000.1 - 0.2 is 999.9000000000001 in floating point.
    setRefundAmount(String(Math.round((transaction.amount - transaction.alreadyRefunded) * 100) / 100));
    setRefundReason("");
    setRefundError(null);
  }

  async function submitRefund() {
    if (!refundTargetId || !detail?.apiId) return;
    const amount = Number(refundAmount);
    const target = transactions.find((t) => t.id === refundTargetId);
    const refundable = target ? Math.round((target.amount - target.alreadyRefunded) * 100) / 100 : 0;
    if (!Number.isFinite(amount) || amount <= 0) {
      setRefundError("Enter a valid amount.");
      return;
    }
    if (amount > refundable) {
      setRefundError(`Amount exceeds what's left to refund on this payment (${formatCurrency(refundable)}).`);
      return;
    }
    if (!refundReason.trim()) {
      setRefundError("A reason is required.");
      return;
    }
    setRefundSubmitting(true);
    setRefundError(null);
    try {
      await requestRefund({ paymentTransactionId: refundTargetId, amount, reason: refundReason.trim() });
      setRefundBanner(`Refund of ${formatCurrency(amount)} requested — awaiting approval.`);
      setRefundTargetId(null);
      const items = await listInvoiceTransactions(detail.apiId);
      setTransactions(items);
      toast({ variant: "success", title: "Refund requested", description: `${formatCurrency(amount)} awaiting approval.` });
    } catch (e) {
      const message = userMessage(e, "Couldn't request this refund.");
      setRefundError(message);
      toast({ variant: "error", title: "Couldn't request refund", description: message });
    } finally {
      setRefundSubmitting(false);
    }
  }

  async function downloadPdf() {
    if (!detail?.apiId) return;
    setPdfDownloading(true);
    setPdfError(null);
    try {
      await downloadInvoicePdf(detail.apiId, detail.id);
    } catch (err) {
      setPdfError(userMessage(err, "Couldn't download the invoice PDF."));
    } finally {
      setPdfDownloading(false);
    }
  }

  function reviewPayment() {
    const amount = Number(payAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setPayError("Enter a valid amount.");
      return;
    }
    if (amount > balanceDue) {
      setPayError(`Amount exceeds the balance due (${formatCurrency(balanceDue)}).`);
      return;
    }
    setPayError(null);
    setPayConfirmOpen(true);
  }

  async function submitPayment() {
    if (!detail?.apiId) return;
    const amount = Number(payAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setPayError("Enter a valid amount.");
      return;
    }
    if (amount > balanceDue) {
      setPayError(`Amount exceeds the balance due (${formatCurrency(balanceDue)}).`);
      return;
    }
    setSaving(true);
    setPayError(null);
    try {
      await recordPayment(detail.apiId, { amount, method: payMethod });
      await reload();
      setDetail(null);
      toast({ variant: "success", title: "Payment recorded", description: `${formatCurrency(amount)} recorded.` });
    } catch (e) {
      const message = userMessage(e, "Couldn't record the payment.");
      setPayError(message);
      toast({ variant: "error", title: "Couldn't record payment", description: message });
    } finally {
      setSaving(false);
    }
  }

  const totals = useMemo(() => {
    const paid = invoices.filter((i) => i.status === "paid").reduce((sum, i) => sum + i.amount, 0);
    const pending = invoices.filter((i) => i.status === "pending" || i.status === "partial");
    const overdue = invoices.filter((i) => i.status === "overdue");
    return {
      totalRevenue: paid,
      pendingAmount: pending.reduce((sum, i) => sum + i.amount, 0),
      pendingCount: pending.length,
      overdueAmount: overdue.reduce((sum, i) => sum + i.amount, 0),
      overdueCount: overdue.length,
    };
  }, [invoices]);

  const columns: DataTableColumn<Invoice>[] = useMemo(
    () => [
      {
        key: "id",
        header: "Invoice",
        sortable: true,
        accessor: (row) => row.id,
        render: (row) => (
          <div className="flex items-center gap-3">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
              style={{
                backgroundColor: `${DEPARTMENT_COLOR[row.department] ?? FALLBACK_DEPARTMENT_COLOR}1A`,
                color: DEPARTMENT_COLOR[row.department] ?? FALLBACK_DEPARTMENT_COLOR,
              }}
            >
              <FileText className="h-[18px] w-[18px]" />
            </span>
            <div>
              <p className="font-semibold text-foreground">{row.id}</p>
              <p className="text-xs text-muted-foreground">{row.childName}</p>
            </div>
          </div>
        ),
      },
      {
        key: "department",
        header: "Department",
        sortable: true,
        accessor: (row) => row.department,
        render: (row) => <Badge variant="outline">{row.department}</Badge>,
      },
      { key: "courseName", header: "Course", render: (row) => <span className="text-sm text-muted-foreground">{row.courseName}</span> },
      {
        key: "amount",
        header: "Amount",
        sortable: true,
        accessor: (row) => row.amount,
        render: (row) => <span className="text-sm font-semibold text-foreground">{formatCurrency(row.amount, row.currency)}</span>,
      },
      {
        key: "status",
        header: "Status",
        sortable: true,
        accessor: (row) => row.status,
        render: (row) => <FeeStatusBadge status={row.status} />,
      },
      {
        key: "issuedOn",
        header: "Issued",
        sortable: true,
        accessor: (row) => row.issuedOn,
        render: (row) => <span className="text-sm text-muted-foreground">{formatDate(row.issuedOn)}</span>,
      },
      {
        key: "dueOn",
        header: "Due",
        sortable: true,
        accessor: (row) => row.dueOn,
        render: (row) => <span className="text-sm text-muted-foreground">{formatDate(row.dueOn)}</span>,
      },
    ],
    []
  );

  return (
    <div>
      <PageHeader
        title="Billing & Finance"
        description="Track packages, invoices, receipts and refunds across every parent account."
        actions={apiEnabled() && canCreateInvoice ? <Button onClick={() => setNewInvoiceOpen(true)}><Plus className="h-4 w-4" />New invoice</Button> : undefined}
      />
      <NewInvoiceDialog open={newInvoiceOpen} onOpenChange={setNewInvoiceOpen} onCreated={() => reload()} />

      {live && invoicesError && (
        <InlineAlert variant="warning" className="mb-4">
          Could not load invoices ({invoicesError}) — the table below may be incomplete.{" "}
          <button type="button" className="underline" onClick={() => reload()}>
            Retry
          </button>
        </InlineAlert>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-3 [&>:first-child]:col-span-2 sm:[&>:first-child]:col-span-1">
        <KpiCard label="Total Revenue Collected" value={formatCurrency(totals.totalRevenue)} icon={MoneyIcon} tone="success" loading={invoicesLoading} />
        <KpiCard label="Pending Invoices" value={`${formatNumber(totals.pendingCount)} · ${formatCurrency(totals.pendingAmount)}`} icon={TimerReset} tone="warning" loading={invoicesLoading} />
        <KpiCard label="Overdue Invoices" value={`${formatNumber(totals.overdueCount)} · ${formatCurrency(totals.overdueAmount)}`} icon={AlertTriangle} tone="destructive" loading={invoicesLoading} />
      </div>

      {truncated && (
        // These KPIs are summed client-side over the rows actually loaded. Once the
        // invoice table outgrows one page they stop being whole-account figures, and a
        // money number that quietly means something narrower than its label is worse
        // than one that admits its scope.
        <p className="mt-3 text-xs text-muted-foreground">
          The totals above cover the {formatNumber(invoices.length)} loaded invoices out of {formatNumber(invoiceData.totalCount)}.
        </p>
      )}

      <Tabs defaultValue="action" className="mt-8">
        <TabsList>
          <TabsTrigger value="action">Needs Your Action</TabsTrigger>
          <TabsTrigger value="invoices">All Invoices</TabsTrigger>
        </TabsList>

        <TabsContent value="action" className="flex flex-col gap-8">
          <div>
            <h2 className="mb-3 text-sm font-medium text-muted-foreground">
              Pending Cash Confirmations
            </h2>
            <CashConfirmationsPanel />
          </div>
          <div>
            <h2 className="mb-3 text-sm font-medium text-muted-foreground">
              Pending Refund Requests
            </h2>
            <RefundRequestsPanel />
          </div>
        </TabsContent>

        <TabsContent value="invoices">
          <DataTable
            data={search ? currentSearch?.data.rows ?? [] : invoices}
            columns={columns}
            rowKey={(row) => row.id}
            searchPlaceholder="Search invoices by ID or student…"
            searchQuery={live ? searchQuery : undefined}
            onSearchChange={live ? (query) => {
              setSearchQuery(query);
              setSearchPage(1);
              if (query.trim() !== search) setSearchVersion((version) => version + 1);
            } : undefined}
            serverPagination={search ? {
              page: searchPage,
              pageSize: INVOICE_SEARCH_PAGE_SIZE,
              totalCount: currentSearch?.data.totalCount ?? 0,
              onPageChange: setSearchPage,
            } : undefined}
            loading={!!search && !currentSearch}
            onRowClick={openDetail}
            emptyTitle="No invoices yet"
            emptyDescription="Invoices are generated automatically from enrollments and subscriptions, or can be raised manually."
            error={search ? currentSearch?.error : live ? invoicesError : null}
            onRetry={reload}
          />
        </TabsContent>
      </Tabs>

      <InvoiceDetailDialog
        invoice={detail}
        onClose={() => setDetail(null)}
        footerActions={
          detail && (
            <>
              {/* Real GET /api/invoices/{id}/pdf now backs this — the org's own "Bill of
                  Supply" template, rendered server-side (QuestPDF). An earlier version of
                  this button had no endpoint behind it and just flipped its own label to
                  "Receipt Downloaded" without downloading anything; this replaces that. */}
              {live && detail.apiId && (
                <Button variant="outline" onClick={downloadPdf} disabled={pdfDownloading}>
                  {pdfDownloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
                  {pdfDownloading ? "Downloading…" : "Download PDF"}
                </Button>
              )}
              {live && detail.apiId && canRecordPayment && detail.status !== "paid" && detail.status !== "cancelled" && (
                recording ? (
                  <Button onClick={reviewPayment} disabled={saving}>
                    {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />} {saving ? "Recording…" : "Confirm payment"}
                  </Button>
                ) : (
                  <Button onClick={() => setRecording(true)}>
                    <MoneyIcon className="h-4 w-4" />
                    Record payment
                  </Button>
                )
              )}
            </>
          )
        }
      >
        {detail && (
          <>
              {live && detail.apiId && (transactionsLoading || transactions.length > 0) && (
                <div className="mt-4 flex flex-col gap-2">
                  <p className="text-xs font-medium text-muted-foreground">Payments</p>
                  {transactionsLoading ? (
                    <p className="text-sm text-muted-foreground">Loading payment history…</p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {transactions.map((t) => {
                        const refundable = t.amount - t.alreadyRefunded;
                        return (
                          <div
                            key={t.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm"
                          >
                            <div>
                              <p className="font-medium text-foreground">
                                {formatCurrency(t.amount)}
                                {t.method ? ` · ${t.method}` : ""}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {t.paidAtUtc ? formatDate(t.paidAtUtc.slice(0, 10)) : "—"}
                                {t.receiptNumber ? ` · ${t.receiptNumber}` : ""}
                                {t.alreadyRefunded > 0 ? ` · ${formatCurrency(t.alreadyRefunded)} refunded` : ""}
                              </p>
                            </div>
                            {canRequestRefund && refundable > 0 && refundTargetId !== t.id && (
                              <Button size="sm" variant="outline" onClick={() => openRefundForm(t)}>
                                <Undo2 className="h-3.5 w-3.5" />
                                Refund
                              </Button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {refundTargetId && (
                    <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-4">
                      <p className="text-sm font-semibold text-foreground">Request refund</p>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5">
                          <Label htmlFor="refund-amount">Amount</Label>
                          <Input placeholder="Enter amount"
                            id="refund-amount"
                            type="number"
                            min="0"
                            value={refundAmount}
                            onChange={(e) => setRefundAmount(e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="refund-reason">Reason</Label>
                        <Textarea
                          id="refund-reason"
                          rows={2}
                          value={refundReason}
                          onChange={(e) => setRefundReason(e.target.value)}
                          placeholder="Why is this being refunded?"
                        />
                      </div>
                      {refundError && <p className="text-sm font-medium text-destructive">{refundError}</p>}
                      <div className="flex items-center gap-2">
                        <Button size="sm" disabled={refundSubmitting} onClick={submitRefund}>
                          {refundSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />} {refundSubmitting ? "Requesting…" : "Submit refund request"}
                        </Button>
                        <Button size="sm" variant="ghost" disabled={refundSubmitting} onClick={() => setRefundTargetId(null)}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}

                  {refundBanner && <p className="text-sm font-medium text-success">{refundBanner}</p>}
                </div>
              )}

              {recording && canRecordPayment && (
                <div className="mt-4 flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-4">
                  <p className="text-sm font-semibold text-foreground">Record / confirm payment</p>
                  <p className="text-xs text-muted-foreground">
                    Use this to confirm a parent's cash payment or log any manual payment. The invoice updates immediately
                    and the parent's dashboard reflects it.
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="pay-amount">Amount</Label>
                      <Input placeholder="Enter amount"
                        id="pay-amount"
                        type="number"
                        min="0"
                        max={balanceDue}
                        value={payAmount}
                        onChange={(e) => setPayAmount(e.target.value)}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="pay-method">Method</Label>
                      <Select value={payMethod} onValueChange={(v) => setPayMethod(v as ApiPaymentMethod)}>
                        <SelectTrigger id="pay-method">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {PAYMENT_METHODS.map((m) => (
                            <SelectItem key={m.value} value={m.value}>
                              {m.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  {payError && <p className="text-sm font-medium text-destructive">{payError}</p>}
                </div>
              )}

              {pdfError && <p className="mt-2 text-sm font-medium text-destructive">{pdfError}</p>}
          </>
        )}
      </InvoiceDetailDialog>

      <ConfirmDialog
        open={payConfirmOpen}
        onOpenChange={setPayConfirmOpen}
        title="Record this payment?"
        description={`${formatCurrency(Number(payAmount) || 0)} via ${payMethod} will be applied to ${detail?.id ?? "this invoice"} immediately, updating the balance and the parent's dashboard. This can't be undone from here.`}
        confirmLabel="Record payment"
        onConfirm={submitPayment}
      />
    </div>
  );
}
