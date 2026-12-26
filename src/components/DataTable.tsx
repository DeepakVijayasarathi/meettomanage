import { compareNames } from "@/lib/naturalOrder";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { cn } from "@/lib/utils";

export interface DataTableColumn<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  accessor?: (row: T) => string | number;
  sortable?: boolean;
  className?: string;
  headClassName?: string;
}

interface DataTableProps<T> {
  data: T[];
  columns: DataTableColumn<T>[];
  rowKey: (row: T) => string;
  searchPlaceholder?: string;
  /** Hide the built-in search when the parent already provides server-side search. */
  hideSearch?: boolean;
  searchFn?: (row: T, query: string) => boolean;
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  loading?: boolean;
  toolbar?: ReactNode;
  onRowClick?: (row: T) => void;
  pageSize?: number;
  emptyTitle?: string;
  emptyDescription?: string;
  /**
   * Opt-in row selection for bulk actions — off by default, so every existing
   * DataTable consumer is unaffected unless it passes these. The selection set is
   * owned by the caller (keyed by rowKey) so each screen decides what "bulk action"
   * means for its own data; DataTable only renders the checkboxes and the toolbar slot.
   */
  selectable?: boolean;
  selectedKeys?: Set<string>;
  onSelectionChange?: (keys: Set<string>) => void;
  /** Rendered in the toolbar row whenever at least one row is selected. */
  bulkActions?: ReactNode;
  /**
   * Opt-in server-driven pagination. When passed, `data` is one already-fetched page:
   * DataTable stops slicing it and the footer's page buttons call `onPageChange` instead
   * of moving a local index. Everything else stays as-is, so tables that hold their whole
   * list in memory are untouched.
   *
   * Search and sort still run client-side, over the page in hand — a table too large to
   * hold in the browser is exactly the one that can't sort rows it hasn't loaded, and
   * pretending otherwise would be worse than scoping it visibly to the current page.
   */
  serverPagination?: {
    page: number;
    pageSize: number;
    totalCount: number;
    onPageChange: (page: number) => void;
  };
  /**
   * Opt-in: when set (and there are no rows to show), the table body renders ErrorState
   * instead of the ordinary "no records" EmptyState — distinguishing "the fetch that would
   * have filled this table failed" from "the fetch succeeded and there's genuinely nothing
   * here." Off by default, so every existing DataTable consumer is unaffected unless it
   * passes this. If `data` is non-empty despite `error` being set (a reload failed but the
   * previous successful page is still in hand), the table renders normally — there's more
   * value in showing the stale-but-real rows than blanking them out to an error screen.
   */
  error?: string | null;
  /** Surfaced as ErrorState's Retry action — typically the same reload()/refetch the caller already passes to useApiData. */
  onRetry?: () => void;
}

export function DataTable<T>({
  data,
  columns,
  rowKey,
  searchPlaceholder = "Search…",
  hideSearch = false,
  searchFn,
  searchQuery,
  onSearchChange,
  loading,
  toolbar,
  onRowClick,
  pageSize = 8,
  emptyTitle = "No records found",
  emptyDescription = "Try adjusting your search or filters.",
  selectable,
  selectedKeys,
  onSelectionChange,
  bulkActions,
  serverPagination,
  error,
  onRetry,
}: DataTableProps<T>) {
  const [localQuery, setQuery] = useState("");
  const query = searchQuery ?? localQuery;
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);
  const [page, setPage] = useState(1);
  const selection = selectedKeys ?? new Set<string>();

  // A wide table (many columns, or an action column with 2-3 buttons) routinely runs
  // past the viewport on a real laptop, not just a phone — DataTable already scrolls it
  // horizontally instead of clipping, but a plain scrollbar at the very bottom of a tall
  // page is easy to miss entirely, silently hiding the last column's actions. These two
  // edge fades make "there's more this way" visible at a glance, and disappear once
  // there's nothing left to scroll to (including for a table that was never wide enough
  // to scroll in the first place).
  // The bordered/rounded box below is only the visual frame — the shared <Table>
  // primitive wraps its own <table> in its own "overflow-x-auto w-full" div, so
  // *that* inner div (found via the <table> element's parentElement, since Table
  // only forwards a ref to the <table> itself) is the element that actually gains
  // a scrollbar once the table's natural width exceeds it. The frame div matches
  // it exactly in width either way, so it's still the right place to anchor the
  // two edge-fade overlays below.
  const frameRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const [scrollShadow, setScrollShadow] = useState({ left: false, right: false });

  function updateScrollShadow() {
    const el = tableRef.current?.parentElement;
    if (!el) return;
    setScrollShadow({
      left: el.scrollLeft > 1,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
    });
  }

  // Listener/observer are only ever attached once — mount-only deps are correct here.
  useEffect(() => {
    const el = tableRef.current?.parentElement;
    if (!el) return;
    updateScrollShadow();
    el.addEventListener("scroll", updateScrollShadow, { passive: true });
    // Two different things can change which way is scrollable: the container's own
    // width (sidebar collapse, window resize) and the table's content width (a new
    // page of rows, a column added/removed) — the latter doesn't touch the
    // container's box size at all, so the <table> itself needs its own observed target too.
    const observer = new ResizeObserver(updateScrollShadow);
    observer.observe(el);
    if (tableRef.current) observer.observe(tableRef.current);
    return () => {
      el.removeEventListener("scroll", updateScrollShadow);
      observer.disconnect();
    };
  }, []);

  function toggleRow(key: string, checked: boolean) {
    const next = new Set(selection);
    if (checked) next.add(key);
    else next.delete(key);
    onSelectionChange?.(next);
  }

  function toggleAllRows(rows: T[], checked: boolean) {
    const next = new Set(selection);
    for (const row of rows) {
      const key = rowKey(row);
      if (checked) next.add(key);
      else next.delete(key);
    }
    onSelectionChange?.(next);
  }

  // Trimmed before matching: a name pasted from an email or a spreadsheet almost always
  // carries a leading/trailing space, and an untrimmed substring match turned that into a
  // flat "No results" for a row that is plainly on screen.
  const trimmedQuery = query.trim();

  const filtered = useMemo(() => {
    if (!trimmedQuery || onSearchChange) return data;
    if (searchFn) return data.filter((row) => searchFn(row, trimmedQuery));
    return data.filter((row) => JSON.stringify(row).toLowerCase().includes(trimmedQuery.toLowerCase()));
  }, [data, trimmedQuery, searchFn, onSearchChange]);

  const sorted = useMemo(() => {
    if (!sort) return filtered;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.accessor) return filtered;
    const copy = [...filtered];
    copy.sort((a, b) => {
      const av = col.accessor!(a);
      const bv = col.accessor!(b);
      if (typeof av === "number" && typeof bv === "number") return sort.dir === "asc" ? av - bv : bv - av;
      return sort.dir === "asc" ? compareNames(String(av), String(bv)) : compareNames(String(bv), String(av));
    });
    return copy;
  }, [filtered, sort, columns]);

  const effectivePageSize = serverPagination?.pageSize ?? pageSize;
  const totalItems = serverPagination?.totalCount ?? sorted.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / effectivePageSize));
  // In server mode the page number is owned by the caller and `sorted` already is that
  // page, so there is nothing left to slice locally.
  const clampedPage = serverPagination ? serverPagination.page : Math.min(page, totalPages);
  const pageRows = serverPagination ? sorted : sorted.slice((clampedPage - 1) * pageSize, clampedPage * pageSize);
  const goToPage = serverPagination ? serverPagination.onPageChange : setPage;
  const firstRowIndex = (clampedPage - 1) * effectivePageSize + 1;
  // How many rows this server page holds when nothing has narrowed it — the full page
  // size, or whatever is left over on the last one.
  const serverPageFill = serverPagination
    ? Math.min(effectivePageSize, Math.max(0, totalItems - (clampedPage - 1) * effectivePageSize))
    : 0;
  // A server page can be narrowed either by this table's search box or by a filter the
  // caller already applied to `data` (a toolbar Select, say). Either way the visible rows
  // stop being the contiguous "26–50" slice the range implies — and at zero rows the range
  // inverts outright ("Showing 26–25 of 50"). Count what's on screen instead.
  const narrowedPage = !!serverPagination && sorted.length !== serverPageFill;

  function toggleSort(key: string) {
    setSort((prev) => {
      if (prev?.key !== key) return { key, dir: "asc" };
      if (prev.dir === "asc") return { key, dir: "desc" };
      return null;
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {(!hideSearch || toolbar || (selectable && selection.size > 0)) && <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {/* sm:max-w-md (not sm:max-w-sm/384px, nor the old max-w-xs/320px): the longest
            real placeholder in use, "Search parents by name, email or their child's
            name…", still overflowed max-w-sm by ~20px (measured: 354.9px of text in
            333.8px of available padding-adjusted width) — same hard-clip-mid-word-on-
            first-paint symptom the max-w-sm bump was meant to fix, just past its margin. */}
        {!hideSearch && <div className="relative w-full sm:max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
              onSearchChange?.(e.target.value);
            }}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder ?? "Search"}
            className="pl-9"
          />
        </div>}
        {(toolbar || (selectable && selection.size > 0)) && (
          <div className="flex flex-wrap items-center gap-2">
            {selectable && selection.size > 0 ? (
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-accent px-3 py-1.5">
                <span className="text-xs font-semibold text-accent-foreground">{selection.size} selected</span>
                {bulkActions}
                <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => onSelectionChange?.(new Set())}>
                  Clear
                </Button>
              </div>
            ) : (
              toolbar
            )}
          </div>
        )}
      </div>}

      {loading ? (
        <div role="status" aria-label="Loading results" className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
          <div className="h-10 border-b border-border bg-muted/60" />
          {Array.from({ length: Math.min(effectivePageSize, 6) }, (_, row) => (
            <div key={row} className="flex items-center gap-4 border-b border-border/70 px-4 py-3.5 last:border-0">
              <Skeleton className="h-4 w-2/5 sm:w-1/4" />
              {columns.slice(1, 5).map((col) => <Skeleton key={col.key} className="hidden h-4 flex-1 sm:block" />)}
              <Skeleton className="ml-auto h-4 w-16" />
            </div>
          ))}
        </div>
      ) : sorted.length === 0 ? (
        error ? (
          // The fetch that would have filled this table failed — not "genuinely empty."
          // A search query narrowing an error state to 0 rows isn't a meaningful distinction
          // (there was nothing successfully loaded to search in the first place), so this
          // takes priority over the "no results for {query}" branch below.
          <ErrorState onRetry={onRetry} />
        ) : (
          // A search that simply matched nothing shouldn't reuse the page's "no data
          // exists at all" copy (e.g. "No demos scheduled yet") — that reads as if the
          // list is genuinely empty rather than just filtered, which is misleading once
          // real rows exist. Only fall back to the caller's empty copy when there's no
          // active query, i.e. the table really has no data.
          <EmptyState
            icon={Search}
            title={trimmedQuery ? `No results for "${trimmedQuery}"` : emptyTitle}
            description={trimmedQuery ? "Try a different search term, or clear the search to see everything." : emptyDescription}
          />
        )
      ) : (
        <>
          {/* Mobile: a horizontally-scrolling table is unusable on a phone (every column but
              the first two ends up hidden off-screen with no affordance to reach it) — below
              sm, each row becomes a card instead. Column defs are reused as-is (header + render),
              so every DataTable consumer gets this for free with no per-screen change. */}
          <div className="flex flex-col gap-3 sm:hidden">
            {pageRows.map((row) => {
              const [primary, ...rest] = columns;
              // An actions column conventionally has no header text (e.g. header: "") —
              // give it its own row at the bottom instead of a blank ": value" label.
              const detailCols = rest.filter((c) => c.header);
              const actionCols = rest.filter((c) => !c.header);
              return (
                <div
                  key={rowKey(row)}
                  onClick={() => onRowClick?.(row)}
                  // A bare onClick div is mouse/pointer-only — several screens have no
                  // separate action button and rely on the row itself as the only way in
                  // (e.g. admin Enrollments/Users/Billing), which made those unreachable
                  // by keyboard entirely. tabIndex + Enter/Space closes that.
                  // No role="button" though: the row holds its own buttons (Edit, Show PIN…), and a button
                  // inside a button is unusable for screen readers. It stays focusable and opens on
                  // Enter/Space — but only when the row itself is focused, so those inner buttons
                  // keep working from the keyboard instead of opening the row.
                  tabIndex={onRowClick ? 0 : undefined}
                  onKeyDown={
                    onRowClick
                      ? (e) => {
                          if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                            e.preventDefault();
                            onRowClick(row);
                          }
                        }
                      : undefined
                  }
                  className={cn(
                    "rounded-xl border border-border bg-card p-4 shadow-card",
                    onRowClick && "cursor-pointer active:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  )}
                >
                  <div className="flex items-start gap-2">
                    {selectable && (
                      <div className="pt-0.5" onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          aria-label="Select row"
                          checked={selection.has(rowKey(row))}
                          onCheckedChange={(checked) => toggleRow(rowKey(row), checked === true)}
                        />
                      </div>
                    )}
                    {primary && <div className={cn("min-w-0 flex-1 text-sm", primary.className)}>{primary.render(row)}</div>}
                  </div>
                  {detailCols.length > 0 && (
                    <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-border pt-3">
                      {detailCols.map((col) => (
                        <div key={col.key} className="min-w-0">
                          <dt className="text-xs text-muted-foreground">{col.header}</dt>
                          <dd className={cn("mt-0.5 text-sm", col.className)}>{col.render(row)}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  {actionCols.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3" onClick={(e) => e.stopPropagation()}>
                      {actionCols.map((col) => (
                        <div key={col.key}>{col.render(row)}</div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div ref={frameRef} className="relative hidden overflow-hidden rounded-xl border border-border bg-card shadow-card sm:block">
            {/* Edge fades: pointer-events-none so they never intercept clicks/scroll on
                the real content underneath, and sized to roughly a column's worth of
                width so they read as "content continues" rather than a stray line. */}
            <div
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute inset-y-0 left-0 z-10 w-8 bg-gradient-to-r from-card to-transparent transition-opacity duration-150",
                scrollShadow.left ? "opacity-100" : "opacity-0"
              )}
            />
            <div
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute inset-y-0 right-0 z-10 w-8 bg-gradient-to-l from-card to-transparent transition-opacity duration-150",
                scrollShadow.right ? "opacity-100" : "opacity-0"
              )}
            />
            <Table ref={tableRef}>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  {selectable && (
                    <TableHead className="w-10">
                      {/* Selects every row matching the current search/sort — not just this
                          page — so a bulk action (e.g. "Resend credentials") can target the
                          whole filtered list without paging through it first. Indeterminate
                          when some but not all matching rows are selected (e.g. after paging
                          away with only this page's rows picked). */}
                      <Checkbox
                        aria-label="Select all matching rows"
                        checked={
                          sorted.length === 0
                            ? false
                            : sorted.every((row) => selection.has(rowKey(row)))
                              ? true
                              : sorted.some((row) => selection.has(rowKey(row)))
                                ? "indeterminate"
                                : false
                        }
                        onCheckedChange={(checked) => toggleAllRows(sorted, checked === true)}
                      />
                    </TableHead>
                  )}
                  {columns.map((col) => (
                    <TableHead
                      key={col.key}
                      className={col.headClassName}
                      aria-sort={col.sortable ? (sort?.key === col.key ? (sort.dir === "asc" ? "ascending" : "descending") : "none") : undefined}
                    >
                      {col.sortable ? (
                        <button
                          type="button"
                          onClick={() => toggleSort(col.key)}
                          className="-mx-1 inline-flex items-center gap-1 rounded px-1 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {col.header}
                          {sort?.key === col.key ? (
                            sort.dir === "asc" ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />
                          ) : (
                            <ArrowUpDown className="h-3.5 w-3.5 opacity-40" />
                          )}
                        </button>
                      ) : (
                        col.header
                      )}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageRows.map((row) => (
                  <TableRow
                    key={rowKey(row)}
                    onClick={() => onRowClick?.(row)}
                    // See the card view above: focusable without role="button", and keys only act on the row itself.
                    tabIndex={onRowClick ? 0 : undefined}
                    onKeyDown={
                      onRowClick
                        ? (e) => {
                            if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                              e.preventDefault();
                              onRowClick(row);
                            }
                          }
                        : undefined
                    }
                    className={cn(onRowClick && "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset")}
                  >
                    {selectable && (
                      <TableCell className="w-10" onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          aria-label={`Select row`}
                          checked={selection.has(rowKey(row))}
                          onCheckedChange={(checked) => toggleRow(rowKey(row), checked === true)}
                        />
                      </TableCell>
                    )}
                    {columns.map((col) => (
                      <TableCell key={col.key} className={col.className}>
                        {col.render(row)}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      {/* In server mode the footer stays up even when the loaded page filters down to
          nothing — otherwise a search that matches no row on page 3 would strand the
          user there with no way back. */}
      {!loading && (sorted.length > 0 || (serverPagination && totalItems > 0)) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>
            {narrowedPage
              ? `Showing ${sorted.length} matching on this page`
              : `Showing ${firstRowIndex}–${firstRowIndex + pageRows.length - 1} of ${totalItems}`}
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              disabled={clampedPage <= 1}
              // Steps from clampedPage, not the raw `page`: an external filter (a toolbar
              // Select, not the search box) can shrink the list while `page` still points
              // past the new last page, and decrementing that stale number landed back on
              // the same clamped page — Previous looked broken until you clicked it twice.
              onClick={() => goToPage(clampedPage - 1)}
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="px-1 text-xs font-medium">
              Page {clampedPage} / {totalPages}
            </span>
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              disabled={clampedPage >= totalPages}
              onClick={() => goToPage(clampedPage + 1)}
              aria-label="Next page"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
