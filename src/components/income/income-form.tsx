"use client";

import { useEffect, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { incomeSchema, IncomeFormData } from "@/lib/validators/income";
import { INCOME_SOURCES } from "@/lib/constants";
import { useAuthStore } from "@/stores/auth-store";
import { addDocument, updateDocument } from "@/lib/firebase/firestore";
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
import { DateInput, toISTCalendarDate, toSafeDate } from "@/lib/date-utils";

interface IncomeFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  incomeId?: string; // If passed, we are in Edit mode
  initialData?: {
    amount: number;
    source: string;
    date: DateInput;
    notes: string;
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
  const { user } = useAuthStore();
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    control,
    setValue,
    reset,
    formState: { errors },
  } = useForm<IncomeFormData>({
    resolver: zodResolver(incomeSchema),
    defaultValues: {
      amount: undefined as any,
      source: "" as any,
      date: new Date(),
      notes: "",
    },
  });

  // Reset/populate form when dialog state or initialData changes
  useEffect(() => {
    if (open) {
      if (initialData) {
        setValue("amount", initialData.amount);
        setValue("source", initialData.source as any);
        setValue("date", toSafeDate(initialData.date) ?? (undefined as any));
        setValue("notes", initialData.notes || "");
      } else {
        reset({
          amount: undefined as any,
          source: "" as any,
          date: new Date(),
          notes: "",
        });
      }
    }
  }, [open, initialData, setValue, reset]);

  const onSubmit = async (values: IncomeFormData) => {
    if (!user) return;
    setSubmitting(true);

    try {
      const dataToSave = {
        amount: Number(values.amount),
        source: values.source,
        date: Timestamp.fromDate(values.date),
        notes: values.notes || "",
      };

      if (incomeId) {
        await updateDocument(user.uid, "income", incomeId, dataToSave);
        toast.success("Income updated successfully!");
      } else {
        await addDocument(user.uid, "income", dataToSave);
        toast.success("Income added successfully!");
      }

      onOpenChange(false);
      reset();
      if (onSuccess) onSuccess();
    } catch (error) {
      console.error(error);
      toast.error("Failed to save income. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px] premium-dropdown border-border">
        <DialogHeader>
          <DialogTitle>{incomeId ? "Edit Income" : "Add Income"}</DialogTitle>
          <DialogDescription>
            Record your incoming funds. Fill in the details below.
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

          {/* Source Field */}
          <div className="space-y-2">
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
                  <SelectTrigger className="bg-background/50 border-input">
                    <SelectValue placeholder="Select source" />
                  </SelectTrigger>
                  <SelectContent>
                    {INCOME_SOURCES.map((src) => (
                      <SelectItem key={src.value} value={src.value}>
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
              placeholder="Add details about this payment..."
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
                "Save Income"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
