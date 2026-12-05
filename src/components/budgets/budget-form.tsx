"use client";

import { useEffect, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { budgetSchema, BudgetFormData } from "@/lib/validators/budget";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import { useAuthStore } from "@/stores/auth-store";
import {
  setDocument,
  updateDocument,
  getDocuments,
  where,
  Timestamp,
} from "@/lib/firebase/firestore";
import {
  getISTMonthBoundsFromKey,
  getISTYearMonth,
  isWithinISTBounds,
  parseMonthKey,
} from "@/lib/date-utils";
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
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

interface BudgetFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  budgetId?: string; // If passed, we are in Edit mode
  defaultMonth?: string;
  initialData?: {
    category: string;
    limit: number;
    month: string;
  };
  onSuccess?: () => void;
}

export function BudgetForm({
  open,
  onOpenChange,
  budgetId,
  defaultMonth,
  initialData,
  onSuccess,
}: BudgetFormProps) {
  const { user } = useAuthStore();
  const [submitting, setSubmitting] = useState(false);

  const fallbackMonth = defaultMonth || getISTYearMonth().monthKey;

  const {
    register,
    handleSubmit,
    control,
    setValue,
    reset,
    formState: { errors },
  } = useForm<BudgetFormData>({
    resolver: zodResolver(budgetSchema),
    defaultValues: {
      category: "" as any,
      limit: undefined as any,
      month: fallbackMonth,
    },
  });

  useEffect(() => {
    if (open) {
      if (initialData) {
        setValue("category", initialData.category as any);
        setValue("limit", initialData.limit);
        setValue("month", initialData.month);
      } else {
        reset({
          category: "" as any,
          limit: undefined as any,
          month: defaultMonth || getISTYearMonth().monthKey,
        });
      }
    }
  }, [open, initialData, defaultMonth, setValue, reset]);

  const onSubmit = async (values: BudgetFormData) => {
    if (!user) return;
    setSubmitting(true);

    try {
      if (budgetId) {
        await updateDocument(user.uid, "budgets", budgetId, {
          limit: Number(values.limit),
        });
        toast.success("Budget limit updated successfully!");
      } else {
        // 1. Check if a budget for this category and month already exists
        const existingForMonth = await getDocuments(user.uid, "budgets", [
          where("month", "==", values.month),
        ]);

        if (existingForMonth.some((b: any) => b.category === values.category)) {
          toast.error("A budget for this category and month already exists!");
          setSubmitting(false);
          return;
        }

        // 2. Scan expenses strictly within the target IST month to calculate initial spent
        const monthBounds = getISTMonthBoundsFromKey(values.month);
        const monthExpenses = await getDocuments(user.uid, "expenses", [
          where("date", ">=", monthBounds.startTimestamp),
          where("date", "<", monthBounds.endTimestamp),
        ]);

        const totalSpent = monthExpenses
          .filter(
            (exp: any) =>
              exp.category === values.category &&
              isWithinISTBounds(exp.date, monthBounds.start, monthBounds.endExclusive)
          )
          .reduce((sum: number, exp: any) => sum + (Number(exp.amount) || 0), 0);

        const parsedMonth = parseMonthKey(values.month);
        const newBudgetData = {
          userId: user.uid,
          category: values.category,
          limit: Number(values.limit),
          spent: totalSpent,
          month: values.month,
          year: parsedMonth?.year ?? monthBounds.year,
          monthNumber: parsedMonth?.month ?? monthBounds.month,
          createdAt: Timestamp.now(),
        };

        // Deterministic document ID prevents duplicate monthly category budgets
        const deterministicId = `${values.month}_${values.category}`;
        await setDocument(user.uid, "budgets", deterministicId, newBudgetData, false);
        toast.success("Budget limit created successfully!");
      }

      onOpenChange(false);
      reset();
      if (onSuccess) onSuccess();
    } catch (error) {
      console.error(error);
      toast.error("Failed to save budget limit. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px] premium-dropdown border-border">
        <DialogHeader>
          <DialogTitle>{budgetId ? "Edit Budget" : "Create Budget"}</DialogTitle>
          <DialogDescription>
            Set a monthly spending limit to manage your financial health.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 py-2">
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
                  disabled={submitting || !!budgetId}
                >
                  <SelectTrigger data-testid="budget-category-trigger" className="bg-background/50 border-input">
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>
                  <SelectContent>
                    {EXPENSE_CATEGORIES.map((cat) => (
                      <SelectItem key={cat.value} value={cat.value} data-testid={`budget-category-item-${cat.value}`}>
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

          {/* Limit Field */}
          <div className="space-y-2">
            <Label htmlFor="limit">Monthly Limit (INR)</Label>
            <Input
              id="limit"
              data-testid="budget-limit"
              type="number"
              step="any"
              placeholder="0.00"
              className="bg-background/50"
              disabled={submitting}
              {...register("limit", { valueAsNumber: true })}
            />
            {errors.limit && (
              <p className="text-xs text-destructive">{errors.limit.message}</p>
            )}
          </div>

          {/* Month selector */}
          <div className="space-y-2">
            <Label htmlFor="month">Month</Label>
            <Input
              id="month"
              data-testid="budget-month"
              type="month"
              className="bg-background/50"
              disabled={submitting || !!budgetId}
              {...register("month")}
            />
            {errors.month && (
              <p className="text-xs text-destructive">{errors.month.message}</p>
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
            <Button type="submit" data-testid="budget-submit" disabled={submitting} className="min-w-[100px]">
              {submitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                "Save Budget"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
