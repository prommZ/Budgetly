"use client";

import { useEffect, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
import { onSnapshotListener, deleteDocument, updateDocument, getDocuments } from "@/lib/firebase/firestore";
import { formatCurrency, calculatePercentage, getCurrentMonth, getMonthLabel } from "@/lib/utils";
import { toSafeDate } from "@/lib/date-utils";
import { Budget } from "@/types";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { BudgetForm } from "@/components/budgets/budget-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Plus,
  MoreVertical,
  Edit2,
  Trash2,
  CalendarDays,
  CheckCircle,
  AlertTriangle,
  Flame,
  RefreshCw,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { format } from "date-fns";
import { Input } from "@/components/ui/input";

export default function BudgetsPage() {
  const { user } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [syncing, setSyncing] = useState(false);

  // Dialog & Edit states
  const [formOpen, setFormOpen] = useState(false);
  const [selectedBudget, setSelectedBudget] = useState<Budget | null>(null);

  // Month state
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonth());

  // Listen to Budgets
  useEffect(() => {
    if (!user) return;

    const unsubscribe = onSnapshotListener(
      user.uid,
      "budgets",
      (docs) => {
        // Filter budgets client-side by month for active selections
        setBudgets(docs as Budget[]);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user]);

  // Recalculate/Sync all budgets for the selected month to ensure accuracy with current expenses
  const handleSyncBudgets = async () => {
    if (!user) return;
    setSyncing(true);
    try {
      // 1. Get all expenses for current month
      const allExpenses = await getDocuments(user.uid, "expenses");
      const currentMonthExpenses = allExpenses.filter((exp: any) => {
        const expDate = toSafeDate(exp.date);
        return expDate ? format(expDate, "yyyy-MM") === selectedMonth : false;
      });

      // 2. Loop and update each budget limit spent total
      const activeBudgets = budgets.filter((b) => b.month === selectedMonth);
      for (const budget of activeBudgets) {
        const spent = currentMonthExpenses
          .filter((exp: any) => exp.category === budget.category)
          .reduce((sum: number, exp: any) => sum + exp.amount, 0);

        await updateDocument(user.uid, "budgets", budget.id, { spent });
      }

      toast.success("Budgets synchronized successfully");
    } catch (err) {
      console.error(err);
      toast.error("Failed to synchronize budgets");
    } finally {
      setSyncing(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!user) return;
    if (confirm("Are you sure you want to delete this budget limit?")) {
      try {
        await deleteDocument(user.uid, "budgets", id);
        toast.success("Budget limit deleted successfully");
      } catch (err) {
        console.error(err);
        toast.error("Failed to delete budget limit");
      }
    }
  };

  const handleEdit = (budget: Budget) => {
    setSelectedBudget(budget);
    setFormOpen(true);
  };

  const handleAddNew = () => {
    setSelectedBudget(null);
    setFormOpen(true);
  };

  const getCategoryIcon = (category: string) => {
    const match = EXPENSE_CATEGORIES.find((c) => c.value === category);
    return match ? match.icon : "📦";
  };

  const getCategoryLabel = (category: string) => {
    const match = EXPENSE_CATEGORIES.find((c) => c.value === category);
    return match ? match.label : "Other";
  };

  const getBudgetBadge = (percent: number) => {
    if (percent >= 100) {
      return (
        <Badge className="bg-red-500 hover:bg-red-600 text-white border-none flex items-center gap-1">
          <Flame className="h-3 w-3 animate-pulse" /> Exceeded
        </Badge>
      );
    }
    if (percent >= 90) {
      return (
        <Badge className="bg-orange-500 hover:bg-orange-600 text-white border-none flex items-center gap-1">
          <AlertTriangle className="h-3 w-3" /> Critical
        </Badge>
      );
    }
    if (percent >= 80) {
      return (
        <Badge className="bg-yellow-500 hover:bg-yellow-600 text-white border-none flex items-center gap-1">
          <AlertTriangle className="h-3 w-3" /> Warning
        </Badge>
      );
    }
    return (
      <Badge className="bg-emerald-500 hover:bg-emerald-600 text-white border-none flex items-center gap-1">
        <CheckCircle className="h-3 w-3" /> Safe
      </Badge>
    );
  };

  const getProgressColor = (percent: number) => {
    if (percent >= 100) return "bg-red-500";
    if (percent >= 90) return "bg-orange-500";
    if (percent >= 80) return "bg-yellow-500";
    return "bg-emerald-500";
  };

  // Filter budgets by the selected month
  const filteredBudgets = budgets.filter((b) => b.month === selectedMonth);

  return (
    <>
      {/* Page Header */}
      <PageHeader
        title="Budgets"
        description="Set and manage monthly limits per expense category."
        action={
          <Button onClick={handleAddNew} className="rounded-xl bg-primary hover:bg-primary/95 shadow-sm w-full sm:w-auto">
            <Plus className="mr-2 h-4 w-4" /> Create Budget
          </Button>
        }
      />

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-[200px] rounded-2xl bg-muted animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Controls Bar: Month Selector & Sync Button */}
          <div className="flex flex-col sm:flex-row justify-between items-center gap-4 bg-card/40 p-4 rounded-2xl border border-border">
            <div className="flex items-center gap-3 w-full sm:w-auto">
              <CalendarDays className="h-5 w-5 text-muted-foreground" />
              <div className="flex flex-col">
                <span className="text-[10px] text-muted-foreground uppercase font-semibold">Active Period</span>
                <span className="text-sm font-semibold select-none">{getMonthLabel(selectedMonth)}</span>
              </div>
              <Input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="ml-auto sm:ml-4 w-[160px] h-9 bg-background/50 border-input rounded-xl text-xs"
              />
            </div>
            {filteredBudgets.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleSyncBudgets}
                disabled={syncing}
                className="w-full sm:w-auto rounded-xl border-input bg-background/50 hover:bg-accent text-xs font-semibold"
              >
                <RefreshCw className={`mr-2 h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
                Sync with Expenses
              </Button>
            )}
          </div>

          {/* Budgets Output Grid */}
          {filteredBudgets.length === 0 ? (
            <EmptyState
              title="No budgets set for this month"
              description="Gain control of your spending. Set up a budget limit for a category today."
              actionLabel="Create Budget"
              onAction={handleAddNew}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 select-none">
              <AnimatePresence>
                {filteredBudgets.map((budget) => {
                  const spent = budget.spent || 0;
                  const limit = budget.limit;
                  const percent = calculatePercentage(spent, limit);
                  const remaining = Math.max(0, limit - spent);
                  const isExceeded = spent > limit;

                  return (
                    <motion.div
                      key={budget.id}
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      transition={{ duration: 0.25 }}
                    >
                      <Card className="glass-card border-border relative overflow-hidden group hover:border-primary/20 transition-all">
                        {/* Status bar glow top */}
                        <div className={`h-1 w-full absolute top-0 left-0 ${getProgressColor(percent)}`} />

                        <CardHeader className="pb-3 pt-5">
                          <div className="flex items-start justify-between">
                            <div className="flex items-center gap-2.5">
                              <div className="h-10 w-10 rounded-2xl bg-background border border-border flex items-center justify-center text-lg shadow-sm">
                                {getCategoryIcon(budget.category)}
                              </div>
                              <div>
                                <CardTitle className="text-base capitalize">
                                  {getCategoryLabel(budget.category)}
                                </CardTitle>
                                <CardDescription className="text-xs">
                                  {budget.month} Limit
                                </CardDescription>
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              {getBudgetBadge(percent)}
                              <DropdownMenu>
                                <DropdownMenuTrigger render={
                                  <Button variant="ghost" size="icon" className="h-7 w-7 rounded-lg" />
                                }>
                                  <MoreVertical className="h-4 w-4 text-muted-foreground" />
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-[120px] premium-dropdown">
                                  <DropdownMenuItem
                                    onClick={() => handleEdit(budget)}
                                    className="flex items-center gap-2 cursor-pointer text-xs font-semibold"
                                  >
                                    <Edit2 className="h-3 w-3" /> Edit Limit
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    onClick={() => handleDelete(budget.id)}
                                    className="flex items-center gap-2 text-destructive cursor-pointer hover:bg-destructive/10 text-xs font-semibold"
                                  >
                                    <Trash2 className="h-3 w-3" /> Delete
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </div>
                        </CardHeader>

                        <CardContent className="space-y-4">
                          {/* Financial Spent values */}
                          <div className="flex justify-between items-baseline">
                            <span className="text-2xl font-bold tracking-tight text-foreground">
                              {formatCurrency(spent)}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              Limit: {formatCurrency(limit)}
                            </span>
                          </div>

                          {/* Progress slider */}
                          <div className="space-y-1">
                            <Progress value={percent} className="h-2 bg-muted" indicatorClassName={getProgressColor(percent)} />
                            <div className="flex justify-between text-[10px] text-muted-foreground">
                              <span>{percent}% Used</span>
                              <span>{isExceeded ? "Limit Exceeded" : `${formatCurrency(remaining)} Remaining`}</span>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          )}
        </div>
      )}

      {/* Budget Limit Form Dialog */}
      <BudgetForm
        open={formOpen}
        onOpenChange={setFormOpen}
        budgetId={selectedBudget?.id}
        initialData={
          selectedBudget
            ? {
                category: selectedBudget.category,
                limit: selectedBudget.limit,
                month: selectedBudget.month,
              }
            : undefined
        }
      />
    </>
  );
}
