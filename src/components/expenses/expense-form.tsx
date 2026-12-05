"use client";

import { useEffect, useRef, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { expenseSchema, ExpenseFormData } from "@/lib/validators/expense";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import { SUPPORTED_CURRENCIES, convertCurrencyAmount } from "@/lib/currency";
import { useAuthStore } from "@/stores/auth-store";
import {
  addDocument,
  adjustWalletBalance,
  getDocuments,
  onSnapshotListener,
  recordNotificationIfNew,
  updateDocument,
  where,
} from "@/lib/firebase/firestore";
import { AttachmentMeta, Budget, RecurrenceFrequency, Wallet } from "@/types";
import { AttachmentField } from "@/components/shared/attachment-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { format } from "date-fns";
import { CalendarIcon, Loader2, Repeat } from "lucide-react";
import { toast } from "sonner";
import { Timestamp } from "firebase/firestore";
import {
  DateInput,
  getISTMonthBoundsFromKey,
  getISTMonthKeyFromDate,
  getISTYearMonth,
  isWithinISTBounds,
  toISTCalendarDate,
  toSafeDate,
} from "@/lib/date-utils";
import { roundAmount } from "@/lib/money";

interface ExpenseFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  expenseId?: string;
  initialData?: {
    amount: number;
    originalAmount?: number;
    currency?: string;
    category: string;
    date: DateInput;
    notes: string;
    walletId?: string;
    isRecurring?: boolean;
    recurrenceFrequency?: RecurrenceFrequency;
    merchantName?: string;
    attachment?: AttachmentMeta | null;
  };
  onSuccess?: () => void;
}

export function ExpenseForm({
  open,
  onOpenChange,
  expenseId,
  initialData,
  onSuccess,
}: ExpenseFormProps) {
  const { user, profile } = useAuthStore();
  const baseCurrency = (profile?.preferences?.currency || "INR").toUpperCase();
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [attachment, setAttachment] = useState<AttachmentMeta | null>(null);
  const [manualRate, setManualRate] = useState("");
  const [liveRates, setLiveRates] = useState<Record<string, number> | null>(null);
  const [ratesUnavailable, setRatesUnavailable] = useState(false);
  const [rateTimestamp, setRateTimestamp] = useState<string>("");

  const {
    register,
    handleSubmit,
    control,
    setValue,
    watch,
    reset,
    formState: { errors },
  } = useForm<ExpenseFormData>({
    resolver: zodResolver(expenseSchema),
    defaultValues: {
      amount: undefined as any,
      category: "" as any,
      date: new Date(),
      notes: "",
      walletId: "",
      currency: baseCurrency,
      isRecurring: false,
      recurrenceFrequency: "none",
      merchantName: "",
    },
  });

  const selectedCurrency = (watch("currency") || baseCurrency).toUpperCase();
  const isRecurring = watch("isRecurring");

  useEffect(() => {
    if (!user || !open) return;
    const unsub = onSnapshotListener(user.uid, "wallets", (docs) => {
      setWallets((docs as Wallet[]).filter((w) => !w.isArchived));
    });
    return () => unsub();
  }, [user, open]);

  useEffect(() => {
    if (!open || selectedCurrency === baseCurrency) return;
    let active = true;
    fetch(`/api/exchange-rates?base=${encodeURIComponent(baseCurrency)}`)
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        setLiveRates(data.rates || null);
        setRateTimestamp(data.timestamp || new Date().toISOString());
        setRatesUnavailable(Boolean(data.unavailableReason));
      })
      .catch(() => {
        if (active) setRatesUnavailable(true);
      });
    return () => {
      active = false;
    };
  }, [open, selectedCurrency, baseCurrency]);

  useEffect(() => {
    if (open) {
      if (initialData) {
        setValue("amount", initialData.originalAmount ?? initialData.amount);
        setValue("category", initialData.category as any);
        setValue("date", toSafeDate(initialData.date) ?? (undefined as any));
        setValue("notes", initialData.notes || "");
        setValue("walletId", initialData.walletId || "");
        setValue("currency", initialData.currency || baseCurrency);
        setValue("isRecurring", Boolean(initialData.isRecurring));
        setValue("recurrenceFrequency", initialData.recurrenceFrequency || "none");
        setValue("merchantName", initialData.merchantName || "");
        setAttachment(initialData.attachment ?? null);
      } else {
        reset({
          amount: undefined as any,
          category: "" as any,
          date: new Date(),
          notes: "",
          walletId: "",
          currency: baseCurrency,
          isRecurring: false,
          recurrenceFrequency: "none",
          merchantName: "",
        });
        setAttachment(null);
        setManualRate("");
      }
    }
  }, [open, initialData, setValue, reset, baseCurrency]);

  const onSubmit = async (values: ExpenseFormData) => {
    if (!user || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);

    try {
      const rawAmount = Number(values.amount);
      const txCurrency = (values.currency || baseCurrency).toUpperCase();
      let convertedAmount = rawAmount;
      let rateUsed = 1;
      let usedRateTimestamp = new Date().toISOString();

      if (txCurrency !== baseCurrency) {
        if (manualRate && Number(manualRate) > 0) {
          rateUsed = Number(manualRate);
          convertedAmount = roundAmount(rawAmount * rateUsed);
        } else if (liveRates) {
          const conv = convertCurrencyAmount(
            rawAmount,
            txCurrency,
            baseCurrency,
            baseCurrency,
            liveRates
          );
          if (conv.unavailable || conv.convertedAmount === null || conv.rateUsed === null) {
            toast.error(
              `Exchange rate for ${txCurrency} → ${baseCurrency} is unavailable. Enter a manual rate.`
            );
            setSubmitting(false);
            return;
          }
          convertedAmount = conv.convertedAmount;
          rateUsed = conv.rateUsed;
          usedRateTimestamp = rateTimestamp || usedRateTimestamp;
        } else {
          toast.error("Exchange rate unavailable. Please enter a manual conversion rate.");
          setSubmitting(false);
          return;
        }
      }

      const selectedWallet = wallets.find((w) => w.id === values.walletId);
      const dataToSave: Record<string, any> = {
        amount: roundAmount(convertedAmount),
        category: values.category,
        date: Timestamp.fromDate(values.date),
        notes: values.notes || "",
        walletId: selectedWallet?.id || null,
        walletName: selectedWallet?.name || null,
        currency: txCurrency,
        originalAmount: roundAmount(rawAmount),
        exchangeRate: rateUsed,
        rateTimestamp: usedRateTimestamp,
        isRecurring: Boolean(values.isRecurring),
        recurrenceFrequency: values.isRecurring ? values.recurrenceFrequency || "monthly" : "none",
        merchantName: values.merchantName?.trim() || null,
        attachment: attachment || null,
      };

      if (expenseId) {
        // Reconcile wallet balance delta if wallet or amount changed
        const prevWalletId = initialData?.walletId;
        const prevAmount = Number(initialData?.amount || 0);
        if (prevWalletId && prevWalletId === selectedWallet?.id) {
          const diff = prevAmount - convertedAmount;
          if (diff !== 0) await adjustWalletBalance(user.uid, prevWalletId, diff);
        } else {
          if (prevWalletId) await adjustWalletBalance(user.uid, prevWalletId, prevAmount);
          if (selectedWallet?.id) await adjustWalletBalance(user.uid, selectedWallet.id, -convertedAmount);
        }

        await updateDocument(user.uid, "expenses", expenseId, dataToSave);
        toast.success("Expense updated successfully!");
      } else {
        await addDocument(user.uid, "expenses", dataToSave);
        if (selectedWallet?.id) {
          await adjustWalletBalance(user.uid, selectedWallet.id, -convertedAmount);
        }
        toast.success("Expense added successfully!");

        // Budget Alert Check Trigger (deduplicated)
        try {
          const budgetMonth = getISTMonthKeyFromDate(values.date) || getISTYearMonth().monthKey;
          const budgets = await getDocuments(user.uid, "budgets", [
            where("month", "==", budgetMonth),
          ]);
          const matchingBudget = budgets.find(
            (b: any) => b.category === values.category
          ) as unknown as Budget | undefined;

          if (matchingBudget) {
            const monthBounds = getISTMonthBoundsFromKey(budgetMonth);
            const monthExpenses = await getDocuments(user.uid, "expenses", [
              where("date", ">=", monthBounds.startTimestamp),
              where("date", "<", monthBounds.endTimestamp),
            ]);
            const newSpent = monthExpenses
              .filter(
                (exp: any) =>
                  exp.category === values.category &&
                  isWithinISTBounds(exp.date, monthBounds.start, monthBounds.endExclusive)
              )
              .reduce((sum: number, exp: any) => sum + (Number(exp.amount) || 0), 0);

            await updateDocument(user.uid, "budgets", matchingBudget.id, { spent: newSpent });

            const limitAmount = matchingBudget.limit || 0;
            const spentPercentage = limitAmount > 0 ? Math.round((newSpent / limitAmount) * 100) : 0;

            if (spentPercentage >= 100) {
              await recordNotificationIfNew(user.uid, `budget_100_${budgetMonth}_${values.category}`, {
                type: "budget_alert",
                priority: "high",
                title: `Budget Exceeded for ${values.category}`,
                message: `You have exceeded your ${values.category} budget by ${spentPercentage - 100}% (${newSpent}/${limitAmount}).`,
                actionUrl: "/budgets",
              });
            } else if (spentPercentage >= 90) {
              await recordNotificationIfNew(user.uid, `budget_90_${budgetMonth}_${values.category}`, {
                type: "budget_alert",
                priority: "high",
                title: `Critical Budget Alert for ${values.category}`,
                message: `You have used ${spentPercentage}% of your monthly ${values.category} budget limit.`,
                actionUrl: "/budgets",
              });
            } else if (spentPercentage >= 80) {
              await recordNotificationIfNew(user.uid, `budget_80_${budgetMonth}_${values.category}`, {
                type: "budget_alert",
                priority: "medium",
                title: `Budget Alert for ${values.category}`,
                message: `You have used ${spentPercentage}% of your monthly ${values.category} budget limit.`,
                actionUrl: "/budgets",
              });
            }
          }
        } catch (budgetErr) {
          console.error("Budget syncing alert error:", budgetErr);
        }
      }

      onOpenChange(false);
      reset();
      if (onSuccess) onSuccess();
    } catch (error) {
      console.error(error);
      toast.error("Failed to save expense. Please try again.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px] max-h-[90vh] overflow-y-auto premium-dropdown border-border">
        <DialogHeader>
          <DialogTitle>{expenseId ? "Edit Expense" : "Add Expense"}</DialogTitle>
          <DialogDescription>
            Record where your money went, link a wallet, or attach a receipt.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 py-2">
          {/* Amount & Currency */}
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="amount">Amount ({selectedCurrency})</Label>
              <Input
                id="amount"
                data-testid="expense-amount"
                type="number"
                step="any"
                placeholder="0.00"
                className="bg-background/50"
                disabled={submitting}
                {...register("amount", { valueAsNumber: true })}
              />
              {errors.amount && (
                <p className="text-xs text-destructive">{errors.amount.message}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label>Currency</Label>
              <Controller
                name="currency"
                control={control}
                render={({ field }) => (
                  <Select
                    onValueChange={field.onChange}
                    value={field.value || baseCurrency}
                    disabled={submitting}
                  >
                    <SelectTrigger className="bg-background/50 border-input">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SUPPORTED_CURRENCIES.map((c) => (
                        <SelectItem key={c.code} value={c.code}>
                          {c.code} ({c.symbol})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </div>

          {selectedCurrency !== baseCurrency && (
            <div className="p-3 rounded-xl border border-border bg-secondary/20 space-y-2">
              <p className="text-[11px] text-muted-foreground">
                {ratesUnavailable
                  ? `Live rate unavailable. Enter conversion rate (1 ${selectedCurrency} = ? ${baseCurrency}):`
                  : `Auto-converts to ${baseCurrency} on save while preserving original ${selectedCurrency} amount.`}
              </p>
              <Input
                type="number"
                step="any"
                placeholder={`Optional manual rate (1 ${selectedCurrency} in ${baseCurrency})`}
                value={manualRate}
                onChange={(e) => setManualRate(e.target.value)}
                className="h-8 text-xs bg-background/50"
              />
            </div>
          )}

          {/* Category & Wallet */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="category">Category</Label>
              <Controller
                name="category"
                control={control}
                render={({ field }) => (
                  <Select
                    onValueChange={field.onChange}
                    value={field.value ?? ""}
                    disabled={submitting}
                  >
                    <SelectTrigger data-testid="expense-category-trigger" className="bg-background/50 border-input">
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent>
                      {EXPENSE_CATEGORIES.map((cat) => (
                        <SelectItem key={cat.value} value={cat.value} data-testid={`expense-category-item-${cat.value}`}>
                          <span className="mr-2">{cat.icon}</span>
                          {cat.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.category && (
                <p className="text-xs text-destructive">{errors.category.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Wallet / Account</Label>
              <Controller
                name="walletId"
                control={control}
                render={({ field }) => (
                  <Select
                    onValueChange={field.onChange}
                    value={field.value || ""}
                    disabled={submitting}
                  >
                    <SelectTrigger className="bg-background/50 border-input">
                      <SelectValue placeholder="Unassigned wallet" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">None (No wallet link)</SelectItem>
                      {wallets.map((w) => (
                        <SelectItem key={w.id} value={w.id}>
                          {w.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </div>

          {/* Date & Merchant */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5 flex flex-col">
              <Label htmlFor="date">Date</Label>
              <Controller
                name="date"
                control={control}
                render={({ field }) => (
                  <Popover>
                    <PopoverTrigger
                      render={
                        <Button
                          variant="outline"
                          className={`w-full justify-start text-left font-normal bg-background/50 border-input hover:bg-accent ${
                            !field.value && "text-muted-foreground"
                          }`}
                          disabled={submitting}
                        >
                          <CalendarIcon className="mr-2 h-4 w-4" />
                          {field.value ? format(field.value, "PPP") : <span>Pick a date</span>}
                        </Button>
                      }
                    />
                    <PopoverContent className="w-auto p-0 border-border" align="start">
                      <Calendar
                        mode="single"
                        selected={field.value}
                        onSelect={(date) => field.onChange(date ? toISTCalendarDate(date) : new Date())}
                        className="bg-card text-foreground border-none"
                      />
                    </PopoverContent>
                  </Popover>
                )}
              />
              {errors.date && <p className="text-xs text-destructive">{errors.date.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label>Merchant (Optional)</Label>
              <Input
                data-testid="expense-merchant"
                placeholder="e.g., Swiggy, Amazon"
                className="bg-background/50"
                disabled={submitting}
                {...register("merchantName")}
              />
            </div>
          </div>

          {/* Recurring Expense Toggle */}
          <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-border bg-secondary/20">
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer select-none">
              <input
                type="checkbox"
                data-testid="expense-recurring-checkbox"
                className="rounded border-border accent-primary"
                {...register("isRecurring")}
              />
              <Repeat className="h-3.5 w-3.5 text-primary" />
              Recurring Expense
            </label>
            {isRecurring && (
              <Controller
                name="recurrenceFrequency"
                control={control}
                render={({ field }) => (
                  <Select value={field.value || "monthly"} onValueChange={field.onChange}>
                    <SelectTrigger className="w-[130px] h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="daily">Daily</SelectItem>
                      <SelectItem value="weekly">Weekly</SelectItem>
                      <SelectItem value="monthly">Monthly</SelectItem>
                      <SelectItem value="quarterly">Quarterly</SelectItem>
                      <SelectItem value="yearly">Yearly</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            )}
          </div>

          {/* Notes Field */}
          <div className="space-y-1.5">
            <Label htmlFor="notes">Notes (Optional)</Label>
            <Textarea
              id="notes"
              data-testid="expense-notes"
              placeholder="Add details about this purchase..."
              className="bg-background/50 resize-none h-16"
              disabled={submitting}
              {...register("notes")}
            />
            {errors.notes && <p className="text-xs text-destructive">{errors.notes.message}</p>}
          </div>

          {/* Attachment Field */}
          {user && (
            <div className="space-y-1.5">
              <Label>Receipt / Document Attachment</Label>
              <AttachmentField
                uid={user.uid}
                recordType="expenses"
                value={attachment}
                onChange={setAttachment}
                disabled={submitting}
              />
            </div>
          )}

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" data-testid="expense-submit" disabled={submitting} className="min-w-[100px]">
              {submitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                "Save Expense"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
