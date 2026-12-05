"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
import {
  adjustWalletBalance,
  addDocument,
  deleteDocument,
  getDocuments,
  onSnapshotListener,
  orderBy,
  recordNotificationIfNew,
  setDocument,
  Timestamp,
  updateDocument,
  where,
} from "@/lib/firebase/firestore";
import { BILL_CATEGORIES } from "@/lib/constants";
import {
  formatSafeDate,
  getISTDateParts,
  getISTMonthBoundsFromKey,
  getISTMonthKeyFromDate,
  getISTYearMonth,
  isWithinISTBounds,
  toISTCalendarDate,
  toSafeDate,
} from "@/lib/date-utils";
import { roundAmount } from "@/lib/money";
import { formatCurrency } from "@/lib/utils";
import {
  AttachmentMeta,
  BillCategory,
  BillFrequency,
  BillReminder,
  Budget,
  EmiPaymentRecord,
  Wallet,
} from "@/types";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading-skeleton";
import { AttachmentField } from "@/components/shared/attachment-field";
import { ModuleExportButtons } from "@/components/shared/module-export-buttons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
  Receipt,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Edit2,
  Trash2,
  Loader2,
  History,
} from "lucide-react";
import { addMonths, addYears } from "date-fns";
import { toast } from "sonner";

function computeBillLiveStatus(
  bill: BillReminder
): "upcoming" | "due_today" | "overdue" | "paid" {
  if (bill.status === "paid" && bill.frequency === "one_time") return "paid";
  const due = toSafeDate(bill.dueDate);
  if (!due) return bill.status;
  const nowParts = getISTDateParts(new Date());
  const dueParts = getISTDateParts(due);

  const nowKey = `${nowParts.year}-${String(nowParts.month).padStart(2, "0")}-${String(nowParts.day).padStart(2, "0")}`;
  const dueKey = `${dueParts.year}-${String(dueParts.month).padStart(2, "0")}-${String(dueParts.day).padStart(2, "0")}`;

  if (dueKey === nowKey) return "due_today";
  if (dueKey < nowKey) return "overdue";
  return "upcoming";
}

function advanceBillDueDate(current: Date, frequency: BillFrequency): Date {
  if (frequency === "monthly") return addMonths(current, 1);
  if (frequency === "quarterly") return addMonths(current, 3);
  if (frequency === "half_yearly") return addMonths(current, 6);
  if (frequency === "yearly") return addYears(current, 1);
  return current;
}

export default function BillsPage() {
  const { user } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [bills, setBills] = useState<BillReminder[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [filterStatus, setFilterStatus] = useState<
    "all" | "upcoming" | "due_today" | "overdue" | "paid"
  >("all");

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BillReminder | null>(null);
  const [billName, setBillName] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDateStr, setDueDateStr] = useState(() => new Date().toISOString().slice(0, 10));
  const [frequency, setFrequency] = useState<BillFrequency>("monthly");
  const [category, setCategory] = useState<BillCategory>("electricity");
  const [walletId, setWalletId] = useState("");
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [reminderDaysInput, setReminderDaysInput] = useState("5,2,0");
  const [notes, setNotes] = useState("");
  const [attachment, setAttachment] = useState<AttachmentMeta | null>(null);
  // EMI tracking fields
  const [isEmi, setIsEmi] = useState(false);
  const [principalAmount, setPrincipalAmount] = useState("");
  const [interestRate, setInterestRate] = useState("");
  const [outstandingBalance, setOutstandingBalance] = useState("");
  const [totalTenureMonths, setTotalTenureMonths] = useState("");
  const [saving, setSaving] = useState(false);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [emiHistoryBill, setEmiHistoryBill] = useState<BillReminder | null>(null);

  useEffect(() => {
    if (!user) return;
    const unsubBills = onSnapshotListener(
      user.uid,
      "bills",
      (docs) => {
        setBills(docs as BillReminder[]);
        setLoading(false);
      },
      [orderBy("dueDate", "asc")]
    );
    const unsubWallets = onSnapshotListener(user.uid, "wallets", (docs) => {
      setWallets((docs as Wallet[]).filter((w) => !w.isArchived));
    });
    return () => {
      unsubBills();
      unsubWallets();
    };
  }, [user]);

  const enrichedBills = useMemo(
    () =>
      bills.map((b) => ({
        ...b,
        liveStatus: computeBillLiveStatus(b),
      })),
    [bills]
  );

  // Deduplicated reminders for due/overdue bills
  useEffect(() => {
    if (!user || enrichedBills.length === 0) return;
    enrichedBills.forEach((b) => {
      if (!b.reminderEnabled || b.liveStatus === "paid") return;
      const due = toSafeDate(b.dueDate);
      if (!due) return;
      const dueKey = formatSafeDate(due, "yyyy-MM-dd");
      if (b.liveStatus === "overdue" || b.liveStatus === "due_today") {
        recordNotificationIfNew(user.uid, `bill_${b.liveStatus}_${b.id}_${dueKey}`, {
          type: b.isEmi ? "emi_reminder" : "bill_reminder",
          priority: "high",
          title:
            b.liveStatus === "overdue"
              ? `Overdue ${b.isEmi ? "EMI" : "Bill"}: ${b.billName}`
              : `${b.isEmi ? "EMI" : "Bill"} Due Today: ${b.billName}`,
          message: `${b.billName} (${formatCurrency(b.amount)}) was due on ${formatSafeDate(due, "MMM dd, yyyy")}.`,
          actionUrl: "/bills",
        }).catch(() => {});
      }
    });
  }, [user, enrichedBills]);

  const filteredBills = useMemo(() => {
    if (filterStatus === "all") return enrichedBills;
    return enrichedBills.filter((b) => b.liveStatus === filterStatus);
  }, [enrichedBills, filterStatus]);

  const totals = useMemo(() => {
    const overdue = enrichedBills
      .filter((b) => b.liveStatus === "overdue")
      .reduce((s, b) => s + b.amount, 0);
    const dueSoon = enrichedBills
      .filter((b) => b.liveStatus === "upcoming" || b.liveStatus === "due_today")
      .reduce((s, b) => s + b.amount, 0);
    const totalEmiPrincipalRemaining = enrichedBills
      .filter((b) => b.isEmi)
      .reduce((s, b) => s + (Number(b.outstandingBalance) || 0), 0);
    return { overdue, dueSoon, totalEmiPrincipalRemaining };
  }, [enrichedBills]);

  const openCreate = () => {
    setEditing(null);
    setBillName("");
    setAmount("");
    setDueDateStr(new Date().toISOString().slice(0, 10));
    setFrequency("monthly");
    setCategory("electricity");
    setWalletId("");
    setReminderEnabled(true);
    setReminderDaysInput("5,2,0");
    setNotes("");
    setAttachment(null);
    setIsEmi(false);
    setPrincipalAmount("");
    setInterestRate("");
    setOutstandingBalance("");
    setTotalTenureMonths("");
    setModalOpen(true);
  };

  const openEdit = (bill: BillReminder) => {
    setEditing(bill);
    setBillName(bill.billName);
    setAmount(String(bill.amount));
    setDueDateStr(
      formatSafeDate(bill.dueDate, "yyyy-MM-dd", new Date().toISOString().slice(0, 10))
    );
    setFrequency(bill.frequency);
    setCategory(bill.category);
    setWalletId(bill.walletId || "");
    setReminderEnabled(bill.reminderEnabled !== false);
    setReminderDaysInput((bill.reminderDays || [5, 2, 0]).join(","));
    setNotes(bill.notes || "");
    setAttachment(bill.attachment || null);
    setIsEmi(Boolean(bill.isEmi));
    setPrincipalAmount(bill.principalAmount ? String(bill.principalAmount) : "");
    setInterestRate(bill.interestRate ? String(bill.interestRate) : "");
    setOutstandingBalance(bill.outstandingBalance ? String(bill.outstandingBalance) : "");
    setTotalTenureMonths(bill.totalTenureMonths ? String(bill.totalTenureMonths) : "");
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const amt = Number(amount);
    if (!billName.trim() || !Number.isFinite(amt) || amt <= 0) {
      toast.error("Enter a valid bill name and positive amount");
      return;
    }

    const catMeta = BILL_CATEGORIES.find((c) => c.value === category);
    const selectedWallet = wallets.find((w) => w.id === walletId);
    const dueDt = toISTCalendarDate(new Date(`${dueDateStr}T12:00:00+05:30`));
    const reminderDays = reminderDaysInput
      .split(",")
      .map((s) => Number.parseInt(s.trim(), 10))
      .filter((n) => Number.isFinite(n) && n >= 0);

    setSaving(true);
    try {
      const payload: Record<string, any> = {
        userId: user.uid,
        billName: billName.trim(),
        amount: roundAmount(amt),
        dueDate: Timestamp.fromDate(dueDt),
        frequency,
        category,
        expenseCategory: catMeta?.expenseCategory || "other",
        walletId: selectedWallet?.id || null,
        walletName: selectedWallet?.name || null,
        status: editing?.status || "upcoming",
        reminderEnabled,
        reminderDays: reminderDays.length > 0 ? reminderDays : [5, 2, 0],
        notes: notes.trim(),
        attachment: attachment || null,
        isEmi: isEmi || category === "loan_emi",
        principalAmount: principalAmount ? Number(principalAmount) : null,
        interestRate: interestRate ? Number(interestRate) : null,
        outstandingBalance: outstandingBalance
          ? Number(outstandingBalance)
          : principalAmount
          ? Number(principalAmount)
          : null,
        totalTenureMonths: totalTenureMonths ? Number(totalTenureMonths) : null,
        paidInstallments: editing?.paidInstallments || 0,
        emiHistory: editing?.emiHistory || [],
      };

      if (editing) {
        await updateDocument(user.uid, "bills", editing.id, payload);
        toast.success("Bill / EMI updated");
      } else {
        await addDocument(user.uid, "bills", payload);
        toast.success("Bill / EMI reminder added");
      }
      setModalOpen(false);
    } catch (err) {
      console.error(err);
      toast.error("Failed to save bill");
    } finally {
      setSaving(false);
    }
  };

  const handleMarkPaid = async (bill: BillReminder) => {
    if (!user) return;
    const dueDt = toSafeDate(bill.dueDate) || new Date();
    const periodKey = formatSafeDate(dueDt, "yyyy-MM-dd");
    if (bill.lastPaidPeriodKey === periodKey) {
      toast.info(`Payment for ${periodKey} already recorded.`);
      return;
    }

    const deterministicExpenseId = `bill_${bill.id}_${periodKey}`;
    setPayingId(bill.id);
    try {
      const paymentDate = new Date();
      const expCategory =
        bill.expenseCategory ||
        BILL_CATEGORIES.find((c) => c.value === bill.category)?.expenseCategory ||
        "other";

      await setDocument(
        user.uid,
        "expenses",
        deterministicExpenseId,
        {
          amount: roundAmount(bill.amount),
          category: expCategory,
          date: Timestamp.fromDate(paymentDate),
          notes: `${bill.isEmi ? "EMI" : "Bill"} paid: ${bill.billName}`,
          walletId: bill.walletId || null,
          walletName: bill.walletName || null,
          billId: bill.id,
          periodKey,
          createdAt: Timestamp.now(),
        },
        false
      );

      if (bill.walletId) {
        await adjustWalletBalance(user.uid, bill.walletId, -Number(bill.amount));
      }

      // Update monthly budget spent if applicable
      const monthKey = getISTMonthKeyFromDate(paymentDate) || getISTYearMonth().monthKey;
      const budgets = (await getDocuments(user.uid, "budgets", [
        where("month", "==", monthKey),
      ])) as Budget[];
      const targetBudget = budgets.find((b) => b.category === expCategory);
      if (targetBudget) {
        const bounds = getISTMonthBoundsFromKey(monthKey);
        const monthExpenses = await getDocuments(user.uid, "expenses", [
          where("date", ">=", bounds.startTimestamp),
          where("date", "<", bounds.endTimestamp),
        ]);
        const newSpent = monthExpenses
          .filter(
            (e: any) =>
              e.category === targetBudget.category &&
              isWithinISTBounds(e.date, bounds.start, bounds.endExclusive)
          )
          .reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0);
        await updateDocument(user.uid, "budgets", targetBudget.id, { spent: newSpent });
      }

      const updatePayload: Record<string, any> = {
        lastPaidDate: Timestamp.fromDate(paymentDate),
        lastPaidPeriodKey: periodKey,
      };

      if (bill.isEmi && typeof bill.outstandingBalance === "number") {
        const annualRate = Number(bill.interestRate || 0);
        const monthlyRate = annualRate / 12 / 100;
        const interestPortion = roundAmount(bill.outstandingBalance * monthlyRate);
        const principalPortion = roundAmount(
          Math.min(bill.outstandingBalance, Math.max(0, bill.amount - interestPortion))
        );
        const remainingBalance = roundAmount(
          Math.max(0, bill.outstandingBalance - principalPortion)
        );
        const record: EmiPaymentRecord = {
          id: `emi_${crypto.randomUUID()}`,
          date: Timestamp.fromDate(paymentDate),
          amount: roundAmount(bill.amount),
          principalPortion,
          interestPortion,
          remainingBalance,
          periodKey,
          expenseId: deterministicExpenseId,
        };
        updatePayload.outstandingBalance = remainingBalance;
        updatePayload.paidInstallments = (bill.paidInstallments || 0) + 1;
        updatePayload.emiHistory = [...(bill.emiHistory || []), record];
      }

      if (bill.frequency === "one_time") {
        updatePayload.status = "paid";
      } else {
        const nextDue = advanceBillDueDate(dueDt, bill.frequency);
        updatePayload.dueDate = Timestamp.fromDate(nextDue);
        updatePayload.status = "upcoming";
      }

      await updateDocument(user.uid, "bills", bill.id, updatePayload);
      toast.success(`Marked "${bill.billName}" as paid and recorded expense.`);
    } catch (err) {
      console.error(err);
      toast.error("Failed to record bill payment");
    } finally {
      setPayingId(null);
    }
  };

  const handleDelete = async (bill: BillReminder) => {
    if (!user) return;
    if (confirm(`Delete "${bill.billName}"?`)) {
      try {
        await deleteDocument(user.uid, "bills", bill.id);
        toast.success("Bill deleted");
      } catch {
        toast.error("Failed to delete bill");
      }
    }
  };

  const statusBadge = (status: string) => {
    switch (status) {
      case "overdue":
        return <Badge className="bg-red-500 text-white border-none text-[10px]">Overdue</Badge>;
      case "due_today":
        return <Badge className="bg-amber-500 text-white border-none text-[10px]">Due Today</Badge>;
      case "paid":
        return <Badge className="bg-emerald-500 text-white border-none text-[10px]">Paid</Badge>;
      default:
        return <Badge variant="outline" className="text-[10px]">Upcoming</Badge>;
    }
  };

  return (
    <>
      <PageHeader
        title="Bills & EMI Reminders"
        description="Track rent, utilities, credit cards, insurance, and loan EMIs with principal/interest schedules."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <ModuleExportButtons
              testIdPrefix="bills"
              buildTable={() => ({
                title: "Bills & EMI Schedule",
                subtitle: "Upcoming, overdue, and recurring payment obligations",
                userName: user?.displayName || user?.email || "Budgetly User",
                periodLabel: filterStatus === "all" ? "All Obligations" : `Filter: ${filterStatus}`,
                summaryMetrics: [
                  { label: "Overdue", value: `${totals.overdue}`, numericAmount: totals.overdue },
                  { label: "Upcoming / Due", value: `${totals.dueSoon}`, numericAmount: totals.dueSoon },
                  { label: "Total Records", value: `${filteredBills.length}` },
                ],
                headers: ["Bill / EMI", "Type", "Due Date (IST)", "Frequency", "Amount (INR)", "Status"],
                rows: filteredBills.map((b) => [
                  b.billName,
                  b.isEmi ? "EMI" : "Bill",
                  formatSafeDate(b.dueDate, "yyyy-MM-dd"),
                  b.frequency,
                  b.amount,
                  b.liveStatus,
                ]),
                filenamePrefix: "budgetly_bills_emis",
              })}
            />
            <Button onClick={openCreate} data-testid="bills-add-btn" className="rounded-xl bg-primary hover:bg-primary/95">
              <Plus className="mr-2 h-4 w-4" /> Add Bill / EMI
            </Button>
          </div>
        }
      />

      {loading ? (
        <ListSkeleton rows={6} />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 select-none">
            <Card className="glass-card border-red-500/20 p-4">
              <span className="text-[10px] font-semibold uppercase text-muted-foreground flex items-center gap-1">
                <AlertTriangle className="h-3.5 w-3.5 text-red-500" /> Overdue Obligations
              </span>
              <p className="text-2xl font-black text-red-500 mt-1">
                {formatCurrency(totals.overdue)}
              </p>
            </Card>
            <Card className="glass-card border-border p-4">
              <span className="text-[10px] font-semibold uppercase text-muted-foreground flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-amber-500" /> Upcoming / Due Today
              </span>
              <p className="text-2xl font-black text-foreground mt-1">
                {formatCurrency(totals.dueSoon)}
              </p>
            </Card>
            <Card className="glass-card border-border p-4">
              <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                EMI Outstanding Principal
              </span>
              <p className="text-2xl font-black text-primary mt-1">
                {formatCurrency(totals.totalEmiPrincipalRemaining)}
              </p>
            </Card>
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap gap-2">
            {(["all", "overdue", "due_today", "upcoming", "paid"] as const).map((st) => (
              <Button
                key={st}
                size="xs"
                variant={filterStatus === st ? "default" : "outline"}
                onClick={() => setFilterStatus(st)}
                className="rounded-xl capitalize text-xs h-8 px-3"
              >
                {st.replace("_", " ")}
              </Button>
            ))}
          </div>

          {filteredBills.length === 0 ? (
            <EmptyState
              icon={<Receipt className="h-6 w-6" />}
              title="No bills or EMIs in this view"
              description="Add recurring rent, electricity, mobile, credit card, or loan EMI reminders."
              actionLabel="Add Bill / EMI"
              onAction={openCreate}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredBills.map((bill) => {
                const catMeta = BILL_CATEGORIES.find((c) => c.value === bill.category);
                return (
                  <Card key={bill.id} className="glass-card border-border">
                    <CardHeader className="pb-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xl">{catMeta?.icon || "🧾"}</span>
                          <div className="min-w-0">
                            <CardTitle className="text-base truncate">{bill.billName}</CardTitle>
                            <CardDescription className="text-xs capitalize">
                              {catMeta?.label || bill.category} • {bill.frequency.replace("_", "-")}
                            </CardDescription>
                          </div>
                        </div>
                        {statusBadge(bill.liveStatus)}
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div className="flex items-baseline justify-between">
                        <span className="text-2xl font-black text-primary">
                          {formatCurrency(bill.amount)}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          Due: {formatSafeDate(bill.dueDate, "MMM dd, yyyy")}
                        </span>
                      </div>

                      {bill.isEmi && (
                        <div className="p-2.5 rounded-xl bg-secondary/20 border border-border/50 text-[11px] space-y-1">
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Outstanding Balance</span>
                            <span className="font-bold">
                              {formatCurrency(bill.outstandingBalance || 0)}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Installments Paid</span>
                            <span className="font-semibold">
                              {bill.paidInstallments || 0}
                              {bill.totalTenureMonths ? ` / ${bill.totalTenureMonths}` : ""}
                            </span>
                          </div>
                        </div>
                      )}

                      {bill.notes && (
                        <p className="text-[11px] text-muted-foreground truncate">{bill.notes}</p>
                      )}

                      <div className="flex items-center gap-1.5 pt-2 border-t border-border/50">
                        {bill.liveStatus !== "paid" && (
                          <Button
                            size="sm"
                            onClick={() => handleMarkPaid(bill)}
                            disabled={payingId === bill.id}
                            className="h-8 text-xs flex-1 rounded-xl"
                          >
                            {payingId === bill.id ? (
                              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                            )}
                            Mark Paid
                          </Button>
                        )}
                        {bill.isEmi && (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            onClick={() => setEmiHistoryBill(bill)}
                            title="EMI payment history"
                          >
                            <History className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          onClick={() => openEdit(bill)}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-destructive"
                          onClick={() => handleDelete(bill)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Bill / EMI Form Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto premium-dropdown border-border">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Bill / EMI" : "Add Bill / EMI Reminder"}</DialogTitle>
            <DialogDescription>
              Schedule recurring utility bills, credit card dues, or loan EMIs.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Bill / EMI Name *</Label>
                <Input
                  data-testid="bill-name-input"
                  placeholder="House Rent, Car EMI, BESCOM"
                  value={billName}
                  onChange={(e) => setBillName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Amount (INR) *</Label>
                <Input
                  data-testid="bill-amount-input"
                  type="number"
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1.5">
                <Label>Category</Label>
                <Select
                  value={category}
                  onValueChange={(v) => {
                    const next = v as BillCategory;
                    setCategory(next);
                    if (next === "loan_emi") setIsEmi(true);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {BILL_CATEGORIES.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.icon} {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Frequency</Label>
                <Select value={frequency} onValueChange={(v) => setFrequency(v as BillFrequency)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="one_time">One-Time</SelectItem>
                    <SelectItem value="monthly">Monthly</SelectItem>
                    <SelectItem value="quarterly">Quarterly</SelectItem>
                    <SelectItem value="half_yearly">Half-Yearly</SelectItem>
                    <SelectItem value="yearly">Yearly</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Due Date</Label>
                <Input
                  type="date"
                  value={dueDateStr}
                  onChange={(e) => setDueDateStr(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Associated Wallet (Optional)</Label>
              <Select value={walletId} onValueChange={(v) => setWalletId(v || "")}>
                <SelectTrigger>
                  <SelectValue placeholder="None" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">None</SelectItem>
                  {wallets.map((w) => (
                    <SelectItem key={w.id} value={w.id}>
                      {w.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* EMI details toggle */}
            <div className="p-3 rounded-xl border border-border bg-secondary/20 space-y-3">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  className="accent-primary"
                  checked={isEmi}
                  onChange={(e) => setIsEmi(e.target.checked)}
                />
                Track EMI Principal, Interest & Outstanding Balance
              </label>
              {isEmi && (
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    type="number"
                    step="any"
                    placeholder="Principal Amount"
                    value={principalAmount}
                    onChange={(e) => setPrincipalAmount(e.target.value)}
                    className="h-8 text-xs"
                  />
                  <Input
                    type="number"
                    step="any"
                    placeholder="Interest Rate (% p.a.)"
                    value={interestRate}
                    onChange={(e) => setInterestRate(e.target.value)}
                    className="h-8 text-xs"
                  />
                  <Input
                    type="number"
                    step="any"
                    placeholder="Outstanding Balance"
                    value={outstandingBalance}
                    onChange={(e) => setOutstandingBalance(e.target.value)}
                    className="h-8 text-xs"
                  />
                  <Input
                    type="number"
                    placeholder="Total Tenure (Months)"
                    value={totalTenureMonths}
                    onChange={(e) => setTotalTenureMonths(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
              )}
            </div>

            <div className="p-3 rounded-xl border border-border bg-secondary/20 space-y-2">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  className="accent-primary"
                  checked={reminderEnabled}
                  onChange={(e) => setReminderEnabled(e.target.checked)}
                />
                Enable Bill Reminders (days before: {reminderDaysInput})
              </label>
              {reminderEnabled && (
                <Input
                  value={reminderDaysInput}
                  onChange={(e) => setReminderDaysInput(e.target.value)}
                  className="h-8 text-xs"
                  placeholder="5,2,0"
                />
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="h-14 resize-none"
              />
            </div>

            {user && (
              <div className="space-y-1.5">
                <Label>Bill / Invoice Attachment</Label>
                <AttachmentField
                  uid={user.uid}
                  recordType="bills"
                  value={attachment}
                  onChange={setAttachment}
                />
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" data-testid="bill-submit-btn" disabled={saving}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Save Bill / EMI
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* EMI Payment History Modal */}
      <Dialog open={!!emiHistoryBill} onOpenChange={(o) => !o && setEmiHistoryBill(null)}>
        <DialogContent className="sm:max-w-[520px] premium-dropdown border-border">
          <DialogHeader>
            <DialogTitle>{emiHistoryBill?.billName} — EMI Schedule History</DialogTitle>
            <DialogDescription>
              Principal vs interest breakdown per paid installment.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] overflow-y-auto divide-y divide-border/60">
            {!emiHistoryBill?.emiHistory || emiHistoryBill.emiHistory.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">
                No EMI installments marked as paid yet.
              </p>
            ) : (
              emiHistoryBill.emiHistory.map((item) => (
                <div key={item.id} className="py-3 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold">{formatSafeDate(item.date, "MMM dd, yyyy")}</p>
                    <p className="text-[10px] text-muted-foreground">
                      Principal: {formatCurrency(item.principalPortion)} • Interest:{" "}
                      {formatCurrency(item.interestPortion)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-primary">{formatCurrency(item.amount)}</p>
                    <p className="text-[10px] text-muted-foreground">
                      Bal: {formatCurrency(item.remainingBalance)}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
