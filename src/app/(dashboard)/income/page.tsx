"use client";

import { useEffect, useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAuthStore } from "@/stores/auth-store";
import { onSnapshotListener, deleteDocument, adjustWalletBalance, where, orderBy } from "@/lib/firebase/firestore";
import { deleteUserAttachment } from "@/lib/firebase/storage";
import { formatCurrency } from "@/lib/utils";
import {
  formatSafeDate,
  compareDatesDesc,
  compareDatesAsc,
  getISTDayRangeBounds,
  isWithinISTBounds,
  toSafeDate,
} from "@/lib/date-utils";
import { calculateIncomeBreakdown } from "@/lib/financial-calculations";
import { useCurrentISTMonth } from "@/hooks/use-current-month";
import { Income } from "@/types";
import { INCOME_SOURCES } from "@/lib/constants";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading-skeleton";
import { IncomeForm } from "@/components/income/income-form";
import { ModuleExportButtons } from "@/components/shared/module-export-buttons";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Plus,
  Search,
  Filter,
  ArrowUpDown,
  MoreVertical,
  Edit2,
  Trash2,
  Calendar as CalendarIcon,
  CalendarDays,
  History,
  TrendingUp,
  Paperclip,
  Repeat,
  Wallet as WalletIcon,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { format } from "date-fns";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";

function IncomeContent() {
  const { user, profile } = useAuthStore();
  const searchParams = useSearchParams();
  const action = searchParams.get("action");
  const currentMonth = useCurrentISTMonth();
  const [loadedMonthKey, setLoadedMonthKey] = useState<string | null>(null);
  const loading = loadedMonthKey !== currentMonth.monthKey;
  const [incomes, setIncomes] = useState<Income[]>([]);

  // Dialog States
  const [formOpen, setFormOpen] = useState(action === "add");
  const [selectedIncome, setSelectedIncome] = useState<Income | null>(null);
  const [visibleCount, setVisibleCount] = useState(20);

  // Search & Filter States
  const [search, setSearch] = useState("");
  const [selectedSource, setSelectedSource] = useState<string>("all");
  const [sortOption, setSortOption] = useState<string>("date-desc");

  // Optional intra-month Date Range States
  const [dateRange, setDateRange] = useState<{ from: Date | undefined; to: Date | undefined }>({
    from: undefined,
    to: undefined,
  });

  // Load Real-time Current Month Income (IST boundaries)
  useEffect(() => {
    if (!user) return;

    const unsubscribe = onSnapshotListener(
      user.uid,
      "income",
      (docs) => {
        const monthOnly = (docs as Income[]).filter((i) =>
          isWithinISTBounds(i.date, currentMonth.start, currentMonth.endExclusive)
        );
        setIncomes(monthOnly);
        setLoadedMonthKey(currentMonth.monthKey);
      },
      [
        where("date", ">=", currentMonth.startTimestamp),
        where("date", "<", currentMonth.endTimestamp),
        orderBy("date", "desc"),
      ]
    );

    return () => unsubscribe();
  }, [user, currentMonth]);

  const handleDelete = async (income: Income) => {
    if (!user) return;

    if (confirm("Are you sure you want to delete this income?")) {
      try {
        await deleteDocument(user.uid, "income", income.id);
        if (income.walletId) {
          await adjustWalletBalance(user.uid, income.walletId, -(Number(income.amount) || 0));
        }
        if (income.attachment?.path) {
          await deleteUserAttachment(income.attachment.path);
        }
        toast.success("Income deleted successfully");
      } catch (err) {
        console.error(err);
        toast.error("Failed to delete income");
      }
    }
  };

  const handleEdit = (income: Income) => {
    setSelectedIncome(income);
    setFormOpen(true);
  };

  const handleAddNew = () => {
    setSelectedIncome(null);
    setFormOpen(true);
  };

  // Current month source summaries
  const { total: totalEarnings, bySource: sourceBreakdown } = calculateIncomeBreakdown(incomes);

  // Filter & Sort within the current month
  const filteredIncomes = incomes
    .filter((i) => {
      const matchesSearch =
        (i.notes || "").toLowerCase().includes(search.toLowerCase()) ||
        (i.source || "").toLowerCase().includes(search.toLowerCase());

      const matchesSource = selectedSource === "all" || i.source === selectedSource;

      let matchesDate = true;
      if (dateRange.from && dateRange.to) {
        const customBounds = getISTDayRangeBounds(dateRange.from, dateRange.to);
        matchesDate = isWithinISTBounds(i.date, customBounds.start, customBounds.endExclusive);
      }

      return matchesSearch && matchesSource && matchesDate;
    })
    .sort((a, b) => {
      if (sortOption === "date-desc") return compareDatesDesc(a.date, b.date);
      if (sortOption === "date-asc") return compareDatesAsc(a.date, b.date);
      if (sortOption === "amount-desc") return b.amount - a.amount;
      if (sortOption === "amount-asc") return a.amount - b.amount;
      return 0;
    });

  const getSourceIcon = (source: string) => {
    const match = INCOME_SOURCES.find((s) => s.value === source);
    return match ? match.icon : "💰";
  };

  const getSourceLabel = (source: string) => {
    const match = INCOME_SOURCES.find((s) => s.value === source);
    return match ? match.label : "Other";
  };

  return (
    <>
      <PageHeader
        title="Income"
        description={`Showing cash inflows for ${currentMonth.label}. Access past months in Reports.`}
        action={
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <Badge
              variant="outline"
              className="rounded-xl px-3 py-1.5 text-xs font-semibold border-emerald-500/25 bg-emerald-500/10 text-emerald-500 flex items-center gap-1.5"
            >
              <CalendarDays className="h-3.5 w-3.5" />
              {currentMonth.label}
            </Badge>
            <Link
              href="/reports"
              className="inline-flex items-center justify-center rounded-xl border border-border bg-card hover:bg-accent px-3 py-2 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
            >
              <History className="mr-1.5 h-3.5 w-3.5" />
              Past Months
            </Link>
            <ModuleExportButtons
              testIdPrefix="income"
              buildTable={() => ({
                title: "Income Ledger",
                subtitle: "Monthly cash inflows and sources",
                userName: profile?.fullName || user?.email || "Budgetly User",
                periodLabel: currentMonth.label,
                summaryMetrics: [
                  { label: "Total Income", value: `${totalEarnings}`, numericAmount: totalEarnings },
                  { label: "Entries", value: `${filteredIncomes.length}` },
                ],
                headers: ["Date (IST)", "Source", "Wallet", "Amount (INR)", "Notes"],
                rows: filteredIncomes.map((i) => [
                  formatSafeDate(i.date, "yyyy-MM-dd HH:mm"),
                  i.source,
                  i.walletName || "Unassigned",
                  i.amount,
                  i.notes || "-",
                ]),
                filenamePrefix: "budgetly_income",
              })}
            />
            <Button
              onClick={handleAddNew}
              data-testid="income-add-btn"
              className="rounded-xl bg-primary hover:bg-primary/95 shadow-sm flex-1 sm:flex-initial"
            >
              <Plus className="mr-2 h-4 w-4" /> Add Income
            </Button>
          </div>
        }
      />

      {loading ? (
        <ListSkeleton rows={8} />
      ) : (
        <div className="space-y-6">
          {/* Current Month Summary & Source Quick Metrics */}
          <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2 select-none">
            <Card className="glass-card border-emerald-500/25 bg-gradient-to-br from-emerald-500/10 via-transparent to-transparent min-w-[180px] p-4 shrink-0">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                  {currentMonth.label} Total
                </span>
                <TrendingUp className="h-4 w-4 text-emerald-500" />
              </div>
              <p className="text-lg font-black text-emerald-500 mt-2">
                {formatCurrency(totalEarnings)}
              </p>
              <Badge
                variant="secondary"
                className="text-[9px] mt-2 bg-emerald-500/10 text-emerald-500 border-none"
              >
                {incomes.length} {incomes.length === 1 ? "entry" : "entries"}
              </Badge>
            </Card>

            {sourceBreakdown.map((src) => (
              <Card
                key={src.key}
                className="glass-card border-border min-w-[140px] p-4 shrink-0 hover:border-emerald-500/20 transition-all"
              >
                <span className="text-xl">{src.icon}</span>
                <h3 className="text-xs font-semibold text-muted-foreground mt-2 capitalize">
                  {src.label}
                </h3>
                <p className="text-sm font-bold text-emerald-500 mt-1">
                  {formatCurrency(src.amount)}
                </p>
                <Badge
                  variant="secondary"
                  className="text-[9px] mt-2 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/15 border-none"
                >
                  {src.percentage}% of total
                </Badge>
              </Card>
            ))}
          </div>

          {/* Search, Filter, Sort Row */}
          <div className="flex flex-col sm:flex-row gap-3 items-center">
            <div className="relative w-full sm:flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder={`Search ${currentMonth.label} income...`}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 bg-card border-input rounded-xl"
              />
            </div>

            <Select value={selectedSource} onValueChange={(val) => setSelectedSource(val || "all")}>
              <SelectTrigger className="w-full sm:w-[160px] bg-card border-input rounded-xl">
                <Filter className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
                <SelectValue placeholder="Source" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Sources</SelectItem>
                {INCOME_SOURCES.map((src) => (
                  <SelectItem key={src.value} value={src.value}>
                    {src.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={sortOption} onValueChange={(val) => setSortOption(val || "date-desc")}>
              <SelectTrigger className="w-full sm:w-[160px] bg-card border-input rounded-xl">
                <ArrowUpDown className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
                <SelectValue placeholder="Sort By" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="date-desc">Newest First</SelectItem>
                <SelectItem value="date-asc">Oldest First</SelectItem>
                <SelectItem value="amount-desc">Highest Amount</SelectItem>
                <SelectItem value="amount-asc">Lowest Amount</SelectItem>
              </SelectContent>
            </Select>

            <Popover>
              <PopoverTrigger
                render={
                  <Button
                    variant="outline"
                    className="w-full sm:w-auto rounded-xl border-input bg-card hover:bg-accent text-xs"
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {dateRange.from && dateRange.to
                      ? `${format(dateRange.from, "LLL dd")} - ${format(dateRange.to, "LLL dd")}`
                      : "Filter Days"}
                  </Button>
                }
              />
              <PopoverContent className="w-auto p-0 border-border" align="end">
                <div className="p-3 border-b border-border bg-card flex gap-2">
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() =>
                      setDateRange({
                        from: currentMonth.start,
                        to: new Date(currentMonth.endExclusive.getTime() - 1),
                      })
                    }
                  >
                    Full Month
                  </Button>
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => setDateRange({ from: undefined, to: undefined })}
                  >
                    Clear
                  </Button>
                </div>
                <Calendar
                  mode="range"
                  selected={{ from: dateRange.from, to: dateRange.to }}
                  onSelect={(range) => setDateRange({ from: range?.from, to: range?.to })}
                  className="bg-card text-foreground"
                />
              </PopoverContent>
            </Popover>
          </div>

          {/* Income Output */}
          {filteredIncomes.length === 0 ? (
            <EmptyState
              title={
                incomes.length === 0
                  ? `No income recorded for ${currentMonth.label} yet.`
                  : "No results found"
              }
              description={
                incomes.length === 0
                  ? "Start by adding your first income entry. Historical records remain available in Reports."
                  : `No income in ${currentMonth.label} matches your current search or filter criteria.`
              }
              actionLabel={incomes.length === 0 ? "Add Income" : undefined}
              onAction={incomes.length === 0 ? handleAddNew : undefined}
            />
          ) : (
            <Card className="glass-card border-border">
              <CardContent className="p-0">
                <div className="divide-y divide-border/60">
                  <AnimatePresence initial={false}>
                    {filteredIncomes.slice(0, visibleCount).map((income) => (
                      <motion.div
                        key={income.id}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="flex items-center justify-between p-4 hover:bg-accent/40 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-9 w-9 rounded-xl bg-background border border-border flex items-center justify-center text-base shadow-sm shrink-0">
                            {getSourceIcon(income.source)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className="text-sm font-semibold capitalize text-foreground truncate">
                                {getSourceLabel(income.source)}
                              </p>
                              {income.walletName && (
                                <Badge variant="outline" className="text-[9px] px-1.5 py-0 gap-1">
                                  <WalletIcon className="h-2.5 w-2.5" />
                                  {income.walletName}
                                </Badge>
                              )}
                              {income.isRecurring && (
                                <Badge variant="secondary" className="text-[9px] px-1.5 py-0 gap-1 bg-emerald-500/10 text-emerald-500 border-none">
                                  <Repeat className="h-2.5 w-2.5" />
                                  {income.recurrenceFrequency || "Recurring"}
                                </Badge>
                              )}
                              {income.attachment?.url && (
                                <a
                                  href={income.attachment.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-0.5 text-[9px] px-1.5 py-0.5 rounded bg-secondary text-foreground hover:text-primary"
                                >
                                  <Paperclip className="h-2.5 w-2.5" /> Doc
                                </a>
                              )}
                            </div>
                            <p className="text-[11px] text-muted-foreground truncate leading-relaxed">
                              {income.notes || formatSafeDate(income.date, "MMMM dd, yyyy")}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-4">
                          <div className="flex flex-col items-end">
                            <span className="text-sm font-bold tracking-tight text-emerald-500">
                              +{formatCurrency(income.amount)}
                            </span>
                            {income.currency && income.currency !== "INR" && income.originalAmount && (
                              <span className="text-[9px] text-muted-foreground">
                                ({income.currency} {income.originalAmount})
                              </span>
                            )}
                            <span className="text-[10px] text-muted-foreground">
                              {formatSafeDate(income.date, "MMM dd, hh:mm a")}
                            </span>
                          </div>

                          <DropdownMenu>
                            <DropdownMenuTrigger
                              render={<Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg" />}
                            >
                              <MoreVertical className="h-4 w-4 text-muted-foreground" />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-[140px] premium-dropdown">
                              <DropdownMenuItem
                                onClick={() => handleEdit(income)}
                                className="flex items-center gap-2 cursor-pointer text-sm"
                              >
                                <Edit2 className="h-3.5 w-3.5" /> Edit
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => handleDelete(income)}
                                className="flex items-center gap-2 text-destructive cursor-pointer hover:bg-destructive/10 text-sm"
                              >
                                <Trash2 className="h-3.5 w-3.5" /> Delete
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
                {filteredIncomes.length > visibleCount && (
                  <div className="p-3 border-t border-border/60 flex justify-center">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setVisibleCount((c) => c + 20)}
                      className="text-xs text-primary"
                    >
                      Load more ({filteredIncomes.length - visibleCount} remaining)
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Form Dialog Modal */}
      <IncomeForm
        open={formOpen}
        onOpenChange={setFormOpen}
        incomeId={selectedIncome?.id}
        initialData={
          selectedIncome
            ? {
                amount: selectedIncome.amount,
                originalAmount: selectedIncome.originalAmount,
                currency: selectedIncome.currency,
                source: selectedIncome.source,
                date: toSafeDate(selectedIncome.date),
                notes: selectedIncome.notes,
                walletId: selectedIncome.walletId,
                isRecurring: selectedIncome.isRecurring,
                recurrenceFrequency: selectedIncome.recurrenceFrequency,
                attachment: selectedIncome.attachment,
              }
            : undefined
        }
      />
    </>
  );
}

export default function IncomePage() {
  return (
    <Suspense fallback={<ListSkeleton rows={8} />}>
      <IncomeContent />
    </Suspense>
  );
}
