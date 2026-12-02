"use client";

import { useEffect, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { expenseSchema, ExpenseFormData } from "@/lib/validators/expense";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import { useAuthStore } from "@/stores/auth-store";
import { addDocument, updateDocument, getDocuments, where } from "@/lib/firebase/firestore";
import { Budget } from "@/types";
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
import { CalendarIcon, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Timestamp } from "firebase/firestore";
import { DateInput, getISTMonthBoundsFromKey, getISTMonthKeyFromDate, getISTYearMonth, isWithinISTBounds, toISTCalendarDate, toSafeDate } from "@/lib/date-utils";

interface ExpenseFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  expenseId?: string; // If passed, we are in Edit mode
  initialData?: {
    amount: number;
    category: string;
    date: DateInput;
    notes: string;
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
  const { user } = useAuthStore();
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    control,
    setValue,
    reset,
    formState: { errors },
  } = useForm<ExpenseFormData>({
    resolver: zodResolver(expenseSchema),
    defaultValues: {
      amount: undefined as any,
      category: "" as any,
      date: new Date(),
      notes: "",
    },
  });

  // Reset/populate form when dialog state or initialData changes
  useEffect(() => {
    if (open) {
      if (initialData) {
        setValue("amount", initialData.amount);
        setValue("category", initialData.category as any);
        setValue("date", toSafeDate(initialData.date) ?? (undefined as any));
        setValue("notes", initialData.notes || "");
      } else {
        reset({
          amount: undefined as any,
          category: "" as any,
          date: new Date(),
          notes: "",
        });
      }
    }
  }, [open, initialData, setValue, reset]);

  const onSubmit = async (values: ExpenseFormData) => {
    if (!user) return;
    setSubmitting(true);

    try {
      const dataToSave = {
        amount: Number(values.amount),
        category: values.category,
        date: Timestamp.fromDate(values.date),
        notes: values.notes || "",
      };

      if (expenseId) {
        await updateDocument(user.uid, "expenses", expenseId, dataToSave);
        toast.success("Expense updated successfully!");
      } else {
        await addDocument(user.uid, "expenses", dataToSave);
        toast.success("Expense added successfully!");

        // ─── Budget Alert Check Trigger ─────────────────────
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

            // Update budget spent field
            await updateDocument(user.uid, "budgets", matchingBudget.id, { spent: newSpent });

            const limitAmount = matchingBudget.limit || 0;
            const spentPercentage = limitAmount > 0 ? Math.round((newSpent / limitAmount) * 100) : 0;

            // Trigger notification alerts at 80%, 90%, 100%
            let title = "";
            let message = "";
            let triggerAlert = false;

            if (spentPercentage >= 100) {
              title = `🚨 Budget Exceeded for ${values.category}`;
              message = `You have exceeded your ${values.category} budget by ${spentPercentage - 100}%! (${newSpent}/${limitAmount})`;
              triggerAlert = true;
            } else if (spentPercentage >= 90) {
              title = `⚠️ Critical Budget Alert for ${values.category}`;
              message = `You have used ${spentPercentage}% of your monthly ${values.category} budget limit.`;
              triggerAlert = true;
            } else if (spentPercentage >= 80) {
              title = `💡 Budget Alert for ${values.category}`;
              message = `You have used ${spentPercentage}% of your monthly ${values.category} budget limit.`;
              triggerAlert = true;
            }

            if (triggerAlert) {
              await addDocument(user.uid, "notifications", {
                type: "budget_alert",
                title,
                message,
                read: false,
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
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px] premium-dropdown border-border">
        <DialogHeader>
          <DialogTitle>{expenseId ? "Edit Expense" : "Add Expense"}</DialogTitle>
          <DialogDescription>
            Record where your money went. Fill in the details below.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 py-2">
          {/* Amount Field */}
          <div className="space-y-2">
            <Label htmlFor="amount">Amount (INR)</Label>
            <Input
              id="amount"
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

          {/* Category Field */}
          <div className="space-y-2">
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
                  <SelectTrigger className="bg-background/50 border-input">
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>
                  <SelectContent>
                    {EXPENSE_CATEGORIES.map((cat) => (
                      <SelectItem key={cat.value} value={cat.value}>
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

          {/* Date Field */}
          <div className="space-y-2 flex flex-col">
            <Label htmlFor="date">Date</Label>
            <Controller
              name="date"
              control={control}
              render={({ field }) => (
                <Popover>
                  <PopoverTrigger render={
                    <Button
                      variant={"outline"}
                      className={`w-full justify-start text-left font-normal bg-background/50 border-input hover:bg-accent ${
                        !field.value && "text-muted-foreground"
                      }`}
                      disabled={submitting}
                    >
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {field.value ? format(field.value, "PPP") : <span>Pick a date</span>}
                    </Button>
                  } />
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
            {errors.date && (
              <p className="text-xs text-destructive">{errors.date.message}</p>
            )}
          </div>

          {/* Notes Field */}
          <div className="space-y-2">
            <Label htmlFor="notes">Notes (Optional)</Label>
            <Textarea
              id="notes"
              placeholder="Add details about this purchase..."
              className="bg-background/50 resize-none h-20"
              disabled={submitting}
              {...register("notes")}
            />
            {errors.notes && (
              <p className="text-xs text-destructive">{errors.notes.message}</p>
            )}
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting} className="min-w-[100px]">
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
