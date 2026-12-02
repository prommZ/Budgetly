"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useAuthStore } from "@/stores/auth-store";
import { onSnapshotListener, deleteDocument, updateDocument, addDocument } from "@/lib/firebase/firestore";
import { formatCurrency } from "@/lib/utils";
import { toSafeDate, formatSafeDate } from "@/lib/date-utils";
import { Lend, Repayment } from "@/types";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading-skeleton";
import { LendForm } from "@/components/lending/lend-form";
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
  ChevronDown,
  ChevronUp,
  History,
  Loader2,
  User,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { format, differenceInDays, addDays, addWeeks, addMonths, addYears } from "date-fns";
import { Timestamp } from "firebase/firestore";

function LendingContent() {
  const { user } = useAuthStore();
  const searchParams = useSearchParams();
  const action = searchParams.get("action");

  const [loading, setLoading] = useState(true);
  const [lends, setLends] = useState<Lend[]>([]);

  // Dialog and form states
  const [formOpen, setFormOpen] = useState(action === "add");
  const [selectedLend, setSelectedLend] = useState<Lend | null>(null);
  const [activeTab, setActiveTab] = useState<string>("all");

  // Repayments modal states
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnLend, setReturnLend] = useState<Lend | null>(null);
  const [selectedLendId, setSelectedLendId] = useState("");
  const [returnAmount, setReturnAmount] = useState("");
  const [returnDate, setReturnDate] = useState<Date>(new Date());
  const [returnNotes, setReturnNotes] = useState("");
  const [returnSubmitting, setReturnSubmitting] = useState(false);

  // URL action listener
  useEffect(() => {
    if (action === "receive") {
      const timer = setTimeout(() => {
        setReturnLend(null);
        setSelectedLendId("");
        setReturnAmount("");
        setReturnDate(new Date());
        setReturnNotes("");
        setReturnOpen(true);
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [action]);

  // Accordion open/collapsed list tracking
  const [expandedLendId, setExpandedLendId] = useState<string | null>(null);

  // Load Lending data in real time
  useEffect(() => {
    if (!user) return;

    const unsubscribe = onSnapshotListener(
      user.uid,
      "lends",
      (docs) => {
        setLends(docs as Lend[]);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user]);

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!user) return;
    if (confirm("Are you sure you want to delete this lending record?")) {
      try {
        await deleteDocument(user.uid, "lends", id);
        toast.success("Lending record deleted successfully");
      } catch (err) {
        console.error(err);
        toast.error("Failed to delete record");
      }
    }
  };

  const handleEdit = (lend: Lend, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedLend(lend);
    setFormOpen(true);
  };

  const handleAddNew = () => {
    setSelectedLend(null);
    setFormOpen(true);
  };

  const handleOpenReturnModal = (lend: Lend, e: React.MouseEvent) => {
    e.stopPropagation();
    setReturnLend(lend);
    setSelectedLendId(lend.id);
    setReturnAmount("");
    setReturnDate(new Date());
    setReturnNotes("");
    setReturnOpen(true);
  };

  const handleAddReturnPayment = async () => {
    const targetLend = returnLend || lends.find((l) => l.id === selectedLendId);
    if (!user || !targetLend) {
      toast.error("Please select a lending record");
      return;
    }

    const amountToReceive = Number(returnAmount);
    if (!amountToReceive || amountToReceive <= 0) {
      toast.error("Please enter a valid amount");
      return;
    }

    setReturnSubmitting(true);
    try {
      const calculations = calculateLendDetails(targetLend);
      const interestPaid = (targetLend.repayments || []).reduce((sum, r) => sum + r.interestPortion, 0);
      const remainingInterest = Math.max(0, calculations.interest - interestPaid);

      // Split amount: pay remaining interest first, then principal
      const interestPortion = Math.min(amountToReceive, remainingInterest);
      const principalPortion = Math.max(0, amountToReceive - interestPortion);

      const newRepayment: Repayment = {
        id: crypto.randomUUID(),
        amount: amountToReceive,
        date: Timestamp.fromDate(returnDate),
        principalPortion,
        interestPortion,
        notes: returnNotes || "Lending Return Received",
      };

      const updatedRepayments = [...(targetLend.repayments || []), newRepayment];
      const newPaid = updatedRepayments.reduce((sum, r) => sum + r.amount, 0);
      const isCleared = newPaid >= calculations.totalReturn;

      // Update Lend document
      await updateDocument(user.uid, "lends", targetLend.id, {
        repayments: updatedRepayments,
        status: isCleared ? "received" : "pending",
      });

      // Synchronize received payments as income logs
      await addDocument(user.uid, "income", {
        amount: amountToReceive,
        source: "other",
        date: Timestamp.fromDate(returnDate),
        notes: `Lend Return from ${targetLend.personName}: ${returnNotes || "Lending Return Received"}`,
      });

      // Create system notification for fully paid lending
      if (isCleared) {
        await addDocument(user.uid, "notifications", {
          type: "system",
          title: "🎉 Lent Money Fully Recovered!",
          message: `Awesome! "${targetLend.lendName}" lent to ${targetLend.personName} has been fully recovered (Total: ${formatCurrency(calculations.totalReturn)}).`,
          read: false,
          createdAt: Timestamp.now(),
        });
      }

      toast.success("Return payment recorded successfully!");
      setReturnOpen(false);
    } catch (err) {
      console.error(err);
      toast.error("Failed to record payment");
    } finally {
      setReturnSubmitting(false);
    }
  };

  // Unified calculations engine for a single lending document
  const calculateLendDetails = (lend: Lend) => {
    const P = lend.amount;
    const R = lend.interestRate || 0;
    const startDate = toSafeDate(lend.date);
    const endDate = toSafeDate(lend.returnDate);
    const repaymentsList = lend.repayments || [];

    // T = duration in years
    const durationInDays = startDate && endDate ? differenceInDays(endDate, startDate) : 0;
    const T = Math.max(0.01, durationInDays / 365.25);

    // Interest calculations
    const interest =
      lend.interestType === "none"
        ? 0
        : lend.interestType === "compound"
        ? P * Math.pow(1 + R / 100, T) - P
        : P * (R / 100) * T;

    const totalReturn = P + interest;
    const totalPaid = repaymentsList.reduce((sum, r) => sum + r.amount, 0);
    const outstandingBalance = Math.max(0, totalReturn - totalPaid);

    const paidInterest = repaymentsList.reduce((sum, r) => sum + r.interestPortion, 0);
    const paidPrincipal = repaymentsList.reduce((sum, r) => sum + r.principalPortion, 0);

    const remainingInterest = Math.max(0, interest - paidInterest);
    const remainingPrincipal = Math.max(0, P - paidPrincipal);

    const progressPercent = totalReturn > 0 ? Math.min(100, Math.round((totalPaid / totalReturn) * 100)) : 0;

    // Repayments frequency cycle estimation
    let cyclesPerYear = 12;
    if (lend.repaymentFrequency === "daily") cyclesPerYear = 365;
    else if (lend.repaymentFrequency === "weekly") cyclesPerYear = 52;
    else if (lend.repaymentFrequency === "quarterly") cyclesPerYear = 4;
    else if (lend.repaymentFrequency === "yearly") cyclesPerYear = 1;

    const totalCycles = Math.max(1, Math.round(T * cyclesPerYear));
    const emiAmount = totalReturn / totalCycles;
    const paymentsRemaining = Math.max(0, Math.ceil(outstandingBalance / emiAmount));

    // Next Payment Date estimate
    let nextPaymentDate: Date | null = startDate;
    if (repaymentsList.length > 0) {
      const lastRepayDate = toSafeDate(repaymentsList[repaymentsList.length - 1].date);
      if (lastRepayDate) nextPaymentDate = lastRepayDate;
    }
    if (nextPaymentDate) {
      if (lend.repaymentFrequency === "daily") nextPaymentDate = addDays(nextPaymentDate, 1);
      else if (lend.repaymentFrequency === "weekly") nextPaymentDate = addWeeks(nextPaymentDate, 1);
      else if (lend.repaymentFrequency === "monthly") nextPaymentDate = addMonths(nextPaymentDate, 1);
      else if (lend.repaymentFrequency === "quarterly") nextPaymentDate = addMonths(nextPaymentDate, 3);
      else if (lend.repaymentFrequency === "yearly") nextPaymentDate = addYears(nextPaymentDate, 1);
    }

    return {
      principal: P,
      interest,
      totalReturn,
      totalPaid,
      outstandingBalance,
      remainingInterest,
      remainingPrincipal,
      progressPercent,
      emiAmount,
      paymentsRemaining,
      nextPaymentDate,
      durationInDays,
    };
  };

  // Metrics aggregate sums
  let aggPrincipalLent = 0;
  let aggInterestEarned = 0;
  let aggTotalExpected = 0;
  let aggActualRecovered = 0;
  let aggOutstanding = 0;

  lends.forEach((l) => {
    const details = calculateLendDetails(l);
    aggPrincipalLent += details.principal;
    aggInterestEarned += details.interest;
    aggTotalExpected += details.totalReturn;
    aggActualRecovered += details.totalPaid;
    aggOutstanding += details.outstandingBalance;
  });

  const filteredLends = lends.filter((l) => {
    if (activeTab === "pending") return l.status === "pending";
    if (activeTab === "received") return l.status === "received";
    return true;
  });

  const toggleExpand = (id: string) => {
    setExpandedLendId(expandedLendId === id ? null : id);
  };

  const getLendHeaderLabel = (lend: Lend) => {
    if (lend.status === "received") {
      return { label: "Recovered", color: "text-emerald-500 bg-emerald-500/10 border-emerald-500/20" };
    }
    const today = new Date();
    const dueDate = toSafeDate(lend.returnDate);
    if (!dueDate) {
      return { label: "No due date", color: "text-muted-foreground bg-muted border-border" };
    }
    const days = differenceInDays(dueDate, today);
    if (days < 0) {
      return { label: `Overdue by ${Math.abs(days)} days`, color: "text-red-500 bg-red-500/10 border-red-500/20" };
    }
    if (days === 0) {
      return { label: "Due Today", color: "text-orange-500 bg-orange-500/10 border-orange-500/20" };
    }
    return { label: `${days} days left`, color: "text-muted-foreground bg-muted border-border" };
  };

  return (
    <>
      <PageHeader
        title="Lending Tracker"
        description="Track capital lent to friends or assets, manage simple/compound returns, and verify schedules."
        action={
          <Button onClick={handleAddNew} className="rounded-xl bg-primary hover:bg-primary/95 shadow-sm w-full sm:w-auto">
            <Plus className="mr-2 h-4 w-4" /> Lend Capital
          </Button>
        }
      />

      {loading ? (
        <ListSkeleton rows={6} />
      ) : (
        <div className="space-y-6 select-none">
          {/* Metrics Card Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <Card className="glass-card border-border hover:border-emerald-500/10 transition-colors">
              <CardContent className="pt-4 pb-3">
                <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider block">Principal Lent</span>
                <p className="text-base font-bold text-foreground mt-0.5">{formatCurrency(aggPrincipalLent)}</p>
              </CardContent>
            </Card>
            <Card className="glass-card border-border hover:border-cyan-500/10 transition-colors">
              <CardContent className="pt-4 pb-3">
                <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider block">Interest Expected</span>
                <p className="text-base font-bold text-cyan-500 mt-0.5">+{formatCurrency(aggInterestEarned)}</p>
              </CardContent>
            </Card>
            <Card className="glass-card border-border hover:border-indigo-500/10 transition-colors">
              <CardContent className="pt-4 pb-3">
                <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider block">Total Expected</span>
                <p className="text-base font-bold text-indigo-500 mt-0.5">{formatCurrency(aggTotalExpected)}</p>
              </CardContent>
            </Card>
            <Card className="glass-card border-border hover:border-emerald-500/10 transition-colors">
              <CardContent className="pt-4 pb-3">
                <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider block">Total Recovered</span>
                <p className="text-base font-bold text-emerald-500 mt-0.5">{formatCurrency(aggActualRecovered)}</p>
              </CardContent>
            </Card>
            <Card className="glass-card border-border hover:border-amber-500/10 transition-colors">
              <CardContent className="pt-4 pb-3">
                <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider block">Outstanding Return</span>
                <p className="text-base font-bold text-amber-500 mt-0.5">{formatCurrency(aggOutstanding)}</p>
              </CardContent>
            </Card>
          </div>

          {/* Filters tabs */}
          <Tabs defaultValue="all" value={activeTab} onValueChange={setActiveTab} className="w-full">
            <div className="flex justify-between items-center border-b border-border pb-1">
              <TabsList className="bg-muted/50 p-0.5 rounded-xl">
                <TabsTrigger value="all" className="rounded-lg text-xs font-semibold py-1.5 px-3">All</TabsTrigger>
                <TabsTrigger value="pending" className="rounded-lg text-xs font-semibold py-1.5 px-3">Pending Return</TabsTrigger>
                <TabsTrigger value="received" className="rounded-lg text-xs font-semibold py-1.5 px-3">Recovered</TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value={activeTab} className="mt-4">
              {filteredLends.length === 0 ? (
                <EmptyState
                  title={lends.length === 0 ? "No lending transactions yet" : "No matches found"}
                  description={
                    lends.length === 0
                      ? "Create an asset record to audit interest yield and payouts."
                      : "Try switching tabs to view other records."
                  }
                  actionLabel={lends.length === 0 ? "Lend Capital" : undefined}
                  onAction={lends.length === 0 ? handleAddNew : undefined}
                />
              ) : (
                <div className="space-y-4">
                  {filteredLends.map((lend) => {
                    const isExpanded = expandedLendId === lend.id;
                    const stats = calculateLendDetails(lend);
                    const statusLabel = getLendHeaderLabel(lend);

                    return (
                      <Card
                        key={lend.id}
                        className={`glass-card border-border hover:border-primary/20 transition-all overflow-hidden ${
                          isExpanded ? "ring-1 ring-primary/20" : ""
                        }`}
                      >
                        {/* Header details block */}
                        <div
                          onClick={() => toggleExpand(lend.id)}
                          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer select-none"
                        >
                          <div className="flex items-center gap-3">
                            <div className="h-9 w-9 rounded-xl bg-background border border-border flex items-center justify-center shrink-0 shadow-sm text-primary">
                              <User className="h-4 w-4" />
                            </div>
                            <div>
                              <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                                {lend.lendName}
                                <span className="text-xs font-normal text-muted-foreground">({lend.personName})</span>
                              </h3>
                              <p className="text-[10px] text-muted-foreground mt-0.5">
                                Terms: {lend.interestType === "none" ? "Interest-Free" : `${lend.interestRate}% ${lend.interestType}`} • Frequency: {lend.repaymentFrequency}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-4">
                            <div className="flex flex-col items-end">
                              <span className="text-sm font-bold text-foreground">
                                {formatCurrency(stats.outstandingBalance)}
                              </span>
                              <span className="text-[10px] text-muted-foreground">
                                Balance • {stats.progressPercent}% Cleared
                              </span>
                            </div>

                            <div className="flex items-center gap-2">
                              <Badge variant="outline" className={`text-[9px] font-semibold border ${statusLabel.color}`}>
                                {statusLabel.label}
                              </Badge>
                              {isExpanded ? (
                                <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" />
                              ) : (
                                <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Collapsible details content */}
                        <AnimatePresence initial={false}>
                          {isExpanded && (
                            <motion.div
                              initial={{ height: 0 }}
                              animate={{ height: "auto" }}
                              exit={{ height: 0 }}
                              className="overflow-hidden border-t border-border/50 bg-accent/10"
                            >
                              <div className="p-4 space-y-5">
                                {/* Details sub-blocks grid */}
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                  {/* Progress visualization */}
                                  <div className="space-y-2">
                                    <h4 className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Lending Recovery Progress</h4>
                                    <div className="space-y-1.5 pt-1">
                                      <Progress value={stats.progressPercent} className="h-2 bg-background/50" indicatorClassName="bg-emerald-500" />
                                      <div className="flex justify-between text-[10px] text-muted-foreground">
                                        <span>Recovered: {formatCurrency(stats.totalPaid)}</span>
                                        <span>Total: {formatCurrency(stats.totalReturn)}</span>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Math interest details */}
                                  <div className="space-y-1.5 text-xs">
                                    <h4 className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider mb-2">Amortization Details</h4>
                                    <div className="flex justify-between text-muted-foreground">
                                      <span>Lent Principal:</span>
                                      <span className="font-semibold text-foreground">{formatCurrency(stats.principal)}</span>
                                    </div>
                                    <div className="flex justify-between text-muted-foreground">
                                      <span>Interest Yield ({lend.interestRate}%):</span>
                                      <span className="font-semibold text-cyan-500">+{formatCurrency(stats.interest)}</span>
                                    </div>
                                    <div className="flex justify-between text-muted-foreground border-t border-border/40 pt-1 mt-1">
                                      <span>Total Receivables:</span>
                                      <span className="font-bold text-foreground">{formatCurrency(stats.totalReturn)}</span>
                                    </div>
                                  </div>

                                  {/* EMI scheduler calculations */}
                                  <div className="space-y-1.5 text-xs">
                                    <h4 className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider mb-2">Repayments Estimate</h4>
                                    <div className="flex justify-between text-muted-foreground">
                                      <span>Estimated EMI:</span>
                                      <span className="font-semibold text-foreground">{formatCurrency(stats.emiAmount)} / {lend.repaymentFrequency}</span>
                                    </div>
                                    <div className="flex justify-between text-muted-foreground">
                                      <span>Estimated Next Return:</span>
                                      <span className="font-semibold text-foreground">{formatSafeDate(stats.nextPaymentDate, "MMM dd, yyyy")}</span>
                                    </div>
                                    <div className="flex justify-between text-muted-foreground">
                                      <span>Outstanding Payments:</span>
                                      <span className="font-semibold text-foreground">{stats.paymentsRemaining} cycles</span>
                                    </div>
                                  </div>
                                </div>

                                {/* Custom notes text if present */}
                                {lend.notes && (
                                  <div className="p-3 rounded-xl bg-background/50 border border-border/40 text-xs text-muted-foreground">
                                    <span className="font-bold text-foreground block mb-1">Contract / Terms Notes:</span>
                                    {lend.notes}
                                  </div>
                                )}

                                {/* Action Buttons Panel & Timeline Ledger */}
                                <div className="border-t border-border/40 pt-4 flex flex-col md:flex-row gap-6">
                                  {/* Payout history Timeline */}
                                  <div className="flex-1 space-y-3">
                                    <h4 className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                                      <History className="h-3.5 w-3.5" /> Return Payments Timeline
                                    </h4>

                                    {(!lend.repayments || lend.repayments.length === 0) ? (
                                      <p className="text-[11px] text-muted-foreground py-2 italic">No payments recovered yet.</p>
                                    ) : (
                                      <div className="relative pl-4 border-l border-border space-y-3 py-1">
                                        {lend.repayments.map((repay: any) => (
                                          <div key={repay.id} className="relative text-xs">
                                            {/* dot */}
                                            <span className="absolute -left-[20.5px] top-1 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-4 ring-background shrink-0" />
                                            <div className="flex items-center justify-between text-[11px]">
                                              <span className="font-bold text-foreground">
                                                +{formatCurrency(repay.amount)}
                                              </span>
                                              <span className="text-[10px] text-muted-foreground">
                                                {formatSafeDate(repay.date, "MMM dd, yyyy")}
                                              </span>
                                            </div>
                                            <p className="text-[10px] text-muted-foreground mt-0.5 leading-relaxed">
                                              Portions: {formatCurrency(repay.principalPortion)} Principal | {formatCurrency(repay.interestPortion)} Interest • {repay.notes}
                                            </p>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>

                                  {/* Buttons settings */}
                                  <div className="flex flex-row md:flex-col justify-end gap-2 shrink-0 h-fit mt-auto md:w-[200px]">
                                    {lend.status === "pending" && (
                                      <Button
                                        onClick={(e) => handleOpenReturnModal(lend, e)}
                                        className="flex-1 rounded-xl bg-emerald-500 text-white hover:bg-emerald-600 text-xs font-semibold py-2"
                                      >
                                        <History className="mr-1.5 h-3.5 w-3.5" /> Record Return
                                      </Button>
                                    )}
                                    <div className="flex gap-2 w-full">
                                      <Button
                                        variant="outline"
                                        onClick={(e) => handleEdit(lend, e)}
                                        className="flex-1 rounded-xl text-xs font-semibold py-2 border-border"
                                      >
                                        <Edit2 className="h-3.5 w-3.5" />
                                      </Button>
                                      <Button
                                        variant="outline"
                                        onClick={(e) => handleDelete(lend.id, e)}
                                        className="flex-1 rounded-xl text-xs font-semibold text-destructive hover:bg-destructive/10 border-border py-2"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </Button>
                                    </div>
                                  </div>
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
      <LendForm
        open={formOpen}
        onOpenChange={setFormOpen}
        lendId={selectedLend?.id}
        initialData={
          selectedLend
            ? {
                lendName: selectedLend.lendName,
                personName: selectedLend.personName,
                amount: selectedLend.amount,
                interestRate: selectedLend.interestRate || 0,
                interestType: selectedLend.interestType || "none",
                repaymentFrequency: selectedLend.repaymentFrequency || "monthly",
                date: toSafeDate(selectedLend.date),
                returnDate: toSafeDate(selectedLend.returnDate),
                notes: selectedLend.notes,
              }
            : undefined
        }
      />

      {/* Record Return Payment Modal */}
      <Dialog open={returnOpen} onOpenChange={setReturnOpen}>
        <DialogContent className="sm:max-w-[400px] premium-dropdown border-border select-none">
          <DialogHeader>
            <DialogTitle>Record Return Payment</DialogTitle>
            <DialogDescription>
              {returnLend
                ? `Register returns collected for "${returnLend.lendName}". This automatically creates an income log.`
                : "Select an outstanding lending record and enter the payment amount to register it as income."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2 text-xs">
            {/* Select Lend dropdown if opening from quick actions */}
            {!returnLend && (
              <div className="space-y-2">
                <Label htmlFor="selectLend">Select Lending / Asset</Label>
                <Select
                  value={selectedLendId}
                  onValueChange={(val) => {
                    setSelectedLendId(val || "");
                  }}
                >
                  <SelectTrigger className="bg-background/50 border-input text-xs">
                    <SelectValue placeholder="Choose a lend to receive payment" />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border">
                    {lends
                      .filter((l) => calculateLendDetails(l).outstandingBalance > 0)
                      .map((l) => (
                        <SelectItem key={l.id} value={l.id}>
                          {l.lendName} ({l.personName}) - {formatCurrency(calculateLendDetails(l).outstandingBalance)} left
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {/* Amount input */}
            <div className="space-y-2">
              <Label htmlFor="returnAmount">Collected Amount (INR)</Label>
              <Input
                id="returnAmount"
                type="number"
                placeholder="0.00"
                className="bg-background/50 text-xs"
                value={returnAmount}
                onChange={(e) => setReturnAmount(e.target.value)}
                disabled={returnSubmitting}
              />
            </div>

            {/* Date popover selector */}
            <div className="space-y-2 flex flex-col">
              <Label htmlFor="returnDate">Return Date</Label>
              <Popover>
                <PopoverTrigger render={
                  <Button
                    variant="outline"
                    className="w-full justify-start text-left font-normal bg-background/50 border-input hover:bg-accent text-xs"
                    disabled={returnSubmitting}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4 text-muted-foreground" />
                    <span>{format(returnDate, "MMM dd, yyyy")}</span>
                  </Button>
                } />
                <PopoverContent className="w-auto p-0 border-border" align="start">
                  <Calendar
                    mode="single"
                    selected={returnDate}
                    onSelect={(date) => setReturnDate(date || new Date())}
                    className="bg-card text-foreground"
                  />
                </PopoverContent>
              </Popover>
            </div>

            {/* Notes Textarea */}
            <div className="space-y-2">
              <Label htmlFor="returnNotes">Notes / Details</Label>
              <Textarea
                id="returnNotes"
                placeholder="Return payment description (e.g. Month 1 return)..."
                className="bg-background/50 resize-none h-16 text-xs"
                value={returnNotes}
                onChange={(e) => setReturnNotes(e.target.value)}
                disabled={returnSubmitting}
              />
            </div>
          </div>
          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setReturnOpen(false)}
              disabled={returnSubmitting}
            >
              Cancel
            </Button>
            <Button
              onClick={handleAddReturnPayment}
              disabled={returnSubmitting}
              className="min-w-[100px]"
            >
              {returnSubmitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Recording...
                </>
              ) : (
                "Save Payment"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function LendingPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={6} />}>
      <LendingContent />
    </Suspense>
  );
}
