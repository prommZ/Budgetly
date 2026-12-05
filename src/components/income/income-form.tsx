"use client";

import { useEffect, useRef, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { incomeSchema, IncomeFormData } from "@/lib/validators/income";
import { INCOME_SOURCES } from "@/lib/constants";
import { SUPPORTED_CURRENCIES, convertCurrencyAmount } from "@/lib/currency";
import { useAuthStore } from "@/stores/auth-store";
import {
  addDocument,
  adjustWalletBalance,
  onSnapshotListener,
  updateDocument,
} from "@/lib/firebase/firestore";
import { AttachmentMeta, RecurrenceFrequency, Wallet } from "@/types";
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
import { DateInput, toISTCalendarDate, toSafeDate } from "@/lib/date-utils";
import { roundAmount } from "@/lib/money";

interface IncomeFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  incomeId?: string;
  initialData?: {
    amount: number;
    originalAmount?: number;
    currency?: string;
    source: string;
    date: DateInput;
    notes: string;
    walletId?: string;
    isRecurring?: boolean;
    recurrenceFrequency?: RecurrenceFrequency;
    attachment?: AttachmentMeta | null;
  };
  onSuccess?: () => void;
}

export function IncomeForm({
  open,
  onOpenChange,
  incomeId,
  initialData,
  onSuccess,
}: IncomeFormProps) {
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
  } = useForm<IncomeFormData>({
    resolver: zodResolver(incomeSchema),
    defaultValues: {
      amount: undefined as any,
      source: "" as any,
      date: new Date(),
      notes: "",
      walletId: "",
      currency: baseCurrency,
      isRecurring: false,
      recurrenceFrequency: "none",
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
        setValue("source", initialData.source as any);
        setValue("date", toSafeDate(initialData.date) ?? (undefined as any));
        setValue("notes", initialData.notes || "");
        setValue("walletId", initialData.walletId || "");
        setValue("currency", initialData.currency || baseCurrency);
        setValue("isRecurring", Boolean(initialData.isRecurring));
        setValue("recurrenceFrequency", initialData.recurrenceFrequency || "none");
        setAttachment(initialData.attachment ?? null);
      } else {
        reset({
          amount: undefined as any,
          source: "" as any,
          date: new Date(),
          notes: "",
          walletId: "",
          currency: baseCurrency,
          isRecurring: false,
          recurrenceFrequency: "none",
        });
        setAttachment(null);
        setManualRate("");
      }
    }
  }, [open, initialData, setValue, reset, baseCurrency]);

  const onSubmit = async (values: IncomeFormData) => {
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
        source: values.source,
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
        attachment: attachment || null,
      };

      if (incomeId) {
        const prevWalletId = initialData?.walletId;
        const prevAmount = Number(initialData?.amount || 0);
        if (prevWalletId && prevWalletId === selectedWallet?.id) {
          const diff = convertedAmount - prevAmount;
          if (diff !== 0) await adjustWalletBalance(user.uid, prevWalletId, diff);
        } else {
          if (prevWalletId) await adjustWalletBalance(user.uid, prevWalletId, -prevAmount);
          if (selectedWallet?.id) await adjustWalletBalance(user.uid, selectedWallet.id, convertedAmount);
        }

        await updateDocument(user.uid, "income", incomeId, dataToSave);
        toast.success("Income updated successfully!");
      } else {
        await addDocument(user.uid, "income", dataToSave);
        if (selectedWallet?.id) {
          await adjustWalletBalance(user.uid, selectedWallet.id, convertedAmount);
        }
        toast.success("Income added successfully!");
      }

      onOpenChange(false);
      reset();
      if (onSuccess) onSuccess();
    } catch (error) {
      console.error(error);
      toast.error("Failed to save income. Please try again.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px] max-h-[90vh] overflow-y-auto premium-dropdown border-border">
        <DialogHeader>
          <DialogTitle>{incomeId ? "Edit Income" : "Add Income"}</DialogTitle>
          <DialogDescription>
            Record your incoming funds, deposit wallet, and recurring schedule.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 py-2">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="amount">Amount ({selectedCurrency})</Label>
              <Input
                id="amount"
                data-testid="income-amount"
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="source">Source</Label>
              <Controller
                name="source"
                control={control}
                render={({ field }) => (
                  <Select
                    onValueChange={field.onChange}
                    value={field.value ?? ""}
                    disabled={submitting}
                  >
                    <SelectTrigger data-testid="income-source-trigger" className="bg-background/50 border-input">
                      <SelectValue placeholder="Select source" />
                    </SelectTrigger>
                    <SelectContent>
                      {INCOME_SOURCES.map((src) => (
                        <SelectItem key={src.value} value={src.value} data-testid={`income-source-item-${src.value}`}>
                          <span className="mr-2">{src.icon}</span>
                          {src.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.source && (
                <p className="text-xs text-destructive">{errors.source.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Deposit Wallet</Label>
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

          <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-border bg-secondary/20">
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer select-none">
              <input
                type="checkbox"
                className="rounded border-border accent-primary"
                {...register("isRecurring")}
              />
              <Repeat className="h-3.5 w-3.5 text-emerald-500" />
              Recurring Income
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

          <div className="space-y-1.5">
            <Label htmlFor="notes">Notes (Optional)</Label>
            <Textarea
              id="notes"
              data-testid="income-notes"
              placeholder="Add details about this payment..."
              className="bg-background/50 resize-none h-16"
              disabled={submitting}
              {...register("notes")}
            />
            {errors.notes && <p className="text-xs text-destructive">{errors.notes.message}</p>}
          </div>

          {user && (
            <div className="space-y-1.5">
              <Label>Payslip / Invoice Attachment</Label>
              <AttachmentField
                uid={user.uid}
                recordType="income"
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
            <Button type="submit" data-testid="income-submit" disabled={submitting} className="min-w-[100px]">
              {submitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                "Save Income"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
