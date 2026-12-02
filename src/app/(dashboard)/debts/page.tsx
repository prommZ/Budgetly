"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useAuthStore } from "@/stores/auth-store";
import { onSnapshotListener, deleteDocument, updateDocument, addDocument } from "@/lib/firebase/firestore";
import { formatCurrency } from "@/lib/utils";
import { toSafeDate, formatSafeDate } from "@/lib/date-utils";
import { Debt, Repayment } from "@/types";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading-skeleton";
import { DebtForm } from "@/components/debts/debt-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Plus,
  Edit2,
  Trash2,
  Calendar as CalendarIcon,
  TrendingDown,
  ChevronDown,
  ChevronUp,
  CreditCard,
  History,
  AlertCircle,
  TrendingUp,
  PiggyBank,
  Loader2,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { format, differenceInDays, addDays, addWeeks, addMonths, addYears, isAfter, isBefore } from "date-fns";
import { Timestamp } from "firebase/firestore";

function DebtsContent() {
  const { user } = useAuthStore();
  const searchParams = useSearchParams();
  const action = searchParams.get("action");

  const [loading, setLoading] = useState(true);
  const [debts, setDebts] = useState<Debt[]>([]);

  // Dialog & Modal states
  const [formOpen, setFormOpen] = useState(action === "add");
  const [selectedDebt, setSelectedDebt] = useState<Debt | null>(null);
  const [repaymentOpen, setRepaymentOpen] = useState(false);
  const [repaymentDebt, setRepaymentDebt] = useState<Debt | null>(null);
  const [selectedDebtId, setSelectedDebtId] = useState("");

  // Repayment form states
  const [repayAmount, setRepayAmount] = useState("");
  const [repayDate, setRepayDate] = useState<Date>(new Date());
  const [repayNotes, setRepayNotes] = useState("");
  const [repaySubmitting, setRepaySubmitting] = useState(false);

  // URL action listener
  useEffect(() => {
    if (action === "repay") {
      const timer = setTimeout(() => {
        setRepaymentDebt(null);
        setSelectedDebtId("");
        setRepayAmount("");
        setRepayDate(new Date());
        setRepayNotes("");
        setRepaymentOpen(true);
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [action]);

  // Expanded debt view state (stores IDs of expanded cards)
  const [expandedDebts, setExpandedDebts] = useState<Record<string, boolean>>({});

  // Tab state
  const [activeTab, setActiveTab] = useState<string>("all");

  // Load Real-time Debts
  useEffect(() => {
    if (!user) return;

    const unsubscribe = onSnapshotListener(
      user.uid,
      "debts",
      (docs) => {
        setDebts(docs as Debt[]);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user]);

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!user) return;
    if (confirm("Are you sure you want to delete this loan record?")) {
      try {
        await deleteDocument(user.uid, "debts", id);
        toast.success("Loan record deleted successfully");
      } catch (err) {
        console.error(err);
        toast.error("Failed to delete record");
      }
    }
  };

  const handleEdit = (debt: Debt, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedDebt(debt);
    setFormOpen(true);
  };

  const handleAddNew = () => {
    setSelectedDebt(null);
    setFormOpen(true);
  };

  const toggleExpand = (id: string) => {
    setExpandedDebts((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  // Open repayment recorder modal
  const handleOpenRepay = (debt: Debt, e: React.MouseEvent) => {
    e.stopPropagation();
    setRepaymentDebt(debt);
    setSelectedDebtId(debt.id);
    setRepayAmount("");
    setRepayDate(new Date());
    setRepayNotes("");
    setRepaymentOpen(true);
  };

  // Submit repayment logic
  const handleAddRepayment = async () => {
    const targetDebt = repaymentDebt || debts.find((d) => d.id === selectedDebtId);
    if (!user || !targetDebt) {
      toast.error("Please select a debt record");
      return;
    }
    const amountToRepay = Number(repayAmount);
    if (!amountToRepay || amountToRepay <= 0) {
      toast.error("Please enter a valid repayment amount");
      return;
    }

    setRepaySubmitting(true);
    try {
      const calculations = calculateDebtDetails(targetDebt);
      const interestPortion = Math.min(amountToRepay, calculations.remainingInterest);
      const principalPortion = amountToRepay - interestPortion;

      const newRepayment: Repayment = {
        id: crypto.randomUUID(),
        amount: amountToRepay,
        date: Timestamp.fromDate(repayDate),
        principalPortion,
        interestPortion,
        notes: repayNotes || "Loan repayment",
      };

      const updatedRepayments = [...(targetDebt.repayments || []), newRepayment];
      const newPaid = updatedRepayments.reduce((sum, r) => sum + r.amount, 0);
      const isCleared = newPaid >= calculations.totalPayable;

      // Update Debt document
      await updateDocument(user.uid, "debts", targetDebt.id, {
        repayments: updatedRepayments,
        status: isCleared ? ("paid" as any) : ("pending" as any),
      });

      // Automatically sync as an expense
      await addDocument(user.uid, "expenses", {
        amount: amountToRepay,
        category: "other",
        date: Timestamp.fromDate(repayDate),
        notes: `Repayment for ${targetDebt.debtName}: ${repayNotes || "Loan repayment"}`,
      });

      // Check for notifications
      if (isCleared) {
        await addDocument(user.uid, "notifications", {
          type: "system",
          title: "🎉 Debt Cleared!",
          message: `Congratulations! You have fully repaid the loan "${targetDebt.debtName}" from ${targetDebt.personName}.`,
          read: false,
        });
      }

      toast.success("Repayment recorded successfully!");
      setRepaymentOpen(false);
    } catch (err) {
      console.error(err);
      toast.error("Failed to record repayment");
    } finally {
      setRepaySubmitting(false);
    }
  };

  // Unified calculations engine for a single debt document
  const calculateDebtDetails = (debt: Debt) => {
    const P = debt.amount;
    const R = debt.interestRate || 0;
    const startDate = toSafeDate(debt.date);
    const endDate = toSafeDate(debt.dueDate);
    const repaymentsList = debt.repayments || [];

    // T = duration in years
    const durationInDays = startDate && endDate ? differenceInDays(endDate, startDate) : 0;
    const T = Math.max(0.01, durationInDays / 365.25);

    // Interest Amount
    const interest =
      debt.interestType === "compound"
        ? P * Math.pow(1 + R / 100, T) - P
        : P * (R / 100) * T;

    const totalPayable = P + interest;
    const totalRepaid = repaymentsList.reduce((sum, r) => sum + r.amount, 0);
    const outstandingBalance = Math.max(0, totalPayable - totalRepaid);

    const paidInterest = repaymentsList.reduce((sum, r) => sum + r.interestPortion, 0);
    const paidPrincipal = repaymentsList.reduce((sum, r) => sum + r.principalPortion, 0);

    const remainingInterest = Math.max(0, interest - paidInterest);
    const remainingPrincipal = Math.max(0, P - paidPrincipal);

    const progressPercent = totalPayable > 0 ? Math.min(100, Math.round((totalRepaid / totalPayable) * 100)) : 0;

    // Repayments frequency cycle estimation
    let cyclesPerYear = 12;
    if (debt.repaymentFrequency === "daily") cyclesPerYear = 365;
    else if (debt.repaymentFrequency === "weekly") cyclesPerYear = 52;
    else if (debt.repaymentFrequency === "quarterly") cyclesPerYear = 4;
    else if (debt.repaymentFrequency === "yearly") cyclesPerYear = 1;

    const totalCycles = Math.max(1, Math.round(T * cyclesPerYear));
    const emiAmount = totalPayable / totalCycles;
    const paymentsRemaining = Math.max(0, Math.ceil(outstandingBalance / emiAmount));

    // Next Payment Date estimate
    let nextPaymentDate: Date | null = startDate;
    if (repaymentsList.length > 0) {
      const lastRepayDate = toSafeDate(repaymentsList[repaymentsList.length - 1].date);
      if (lastRepayDate) nextPaymentDate = lastRepayDate;
    }
    if (nextPaymentDate) {
      if (debt.repaymentFrequency === "daily") nextPaymentDate = addDays(nextPaymentDate, 1);
      else if (debt.repaymentFrequency === "weekly") nextPaymentDate = addWeeks(nextPaymentDate, 1);
      else if (debt.repaymentFrequency === "monthly") nextPaymentDate = addMonths(nextPaymentDate, 1);
      else if (debt.repaymentFrequency === "quarterly") nextPaymentDate = addMonths(nextPaymentDate, 3);
      else if (debt.repaymentFrequency === "yearly") nextPaymentDate = addYears(nextPaymentDate, 1);
    }

    return {
      principal: P,
      interest,
      totalPayable,
      totalRepaid,
      outstandingBalance,
      remainingInterest,
      remainingPrincipal,
      progressPercent,
      emiAmount,
      paymentsRemaining,
      nextPaymentDate,
      durationInDays,
      isOverdue: !!(endDate && isAfter(new Date(), endDate) && outstandingBalance > 0),
      isUpcoming: !!(
        nextPaymentDate &&
        isBefore(new Date(), nextPaymentDate) &&
        differenceInDays(nextPaymentDate, new Date()) <= 3 &&
        outstandingBalance > 0
      ),
    };
  };

  // Summarize stats for all debts
  const compiledDebts = debts.map((d) => ({
    ...d,
    calc: calculateDebtDetails(d),
  }));

  const totalBorrowed = compiledDebts.reduce((sum, d) => sum + d.calc.principal, 0);
  const totalInterest = compiledDebts.reduce((sum, d) => sum + d.calc.interest, 0);
  const totalRepaid = compiledDebts.reduce((sum, d) => sum + d.calc.totalRepaid, 0);
  const outstandingDebt = compiledDebts.reduce((sum, d) => sum + d.calc.outstandingBalance, 0);

  // Overdue sum
  const totalOverdueAmount = compiledDebts
    .filter((d) => d.calc.isOverdue)
    .reduce((sum, d) => sum + d.calc.outstandingBalance, 0);

  // Upcoming sum (due in next 7 days)
  const upcomingPaymentsAmount = compiledDebts
    .filter((d) => {
      if (!d.calc.nextPaymentDate) return false;
      const diff = differenceInDays(d.calc.nextPaymentDate, new Date());
      return diff >= 0 && diff <= 7 && d.calc.outstandingBalance > 0;
    })
    .reduce((sum, d) => sum + d.calc.emiAmount, 0);

  // Latest payoff date estimate
  const pendingDebts = compiledDebts.filter((d) => d.calc.outstandingBalance > 0);
  const debtFreeDateEstimate = pendingDebts.length > 0
    ? pendingDebts.reduce((latest, d) => {
        const dDate = toSafeDate(d.dueDate);
        if (!dDate) return latest;
        return latest === null || isAfter(dDate, latest) ? dDate : latest;
      }, null as Date | null)
    : null;

  // Filter list by tab selection
  const filteredDebts = compiledDebts.filter((d) => {
    if (activeTab === "pending") return d.calc.outstandingBalance > 0;
    if (activeTab === "paid") return d.calc.outstandingBalance <= 0;
    return true;
  });

  const getDebtTypeLabel = (type: string) => {
    switch (type) {
      case "home_loan":
        return "🏠 Home Loan";
      case "personal_loan":
        return "💸 Personal Loan";
      case "credit_card":
        return "💳 Credit Card";
      case "friend":
        return "👥 Personal Debt";
      case "education_loan":
        return "🎓 Education Loan";
      case "business_loan":
        return "🏢 Business Loan";
      default:
        return "📦 General Debt";
    }
  };

  const getDaysRemainingLabel = (dueDate: Date | null, balance: number) => {
    if (balance <= 0) {
      return { label: "Cleared", color: "text-emerald-500 bg-emerald-500/10 border-emerald-500/20" };
    }
    if (!dueDate) {
      return { label: "No due date", color: "text-muted-foreground bg-muted border-border" };
    }
    const today = new Date();
    const days = differenceInDays(dueDate, today);
    if (days < 0) {
      return { label: `Overdue by ${Math.abs(days)} days`, color: "text-red-500 bg-red-500/10 border-red-500/20 animate-pulse" };
    }
    if (days === 0) {
      return { label: "Due Today", color: "text-orange-500 bg-orange-500/10 border-orange-500/20" };
    }
    return { label: `Due in ${days} days`, color: "text-muted-foreground bg-muted border-border" };
  };

  return (
    <>
      {/* Page Header */}
      <PageHeader
        title="Debts Management"
        description="Track principal portions, compounding interest, EMI repayments, and payoff timelines."
        action={
          <Button onClick={handleAddNew} className="rounded-xl bg-primary hover:bg-primary/95 shadow-sm w-full sm:w-auto">
            <Plus className="mr-2 h-4 w-4" /> Add Debt
          </Button>
        }
      />

      {loading ? (
        <ListSkeleton rows={6} />
      ) : (
        <div className="space-y-6 select-none pb-8">
          {/* Detailed Analytics cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="glass-card border-border hover:border-primary/20 transition-all select-none">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Total Borrowed</span>
                  <p className="text-lg font-bold text-foreground mt-0.5">{formatCurrency(totalBorrowed)}</p>
                  <span className="text-[9px] text-muted-foreground font-medium block mt-0.5">
                    Interest: {formatCurrency(totalInterest)}
                  </span>
                </div>
                <div className="h-8 w-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                  <TrendingUp className="h-4 w-4" />
                </div>
              </CardContent>
            </Card>

            <Card className="glass-card border-border hover:border-emerald-500/20 transition-all select-none">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Total Repaid</span>
                  <p className="text-lg font-bold text-emerald-500 mt-0.5">{formatCurrency(totalRepaid)}</p>
                  <span className="text-[9px] text-muted-foreground font-medium block mt-0.5">
                    Cleared: {totalBorrowed + totalInterest > 0 ? Math.round((totalRepaid / (totalBorrowed + totalInterest)) * 100) : 0}%
                  </span>
                </div>
                <div className="h-8 w-8 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
                  <TrendingDown className="h-4 w-4" />
                </div>
              </CardContent>
            </Card>

            <Card className="glass-card border-border hover:border-amber-500/20 transition-all select-none">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Outstanding Debt</span>
                  <p className="text-lg font-bold text-amber-500 mt-0.5">{formatCurrency(outstandingDebt)}</p>
                  {debtFreeDateEstimate ? (
                    <span className="text-[9px] text-muted-foreground font-medium block mt-0.5">
                      Payoff: {format(debtFreeDateEstimate, "MMM yyyy")}
                    </span>
                  ) : (
                    <span className="text-[9px] text-muted-foreground font-medium block mt-0.5">Debt-Free</span>
                  )}
                </div>
                <div className="h-8 w-8 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
                  <PiggyBank className="h-4 w-4" />
                </div>
              </CardContent>
            </Card>

            <Card className="glass-card border-border hover:border-red-500/20 transition-all select-none">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Upcoming & Overdue</span>
                  <p className="text-lg font-bold text-red-500 mt-0.5">
                    {formatCurrency(upcomingPaymentsAmount)}
                  </p>
                  <span className="text-[9px] text-muted-foreground font-medium block mt-0.5">
                    Overdue: {formatCurrency(totalOverdueAmount)}
                  </span>
                </div>
                <div className="h-8 w-8 rounded-xl bg-red-500/10 text-red-500 flex items-center justify-center">
                  <AlertCircle className="h-4 w-4" />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Tab lists */}
          <Tabs defaultValue="all" value={activeTab} onValueChange={setActiveTab} className="w-full">
            <div className="flex justify-between items-center border-b border-border pb-1">
              <TabsList className="bg-muted/50 p-1 rounded-xl">
                <TabsTrigger value="all" className="rounded-lg text-xs font-semibold">All Loans</TabsTrigger>
                <TabsTrigger value="pending" className="rounded-lg text-xs font-semibold">Active</TabsTrigger>
                <TabsTrigger value="paid" className="rounded-lg text-xs font-semibold">Cleared</TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value={activeTab} className="mt-4">
              {filteredDebts.length === 0 ? (
                <EmptyState
                  title={debts.length === 0 ? "No loans recorded" : "No results matching criteria"}
                  description={
                    debts.length === 0
                      ? "Create an entry to start tracking loan repayments, simple/compound interests, and EMI breakdowns."
                      : "Try switching tabs or filtering criteria."
                  }
                  actionLabel={debts.length === 0 ? "Add Debt" : undefined}
                  onAction={debts.length === 0 ? handleAddNew : undefined}
                />
              ) : (
                <div className="space-y-4">
                  {filteredDebts.map((debt) => {
                    const isExpanded = !!expandedDebts[debt.id];
                    const isPaid = debt.calc.outstandingBalance <= 0;
                    const daysLabel = getDaysRemainingLabel(toSafeDate(debt.dueDate), debt.calc.outstandingBalance);

                    return (
                      <Card
                        key={debt.id}
                        onClick={() => toggleExpand(debt.id)}
                        className={`glass-card border-border hover:border-muted-foreground/30 transition-all cursor-pointer overflow-hidden ${
                          isExpanded ? "ring-1 ring-border/50" : ""
                        }`}
                      >
                        <div className="p-4 flex items-center justify-between">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="h-9 w-9 rounded-xl bg-background border border-border flex items-center justify-center text-muted-foreground shadow-sm shrink-0">
                              <CreditCard className="h-4 w-4 text-primary" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-foreground truncate">
                                {debt.debtName || "Unnamed Loan"}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 mt-1">
                                <span className="text-[9px] text-muted-foreground bg-muted/30 border border-border px-1.5 py-0.5 rounded-md">
                                  {getDebtTypeLabel(debt.debtType)}
                                </span>
                                <span className="text-[9px] text-muted-foreground font-medium">
                                  Lender: {debt.personName}
                                </span>
                                <Badge variant="outline" className={`text-[9px] px-1.5 py-0 border select-none ${daysLabel.color}`}>
                                  {daysLabel.label}
                                </Badge>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-3">
                            <div className="text-right">
                              <p className={`text-sm font-black tracking-tight ${isPaid ? "text-emerald-500 line-through" : "text-amber-500"}`}>
                                {formatCurrency(debt.calc.outstandingBalance)}
                              </p>
                              <span className="text-[9px] text-muted-foreground block">
                                payable: {formatCurrency(debt.calc.totalPayable)}
                              </span>
                            </div>
                            <div className="text-muted-foreground h-7 w-7 rounded-lg hover:bg-accent flex items-center justify-center">
                              {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                            </div>
                          </div>
                        </div>

                        {/* Collapsible Details */}
                        <AnimatePresence>
                          {isExpanded && (
                            <motion.div
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: "auto", opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: 0.25 }}
                              className="border-t border-border bg-card/10 select-none cursor-default"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="p-4 space-y-5">
                                {/* Details Grid */}
                                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                                  <div>
                                    <span className="text-[10px] font-semibold text-muted-foreground uppercase">Principal</span>
                                    <p className="font-bold text-foreground mt-0.5">{formatCurrency(debt.calc.principal)}</p>
                                  </div>
                                  <div>
                                    <span className="text-[10px] font-semibold text-muted-foreground uppercase">Interest</span>
                                    <p className="font-bold text-foreground mt-0.5">
                                      {formatCurrency(debt.calc.interest)} <span className="text-[9px] text-muted-foreground font-medium">({debt.interestRate}% {debt.interestType})</span>
                                    </p>
                                  </div>
                                  <div>
                                    <span className="text-[10px] font-semibold text-muted-foreground uppercase">Estimated EMI</span>
                                    <p className="font-bold text-foreground mt-0.5">
                                      {formatCurrency(debt.calc.emiAmount)} <span className="text-[9px] text-muted-foreground font-medium">/{debt.repaymentFrequency}</span>
                                    </p>
                                  </div>
                                  <div>
                                    <span className="text-[10px] font-semibold text-muted-foreground uppercase">Dates Range</span>
                                    <p className="font-medium text-foreground mt-0.5">
                                      {formatSafeDate(debt.date, "MMM yy")} - {formatSafeDate(debt.dueDate, "MMM yy")}
                                    </p>
                                  </div>
                                </div>

                                {/* Progress Metrics bar */}
                                <div className="space-y-2 bg-background/30 p-3.5 rounded-2xl border border-border/40">
                                  <div className="flex justify-between items-center text-xs">
                                    <span className="font-semibold text-muted-foreground">Repayment Progress</span>
                                    <span className="font-bold text-primary">{debt.calc.progressPercent}% Repaid</span>
                                  </div>
                                  <Progress value={debt.calc.progressPercent} className="h-2" />
                                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-[10px] font-semibold text-muted-foreground pt-1.5">
                                    <div>
                                      Total Repaid: <span className="text-emerald-500 font-bold">{formatCurrency(debt.calc.totalRepaid)}</span>
                                    </div>
                                    <div>
                                      Principal Remaining: <span className="text-foreground font-bold">{formatCurrency(debt.calc.remainingPrincipal)}</span>
                                    </div>
                                    <div>
                                      Interest Remaining: <span className="text-foreground font-bold">{formatCurrency(debt.calc.remainingInterest)}</span>
                                    </div>
                                    <div>
                                      Payments Left: <span className="text-foreground font-bold">{debt.calc.paymentsRemaining} cycles</span>
                                    </div>
                                  </div>
                                </div>

                                {/* Next Payment information banner */}
                                {!isPaid && (
                                  <div className="flex items-center gap-2 p-2.5 rounded-xl bg-primary/5 border border-primary/10 text-[10px] sm:text-xs">
                                    <AlertCircle className="h-4 w-4 text-primary shrink-0" />
                                    <span className="text-muted-foreground">
                                      Next estimated payment of <strong className="text-foreground">{formatCurrency(debt.calc.emiAmount)}</strong> is due on <strong className="text-foreground">{formatSafeDate(debt.calc.nextPaymentDate, "MMMM dd, yyyy")}</strong> ({debt.calc.paymentsRemaining} payments remaining).
                                    </span>
                                  </div>
                                )}

                                {/* Action row */}
                                <div className="flex flex-wrap gap-2 pt-1.5 items-center justify-between border-t border-border/60">
                                  <div className="flex gap-2">
                                    {!isPaid && (
                                      <Button
                                        onClick={(e) => handleOpenRepay(debt, e)}
                                        size="xs"
                                        className="rounded-lg bg-primary hover:bg-primary/90 text-white font-semibold text-xs py-1.5 px-3 h-auto"
                                      >
                                        Record Repayment
                                      </Button>
                                    )}
                                  </div>
                                  <div className="flex gap-1.5 ml-auto">
                                    <Button
                                      onClick={(e) => handleEdit(debt, e)}
                                      variant="ghost"
                                      size="xs"
                                      className="rounded-lg h-7 w-7 p-0"
                                    >
                                      <Edit2 className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                      onClick={(e) => handleDelete(debt.id, e)}
                                      variant="ghost"
                                      size="xs"
                                      className="rounded-lg h-7 w-7 p-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  </div>
                                </div>

                                {/* Payment History timeline ledger */}
                                <div className="space-y-2 pt-2 border-t border-border/40">
                                  <div className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground uppercase">
                                    <History className="h-3.5 w-3.5 text-muted-foreground" />
                                    <span>Payment Ledger History</span>
                                  </div>
                                  {(debt.repayments || []).length === 0 ? (
                                    <p className="text-[10px] text-muted-foreground italic pl-1">
                                      No repayment records logged for this loan yet.
                                    </p>
                                  ) : (
                                    <div className="space-y-1.5 max-h-[160px] overflow-y-auto no-scrollbar pr-1">
                                      {debt.repayments?.map((pay, idx) => (
                                        <div
                                          key={pay.id || idx}
                                          className="flex items-center justify-between p-2 rounded-xl bg-background/50 border border-border/30 text-[10px]"
                                        >
                                          <div>
                                            <span className="font-bold text-emerald-500">+{formatCurrency(pay.amount)}</span>
                                            <span className="text-muted-foreground mx-1.5">|</span>
                                            <span className="text-muted-foreground">{pay.notes}</span>
                                          </div>
                                          <div className="text-right text-[9px] text-muted-foreground font-semibold">
                                            <span>{formatSafeDate(pay.date, "MMM dd, yyyy")}</span>
                                            <span className="block text-[8px] text-muted-foreground mt-0.5">
                                              P: {formatCurrency(pay.principalPortion)} / I: {formatCurrency(pay.interestPortion)}
                                            </span>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </Card>
                    );
                  })}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </div>
      )}

      {/* Form Dialog Modal */}
      <DebtForm
        open={formOpen}
        onOpenChange={setFormOpen}
        debtId={selectedDebt?.id}
        initialData={
          selectedDebt
            ? {
                debtName: selectedDebt.debtName,
                personName: selectedDebt.personName,
                notes: selectedDebt.notes,
                debtType: selectedDebt.debtType,
                amount: selectedDebt.amount,
                interestRate: selectedDebt.interestRate || 0,
                interestType: selectedDebt.interestType || "simple",
                repaymentFrequency: selectedDebt.repaymentFrequency || "monthly",
                date: selectedDebt.date,
                dueDate: selectedDebt.dueDate,
                status: selectedDebt.status,
                repayments: selectedDebt.repayments || [],
              }
            : undefined
        }
      />

      {/* Record Repayment Dialog */}
      <Dialog open={repaymentOpen} onOpenChange={setRepaymentOpen}>
        <DialogContent className="sm:max-w-[400px] premium-dropdown border-border select-none">
          <DialogHeader>
            <DialogTitle>Record Loan Repayment</DialogTitle>
            <DialogDescription>
              {repaymentDebt
                ? `Register payments made for "${repaymentDebt.debtName}". This automatically creates an expense entry.`
                : "Select an outstanding loan and enter the payment amount to register it as an expense."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2 text-xs">
            {/* Select Debt dropdown if opening from quick actions */}
            {!repaymentDebt && (
              <div className="space-y-2">
                <Label htmlFor="selectDebt">Select Debt / Loan</Label>
                <Select
                  value={selectedDebtId}
                  onValueChange={(val) => {
                    setSelectedDebtId(val || "");
                  }}
                >
                  <SelectTrigger className="bg-background/50 border-input text-xs">
                    <SelectValue placeholder="Choose a debt to repay" />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border">
                    {debts
                      .filter((d) => calculateDebtDetails(d).outstandingBalance > 0)
                      .map((d) => (
                        <SelectItem key={d.id} value={d.id}>
                          {d.debtName} ({d.personName}) - {formatCurrency(calculateDebtDetails(d).outstandingBalance)} left
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {/* Amount input */}
            <div className="space-y-2">
              <Label htmlFor="repayAmount">Payment Amount (INR)</Label>
              <Input
                id="repayAmount"
                type="number"
                placeholder="0.00"
                className="bg-background/50 text-xs"
                value={repayAmount}
                onChange={(e) => setRepayAmount(e.target.value)}
                disabled={repaySubmitting}
              />
            </div>

            {/* Date popover selector */}
            <div className="space-y-2 flex flex-col">
              <Label htmlFor="repayDate">Repayment Date</Label>
              <Popover>
                <PopoverTrigger render={
                  <Button
                    variant="outline"
                    className="w-full justify-start text-left font-normal bg-background/50 border-input hover:bg-accent text-xs"
                    disabled={repaySubmitting}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4 text-muted-foreground" />
                    <span>{format(repayDate, "MMM dd, yyyy")}</span>
                  </Button>
                } />
                <PopoverContent className="w-auto p-0 border-border" align="start">
                  <Calendar
                    mode="single"
                    selected={repayDate}
                    onSelect={(date) => setRepayDate(date || new Date())}
                    className="bg-card text-foreground"
                  />
                </PopoverContent>
              </Popover>
            </div>

            {/* Notes Textarea */}
            <div className="space-y-2">
              <Label htmlFor="repayNotes">Notes / Description</Label>
              <Textarea
                id="repayNotes"
                placeholder="Payment description (e.g. Month 1 EMI)..."
                className="bg-background/50 resize-none h-16 text-xs"
                value={repayNotes}
                onChange={(e) => setRepayNotes(e.target.value)}
                disabled={repaySubmitting}
              />
            </div>
          </div>
          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setRepaymentOpen(false)}
              disabled={repaySubmitting}
            >
              Cancel
            </Button>
            <Button
              onClick={handleAddRepayment}
              disabled={repaySubmitting}
              className="min-w-[100px]"
            >
              {repaySubmitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Recording...
                </>
              ) : (
                "Save Repayment"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function DebtsPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={6} />}>
      <DebtsContent />
    </Suspense>
  );
}
