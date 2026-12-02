"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useAuthStore } from "@/stores/auth-store";
import { onSnapshotListener, deleteDocument } from "@/lib/firebase/firestore";
import { formatCurrency } from "@/lib/utils";
import { toSafeDate, formatSafeDate, compareDatesDesc, compareDatesAsc } from "@/lib/date-utils";
import { Expense, ExpenseCategory } from "@/types";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading-skeleton";
import { ExpenseForm } from "@/components/expenses/expense-form";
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
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { format, startOfMonth, endOfMonth, isWithinInterval } from "date-fns";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";

function ExpensesContent() {
  const { user } = useAuthStore();
  const searchParams = useSearchParams();
  const action = searchParams.get("action");
  const [loading, setLoading] = useState(true);
  const [expenses, setExpenses] = useState<Expense[]>([]);

  // Dialog States
  const [formOpen, setFormOpen] = useState(action === "add");
  const [selectedExpense, setSelectedExpense] = useState<Expense | null>(null);

  // Search & Filter States
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [sortOption, setSortOption] = useState<string>("date-desc");

  // Date Range States
  const [dateRange, setDateRange] = useState<{ from: Date | undefined; to: Date | undefined }>({
    from: undefined,
    to: undefined,
  });

  // Load Real-time Expenses
  useEffect(() => {
    if (!user) return;

    const unsubscribe = onSnapshotListener(
      user.uid,
      "expenses",
      (docs) => {
        setExpenses(docs as Expense[]);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user]);

  const handleDelete = async (id: string) => {
    if (!user) return;

    // Confirm dialog
    if (confirm("Are you sure you want to delete this expense?")) {
      try {
        await deleteDocument(user.uid, "expenses", id);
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

  // Category Summaries
  const categoryTotals = EXPENSE_CATEGORIES.reduce((acc, cat) => {
    const total = expenses
      .filter((e) => e.category === cat.value)
      .reduce((sum, e) => sum + e.amount, 0);
    acc[cat.value] = total;
    return acc;
  }, {} as Record<ExpenseCategory, number>);

  const totalSpent = expenses.reduce((sum, e) => sum + e.amount, 0);

  // Filter & Sort Logics
  const filteredExpenses = expenses
    .filter((e) => {
      // 1. Search notes or category matching
      const matchesSearch =
        (e.notes || "").toLowerCase().includes(search.toLowerCase()) ||
        (e.category || "").toLowerCase().includes(search.toLowerCase());

      // 2. Category matching
      const matchesCategory = selectedCategory === "all" || e.category === selectedCategory;

      // 3. Date range matching
      let matchesDate = true;
      if (dateRange.from && dateRange.to) {
        const txDate = toSafeDate(e.date);
        matchesDate = txDate ? isWithinInterval(txDate, { start: dateRange.from, end: dateRange.to }) : false;
      }

      return matchesSearch && matchesCategory && matchesDate;
    })
    .sort((a, b) => {
      // Sort configurations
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
      {/* Page Header */}
      <PageHeader
        title="Expenses"
        description="Track and manage all your cash outflows."
        action={
          <Button onClick={handleAddNew} className="rounded-xl bg-primary hover:bg-primary/95 shadow-sm w-full sm:w-auto">
            <Plus className="mr-2 h-4 w-4" /> Add Expense
          </Button>
        }
      />

      {loading ? (
        <ListSkeleton rows={8} />
      ) : (
        <div className="space-y-6">
          {/* Categories Quick Metrics */}
          {expenses.length > 0 && (
            <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2 select-none">
              {EXPENSE_CATEGORIES.filter((cat) => categoryTotals[cat.value] > 0).map((cat) => {
                const total = categoryTotals[cat.value];
                const percent = totalSpent > 0 ? Math.round((total / totalSpent) * 100) : 0;
                return (
                  <Card key={cat.value} className="glass-card border-border min-w-[140px] p-4 shrink-0 hover:border-primary/20 transition-all">
                    <span className="text-xl">{cat.icon}</span>
                    <h3 className="text-xs font-semibold text-muted-foreground mt-2 capitalize">
                      {cat.label}
                    </h3>
                    <p className="text-sm font-bold text-foreground mt-1">
                      {formatCurrency(total)}
                    </p>
                    <Badge variant="secondary" className="text-[9px] mt-2 bg-primary/10 text-primary hover:bg-primary/15 border-none">
                      {percent}% of total
                    </Badge>
                  </Card>
                );
              })}
            </div>
          )}

          {/* Search, Filter, Sort Row */}
          <div className="flex flex-col sm:flex-row gap-3 items-center">
            {/* Search */}
            <div className="relative w-full sm:flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search expenses..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 bg-card border-input rounded-xl"
              />
            </div>

            {/* Filter Category */}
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

            {/* Sort */}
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

            {/* Date Range Picker */}
            <Popover>
              <PopoverTrigger render={
                <Button variant="outline" className="w-full sm:w-auto rounded-xl border-input bg-card hover:bg-accent text-xs">
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {dateRange.from && dateRange.to
                    ? `${format(dateRange.from, "LLL dd")} - ${format(dateRange.to, "LLL dd")}`
                    : "Filter Date"}
                </Button>
              } />
              <PopoverContent className="w-auto p-0 border-border" align="end">
                <div className="p-3 border-b border-border bg-card flex gap-2">
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => setDateRange({ from: startOfMonth(new Date()), to: endOfMonth(new Date()) })}
                  >
                    This Month
                  </Button>
                  <Button variant="ghost" size="xs" onClick={() => setDateRange({ from: undefined, to: undefined })}>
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
              title={expenses.length === 0 ? "No expenses yet" : "No results found"}
              description={
                expenses.length === 0
                  ? "Record your first expense by clicking the button above."
                  : "Try clearing your filters or search terms."
              }
              actionLabel={expenses.length === 0 ? "Add Expense" : undefined}
              onAction={expenses.length === 0 ? handleAddNew : undefined}
            />
          ) : (
            <Card className="glass-card border-border">
              <CardContent className="p-0">
                <div className="divide-y divide-border/60">
                  <AnimatePresence initial={false}>
                    {filteredExpenses.map((expense) => (
                      <motion.div
                        key={expense.id}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="flex items-center justify-between p-4 hover:bg-accent/40 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-9 w-9 rounded-xl bg-background border border-border flex items-center justify-center text-base shadow-sm">
                            {getCategoryIcon(expense.category)}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold capitalize text-foreground truncate">
                              {getCategoryLabel(expense.category)}
                            </p>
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
                            <span className="text-[10px] text-muted-foreground">
                              {formatSafeDate(expense.date, "MMM dd, hh:mm a")}
                            </span>
                          </div>

                          <DropdownMenu>
                            <DropdownMenuTrigger render={
                              <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg" />
                            }>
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
                                onClick={() => handleDelete(expense.id)}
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
                category: selectedExpense.category,
                date: toSafeDate(selectedExpense.date),
                notes: selectedExpense.notes,
              }
            : undefined
        }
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
