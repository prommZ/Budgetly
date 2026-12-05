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
import { calculateExpenseBreakdown } from "@/lib/financial-calculations";
import { useCurrentISTMonth } from "@/hooks/use-current-month";
import { Expense } from "@/types";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading-skeleton";
import { ExpenseForm } from "@/components/expenses/expense-form";
import { ReceiptScannerDialog } from "@/components/expenses/receipt-scanner-dialog";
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
  TrendingDown,
  ScanLine,
  Paperclip,
  Repeat,
  Wallet as WalletIcon,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { format } from "date-fns";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";

function ExpensesContent() {
  const { user, profile } = useAuthStore();
  const searchParams = useSearchParams();
  const action = searchParams.get("action");
  const currentMonth = useCurrentISTMonth();
  const [loadedMonthKey, setLoadedMonthKey] = useState<string | null>(null);
  const loading = loadedMonthKey !== currentMonth.monthKey;
  const [expenses, setExpenses] = useState<Expense[]>([]);

  // Dialog States
  const [formOpen, setFormOpen] = useState(action === "add");
  const [scannerOpen, setScannerOpen] = useState(action === "scan");
  const [selectedExpense, setSelectedExpense] = useState<Expense | null>(null);
  const [visibleCount, setVisibleCount] = useState(20);

  // Search & Filter States
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [sortOption, setSortOption] = useState<string>("date-desc");

  // Optional intra-month Date Range States
  const [dateRange, setDateRange] = useState<{ from: Date | undefined; to: Date | undefined }>({
    from: undefined,
    to: undefined,
  });

  // Load Real-time Current Month Expenses (IST boundaries)
  useEffect(() => {
    if (!user) return;

    const unsubscribe = onSnapshotListener(
      user.uid,
      "expenses",
      (docs) => {
        const monthOnly = (docs as Expense[]).filter((e) =>
          isWithinISTBounds(e.date, currentMonth.start, currentMonth.endExclusive)
        );
        setExpenses(monthOnly);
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

  const handleDelete = async (expense: Expense) => {
    if (!user) return;

    if (confirm("Are you sure you want to delete this expense?")) {
      try {
        await deleteDocument(user.uid, "expenses", expense.id);
        if (expense.walletId) {
          await adjustWalletBalance(user.uid, expense.walletId, Number(expense.amount) || 0);
        }
        if (expense.attachment?.path) {
          await deleteUserAttachment(expense.attachment.path);
        }
        toast.success("Expense deleted successfully");
      } catch (err) {
        console.error(err);
        toast.error("Failed to delete expense");
      }
    }
  };

  const handleEdit = (expense: Expense) => {
    setSelectedExpense(expense);
    setFormOpen(true);
  };

  const handleAddNew = () => {
    setSelectedExpense(null);
    setFormOpen(true);
  };

  // Current month category summaries
  const { total: totalSpent, byCategory: categoryBreakdown } = calculateExpenseBreakdown(expenses);

  // Filter & Sort within the current month
  const filteredExpenses = expenses
    .filter((e) => {
      const matchesSearch =
        (e.notes || "").toLowerCase().includes(search.toLowerCase()) ||
        (e.category || "").toLowerCase().includes(search.toLowerCase());

      const matchesCategory = selectedCategory === "all" || e.category === selectedCategory;

      let matchesDate = true;
      if (dateRange.from && dateRange.to) {
        const customBounds = getISTDayRangeBounds(dateRange.from, dateRange.to);
        matchesDate = isWithinISTBounds(e.date, customBounds.start, customBounds.endExclusive);
      }

      return matchesSearch && matchesCategory && matchesDate;
    })
    .sort((a, b) => {
      if (sortOption === "date-desc") return compareDatesDesc(a.date, b.date);
      if (sortOption === "date-asc") return compareDatesAsc(a.date, b.date);
      if (sortOption === "amount-desc") return b.amount - a.amount;
      if (sortOption === "amount-asc") return a.amount - b.amount;
      return 0;
    });

  const getCategoryIcon = (category: string) => {
    const match = EXPENSE_CATEGORIES.find((c) => c.value === category);
    return match ? match.icon : "📦";
  };

  const getCategoryLabel = (category: string) => {
    const match = EXPENSE_CATEGORIES.find((c) => c.value === category);
    return match ? match.label : "Other";
  };

  return (
    <>
      <PageHeader
        title="Expenses"
        description={`Showing cash outflows for ${currentMonth.label}. Access past months in Reports.`}
        action={
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <Badge
              variant="outline"
              className="rounded-xl px-3 py-1.5 text-xs font-semibold border-primary/25 bg-primary/10 text-primary flex items-center gap-1.5"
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
              testIdPrefix="expenses"
              buildTable={() => ({
                title: "Expenses Ledger",
                subtitle: "Monthly cash outflows and categories",
                userName: profile?.fullName || user?.email || "Budgetly User",
                periodLabel: currentMonth.label,
                summaryMetrics: [
                  { label: "Total Expenses", value: `${totalSpent}`, numericAmount: totalSpent },
                  { label: "Transactions", value: `${filteredExpenses.length}` },
                ],
                headers: ["Date (IST)", "Category", "Merchant", "Wallet", "Amount (INR)", "Notes"],
                rows: filteredExpenses.map((e) => [
                  formatSafeDate(e.date, "yyyy-MM-dd HH:mm"),
                  e.category,
                  e.merchantName || "-",
                  e.walletName || "Unassigned",
                  e.amount,
                  e.notes || "-",
                ]),
                filenamePrefix: "budgetly_expenses",
              })}
            />
            <Button
              variant="outline"
              onClick={() => setScannerOpen(true)}
              data-testid="expenses-scan-btn"
              className="rounded-xl border-border bg-card hover:bg-accent"
            >
              <ScanLine className="mr-1.5 h-4 w-4 text-primary" /> Scan Receipt
            </Button>
            <Button
              onClick={handleAddNew}
              data-testid="expenses-add-btn"
              className="rounded-xl bg-primary hover:bg-primary/95 shadow-sm flex-1 sm:flex-initial"
            >
              <Plus className="mr-2 h-4 w-4" /> Add Expense
            </Button>
          </div>
        }
      />

      {loading ? (
        <ListSkeleton rows={8} />
      ) : (
        <div className="space-y-6">
          {/* Current Month Summary & Category Quick Metrics */}
          <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2 select-none">
            <Card className="glass-card border-primary/25 bg-gradient-to-br from-primary/10 via-transparent to-transparent min-w-[180px] p-4 shrink-0">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                  {currentMonth.label} Total
                </span>
                <TrendingDown className="h-4 w-4 text-primary" />
              </div>
              <p className="text-lg font-black text-primary mt-2">
                {formatCurrency(totalSpent)}
              </p>
              <Badge
                variant="secondary"
                className="text-[9px] mt-2 bg-primary/10 text-primary border-none"
              >
                {expenses.length} {expenses.length === 1 ? "transaction" : "transactions"}
              </Badge>
            </Card>

            {categoryBreakdown.map((cat) => (
              <Card
                key={cat.key}
                className="glass-card border-border min-w-[140px] p-4 shrink-0 hover:border-primary/20 transition-all"
              >
                <span className="text-xl">{cat.icon}</span>
                <h3 className="text-xs font-semibold text-muted-foreground mt-2 capitalize">
                  {cat.label}
                </h3>
                <p className="text-sm font-bold text-foreground mt-1">
                  {formatCurrency(cat.amount)}
                </p>
                <Badge
                  variant="secondary"
                  className="text-[9px] mt-2 bg-primary/10 text-primary hover:bg-primary/15 border-none"
                >
                  {cat.percentage}% of total
                </Badge>
              </Card>
            ))}
          </div>

          {/* Search, Filter, Sort Row */}
          <div className="flex flex-col sm:flex-row gap-3 items-center">
            <div className="relative w-full sm:flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder={`Search ${currentMonth.label} expenses...`}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 bg-card border-input rounded-xl"
              />
            </div>

            <Select value={selectedCategory} onValueChange={(val) => setSelectedCategory(val || "all")}>
              <SelectTrigger className="w-full sm:w-[160px] bg-card border-input rounded-xl">
                <Filter className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
                <SelectValue placeholder="Category" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Categories</SelectItem>
                {EXPENSE_CATEGORIES.map((cat) => (
                  <SelectItem key={cat.value} value={cat.value}>
                    {cat.label}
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

          {/* Expenses Output */}
          {filteredExpenses.length === 0 ? (
            <EmptyState
              title={
                expenses.length === 0
                  ? `No expenses recorded for ${currentMonth.label} yet.`
                  : "No results found"
              }
              description={
                expenses.length === 0
                  ? "Start by adding your first expense. Historical records remain available in Reports."
                  : `No expenses in ${currentMonth.label} match your current search or filter criteria.`
              }
              actionLabel={expenses.length === 0 ? "Add Expense" : undefined}
              onAction={expenses.length === 0 ? handleAddNew : undefined}
            />
          ) : (
            <Card className="glass-card border-border">
              <CardContent className="p-0">
                <div className="divide-y divide-border/60">
                  <AnimatePresence initial={false}>
                    {filteredExpenses.slice(0, visibleCount).map((expense) => (
                      <motion.div
                        key={expense.id}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="flex items-center justify-between p-4 hover:bg-accent/40 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-9 w-9 rounded-xl bg-background border border-border flex items-center justify-center text-base shadow-sm shrink-0">
                            {getCategoryIcon(expense.category)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className="text-sm font-semibold capitalize text-foreground truncate">
                                {expense.merchantName || getCategoryLabel(expense.category)}
                              </p>
                              {expense.walletName && (
                                <Badge variant="outline" className="text-[9px] px-1.5 py-0 gap-1">
                                  <WalletIcon className="h-2.5 w-2.5" />
                                  {expense.walletName}
                                </Badge>
                              )}
                              {expense.isRecurring && (
                                <Badge variant="secondary" className="text-[9px] px-1.5 py-0 gap-1 bg-primary/10 text-primary border-none">
                                  <Repeat className="h-2.5 w-2.5" />
                                  {expense.recurrenceFrequency || "Recurring"}
                                </Badge>
                              )}
                              {expense.attachment?.url && (
                                <a
                                  href={expense.attachment.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-0.5 text-[9px] px-1.5 py-0.5 rounded bg-secondary text-foreground hover:text-primary"
                                  title="View attached receipt"
                                >
                                  <Paperclip className="h-2.5 w-2.5" /> Receipt
                                </a>
                              )}
                            </div>
                            <p className="text-[11px] text-muted-foreground truncate leading-relaxed">
                              {expense.notes || formatSafeDate(expense.date, "MMMM dd, yyyy")}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-4">
                          <div className="flex flex-col items-end">
                            <span className="text-sm font-bold tracking-tight text-primary">
                              -{formatCurrency(expense.amount)}
                            </span>
                            {expense.currency && expense.currency !== "INR" && expense.originalAmount && (
                              <span className="text-[9px] text-muted-foreground">
                                ({expense.currency} {expense.originalAmount})
                              </span>
                            )}
                            <span className="text-[10px] text-muted-foreground">
                              {formatSafeDate(expense.date, "MMM dd, hh:mm a")}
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
                                onClick={() => handleEdit(expense)}
                                className="flex items-center gap-2 cursor-pointer text-sm"
                              >
                                <Edit2 className="h-3.5 w-3.5" /> Edit
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => handleDelete(expense)}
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
                {filteredExpenses.length > visibleCount && (
                  <div className="p-3 border-t border-border/60 flex justify-center">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setVisibleCount((c) => c + 20)}
                      className="text-xs text-primary"
                    >
                      Load more ({filteredExpenses.length - visibleCount} remaining)
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Form Drawer Modal */}
      <ExpenseForm
        open={formOpen}
        onOpenChange={setFormOpen}
        expenseId={selectedExpense?.id}
        initialData={
          selectedExpense
            ? {
                amount: selectedExpense.amount,
                originalAmount: selectedExpense.originalAmount,
                currency: selectedExpense.currency,
                category: selectedExpense.category,
                date: toSafeDate(selectedExpense.date),
                notes: selectedExpense.notes,
                walletId: selectedExpense.walletId,
                isRecurring: selectedExpense.isRecurring,
                recurrenceFrequency: selectedExpense.recurrenceFrequency,
                merchantName: selectedExpense.merchantName,
                attachment: selectedExpense.attachment,
              }
            : undefined
        }
      />

      <ReceiptScannerDialog
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        existingExpenses={expenses}
      />
    </>
  );
}

export default function ExpensesPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={8} />}>
      <ExpensesContent />
    </Suspense>
  );
}
