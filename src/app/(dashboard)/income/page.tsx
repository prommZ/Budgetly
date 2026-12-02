"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useAuthStore } from "@/stores/auth-store";
import { onSnapshotListener, deleteDocument } from "@/lib/firebase/firestore";
import { formatCurrency } from "@/lib/utils";
import { toSafeDate, formatSafeDate, compareDatesDesc, compareDatesAsc } from "@/lib/date-utils";
import { Income, IncomeSource } from "@/types";
import { INCOME_SOURCES } from "@/lib/constants";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading-skeleton";
import { IncomeForm } from "@/components/income/income-form";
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

function IncomeContent() {
  const { user } = useAuthStore();
  const searchParams = useSearchParams();
  const action = searchParams.get("action");
  const [loading, setLoading] = useState(true);
  const [incomes, setIncomes] = useState<Income[]>([]);

  // Dialog States
  const [formOpen, setFormOpen] = useState(action === "add");
  const [selectedIncome, setSelectedIncome] = useState<Income | null>(null);

  // Search & Filter States
  const [search, setSearch] = useState("");
  const [selectedSource, setSelectedSource] = useState<string>("all");
  const [sortOption, setSortOption] = useState<string>("date-desc");

  // Date Range States
  const [dateRange, setDateRange] = useState<{ from: Date | undefined; to: Date | undefined }>({
    from: undefined,
    to: undefined,
  });

  // Load Real-time Income
  useEffect(() => {
    if (!user) return;

    const unsubscribe = onSnapshotListener(
      user.uid,
      "income",
      (docs) => {
        setIncomes(docs as Income[]);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user]);

  const handleDelete = async (id: string) => {
    if (!user) return;

    if (confirm("Are you sure you want to delete this income?")) {
      try {
        await deleteDocument(user.uid, "income", id);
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

  // Source Summaries
  const sourceTotals = INCOME_SOURCES.reduce((acc, src) => {
    const total = incomes
      .filter((i) => i.source === src.value)
      .reduce((sum, i) => sum + i.amount, 0);
    acc[src.value] = total;
    return acc;
  }, {} as Record<IncomeSource, number>);

  const totalEarnings = incomes.reduce((sum, i) => sum + i.amount, 0);

  // Filter & Sort Logics
  const filteredIncomes = incomes
    .filter((i) => {
      // 1. Search notes or source matching
      const matchesSearch =
        (i.notes || "").toLowerCase().includes(search.toLowerCase()) ||
        (i.source || "").toLowerCase().includes(search.toLowerCase());

      // 2. Source matching
      const matchesSource = selectedSource === "all" || i.source === selectedSource;

      // 3. Date range matching
      let matchesDate = true;
      if (dateRange.from && dateRange.to) {
        const txDate = toSafeDate(i.date);
        matchesDate = txDate ? isWithinInterval(txDate, { start: dateRange.from, end: dateRange.to }) : false;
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
      {/* Page Header */}
      <PageHeader
        title="Income"
        description="Track and manage all your cash inflows."
        action={
          <Button onClick={handleAddNew} className="rounded-xl bg-primary hover:bg-primary/95 shadow-sm w-full sm:w-auto">
            <Plus className="mr-2 h-4 w-4" /> Add Income
          </Button>
        }
      />

      {loading ? (
        <ListSkeleton rows={8} />
      ) : (
        <div className="space-y-6">
          {/* Sources Quick Metrics */}
          {incomes.length > 0 && (
            <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2 select-none">
              {INCOME_SOURCES.filter((src) => sourceTotals[src.value] > 0).map((src) => {
                const total = sourceTotals[src.value];
                const percent = totalEarnings > 0 ? Math.round((total / totalEarnings) * 100) : 0;
                return (
                  <Card key={src.value} className="glass-card border-border min-w-[140px] p-4 shrink-0 hover:border-emerald-500/20 transition-all">
                    <span className="text-xl">{src.icon}</span>
                    <h3 className="text-xs font-semibold text-muted-foreground mt-2 capitalize">
                      {src.label}
                    </h3>
                    <p className="text-sm font-bold text-emerald-500 mt-1">
                      {formatCurrency(total)}
                    </p>
                    <Badge variant="secondary" className="text-[9px] mt-2 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/15 border-none">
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
                placeholder="Search income..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 bg-card border-input rounded-xl"
              />
            </div>

            {/* Filter Source */}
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

          {/* Income Output */}
          {filteredIncomes.length === 0 ? (
            <EmptyState
              title={incomes.length === 0 ? "No income recorded" : "No results found"}
              description={
                incomes.length === 0
                  ? "Record your first income inflow by clicking the button above."
                  : "Try clearing your filters or search terms."
              }
              actionLabel={incomes.length === 0 ? "Add Income" : undefined}
              onAction={incomes.length === 0 ? handleAddNew : undefined}
            />
          ) : (
            <Card className="glass-card border-border">
              <CardContent className="p-0">
                <div className="divide-y divide-border/60">
                  <AnimatePresence initial={false}>
                    {filteredIncomes.map((income) => (
                      <motion.div
                        key={income.id}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="flex items-center justify-between p-4 hover:bg-accent/40 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-9 w-9 rounded-xl bg-background border border-border flex items-center justify-center text-base shadow-sm">
                            {getSourceIcon(income.source)}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold capitalize text-foreground truncate">
                              {getSourceLabel(income.source)}
                            </p>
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
                            <span className="text-[10px] text-muted-foreground">
                              {formatSafeDate(income.date, "MMM dd, hh:mm a")}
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
                                onClick={() => handleEdit(income)}
                                className="flex items-center gap-2 cursor-pointer text-sm"
                              >
                                <Edit2 className="h-3.5 w-3.5" /> Edit
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => handleDelete(income.id)}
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

      {/* Form Dialog Modal */}
      <IncomeForm
        open={formOpen}
        onOpenChange={setFormOpen}
        incomeId={selectedIncome?.id}
        initialData={
          selectedIncome
            ? {
                amount: selectedIncome.amount,
                source: selectedIncome.source,
                date: toSafeDate(selectedIncome.date),
                notes: selectedIncome.notes,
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
