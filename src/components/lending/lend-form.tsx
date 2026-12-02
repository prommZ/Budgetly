"use client";

import { useEffect, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { lendSchema, LendFormData } from "@/lib/validators/lend";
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
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { format } from "date-fns";
import { CalendarIcon, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Timestamp } from "firebase/firestore";
import { DateInput, toSafeDate } from "@/lib/date-utils";

interface LendFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lendId?: string; // If passed, we are in Edit mode
  initialData?: {
    lendName: string;
    personName: string;
    amount: number;
    interestRate: number;
    interestType: "none" | "simple" | "compound";
    repaymentFrequency: "daily" | "weekly" | "monthly" | "quarterly" | "yearly";
    date: DateInput;
    returnDate: DateInput;
    notes: string;
  };
  onSuccess?: () => void;
}

export function LendForm({
  open,
  onOpenChange,
  lendId,
  initialData,
  onSuccess,
}: LendFormProps) {
  const { user } = useAuthStore();
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    control,
    setValue,
    reset,
    formState: { errors },
  } = useForm<LendFormData>({
    resolver: zodResolver(lendSchema),
    defaultValues: {
      lendName: "",
      personName: "",
      amount: undefined as any,
      interestRate: 0,
      interestType: "none",
      repaymentFrequency: "monthly",
      date: new Date(),
      returnDate: new Date(),
      notes: "",
    },
  });

  useEffect(() => {
    if (open) {
      if (initialData) {
        setValue("lendName", initialData.lendName || "");
        setValue("personName", initialData.personName || "");
        setValue("amount", initialData.amount);
        setValue("interestRate", initialData.interestRate || 0);
        setValue("interestType", initialData.interestType || "none");
        setValue("repaymentFrequency", initialData.repaymentFrequency || "monthly");
        setValue("date", toSafeDate(initialData.date) ?? (undefined as any));
        setValue("returnDate", toSafeDate(initialData.returnDate) ?? (undefined as any));
        setValue("notes", initialData.notes || "");
      } else {
        reset({
          lendName: "",
          personName: "",
          amount: undefined as any,
          interestRate: 0,
          interestType: "none",
          repaymentFrequency: "monthly",
          date: new Date(),
          returnDate: new Date(),
          notes: "",
        });
      }
    }
  }, [open, initialData, setValue, reset]);

  const onSubmit = async (values: LendFormData) => {
    if (!user) return;
    setSubmitting(true);

    try {
      const dataToSave = {
        lendName: values.lendName,
        personName: values.personName,
        amount: Number(values.amount),
        interestRate: Number(values.interestRate || 0),
        interestType: values.interestType,
        repaymentFrequency: values.repaymentFrequency,
        date: Timestamp.fromDate(values.date),
        returnDate: Timestamp.fromDate(values.returnDate),
        notes: values.notes || "",
        status: "pending" as const,
        repayments: initialData ? (initialData as any).repayments || [] : [],
        createdAt: Timestamp.now(),
      };

      if (lendId) {
        await updateDocument(user.uid, "lends", lendId, {
          lendName: values.lendName,
          personName: values.personName,
          amount: Number(values.amount),
          interestRate: Number(values.interestRate || 0),
          interestType: values.interestType,
          repaymentFrequency: values.repaymentFrequency,
          date: Timestamp.fromDate(values.date),
          returnDate: Timestamp.fromDate(values.returnDate),
          notes: values.notes || "",
        });
        toast.success("Lending record updated successfully!");
      } else {
        await addDocument(user.uid, "lends", dataToSave);
        toast.success("Lending record created successfully!");
      }

      onOpenChange(false);
      reset();
      if (onSuccess) onSuccess();
    } catch (error) {
      console.error(error);
      toast.error("Failed to save lending record. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px] premium-dropdown border-border max-h-[90vh] overflow-y-auto pr-6 no-scrollbar">
        <DialogHeader>
          <DialogTitle>{lendId ? "Edit Lending Record" : "Lend Money"}</DialogTitle>
          <DialogDescription>
            Record investment assets, loans lent to others, interest gains, and schedule EMI returns.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 py-2">
          {/* Lend Title / Name */}
          <div className="space-y-2">
            <Label htmlFor="lendName">Lending Name / Purpose</Label>
            <Input
              id="lendName"
              placeholder="e.g. Car Loan to brother, Startup angel fund"
              className="bg-background/50 text-xs"
              disabled={submitting}
              {...register("lendName")}
            />
            {errors.lendName && (
              <p className="text-[10px] text-destructive">{errors.lendName.message}</p>
            )}
          </div>

          {/* Borrower Person Name */}
          <div className="space-y-2">
            <Label htmlFor="personName">Borrower Name</Label>
            <Input
              id="personName"
              placeholder="e.g. Jane Doe"
              className="bg-background/50 text-xs"
              disabled={submitting}
              {...register("personName")}
            />
            {errors.personName && (
              <p className="text-[10px] text-destructive">{errors.personName.message}</p>
            )}
          </div>

          {/* Financials details Grid */}
          <div className="grid grid-cols-2 gap-4">
            {/* Amount Field */}
            <div className="space-y-2">
              <Label htmlFor="amount">Principal Amount (INR)</Label>
              <Input
                id="amount"
                type="number"
                step="any"
                placeholder="0.00"
                className="bg-background/50 text-xs"
                disabled={submitting}
                {...register("amount", { valueAsNumber: true })}
              />
              {errors.amount && (
                <p className="text-[10px] text-destructive">{errors.amount.message}</p>
              )}
            </div>

            {/* Interest Rate */}
            <div className="space-y-2">
              <Label htmlFor="interestRate">Interest Rate (Annual %)</Label>
              <Input
                id="interestRate"
                type="number"
                step="any"
                placeholder="0"
                className="bg-background/50 text-xs"
                disabled={submitting}
                {...register("interestRate", { valueAsNumber: true })}
              />
              {errors.interestRate && (
                <p className="text-[10px] text-destructive">{errors.interestRate.message}</p>
              )}
            </div>
          </div>

          {/* Interest & Frequency Configuration */}
          <div className="grid grid-cols-2 gap-4">
            {/* Interest Type */}
            <div className="space-y-2">
              <Label>Interest Type</Label>
              <Controller
                name="interestType"
                control={control}
                render={({ field }) => (
                  <Select onValueChange={field.onChange} value={field.value}>
                    <SelectTrigger className="bg-background/50 border-input text-xs">
                      <SelectValue placeholder="Select type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No Interest</SelectItem>
                      <SelectItem value="simple">Simple Interest</SelectItem>
                      <SelectItem value="compound">Compound Interest</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.interestType && (
                <p className="text-[10px] text-destructive">{errors.interestType.message}</p>
              )}
            </div>

            {/* Repayment Frequency */}
            <div className="space-y-2">
              <Label>Repayment Frequency</Label>
              <Controller
                name="repaymentFrequency"
                control={control}
                render={({ field }) => (
                  <Select onValueChange={field.onChange} value={field.value}>
                    <SelectTrigger className="bg-background/50 border-input text-xs">
                      <SelectValue placeholder="Select frequency" />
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
              {errors.repaymentFrequency && (
                <p className="text-[10px] text-destructive">{errors.repaymentFrequency.message}</p>
              )}
            </div>
          </div>

          {/* Date Fields row */}
          <div className="grid grid-cols-2 gap-4">
            {/* Start Date */}
            <div className="space-y-2 flex flex-col">
              <Label htmlFor="date">Lent Date</Label>
              <Controller
                name="date"
                control={control}
                render={({ field }) => (
                  <Popover>
                    <PopoverTrigger render={
                      <Button
                        variant="outline"
                        type="button"
                        className={`w-full justify-start text-left font-normal bg-background/50 border-input hover:bg-accent text-xs ${
                          !field.value && "text-muted-foreground"
                        }`}
                        disabled={submitting}
                      >
                        <CalendarIcon className="mr-1 h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">
                          {field.value ? format(field.value, "MMM dd, yyyy") : "Start Date"}
                        </span>
                      </Button>
                    } />
                    <PopoverContent className="w-auto p-0 border-border" align="start">
                      <Calendar
                        mode="single"
                        selected={field.value}
                        onSelect={(date) => field.onChange(date || new Date())}
                        className="bg-card text-foreground"
                      />
                    </PopoverContent>
                  </Popover>
                )}
              />
              {errors.date && (
                <p className="text-[10px] text-destructive">{errors.date.message}</p>
              )}
            </div>

            {/* Return Date */}
            <div className="space-y-2 flex flex-col">
              <Label htmlFor="returnDate">Expected Return Date</Label>
              <Controller
                name="returnDate"
                control={control}
                render={({ field }) => (
                  <Popover>
                    <PopoverTrigger render={
                      <Button
                        variant="outline"
                        type="button"
                        className={`w-full justify-start text-left font-normal bg-background/50 border-input hover:bg-accent text-xs ${
                          !field.value && "text-muted-foreground"
                        }`}
                        disabled={submitting}
                      >
                        <CalendarIcon className="mr-1 h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">
                          {field.value ? format(field.value, "MMM dd, yyyy") : "Due Date"}
                        </span>
                      </Button>
                    } />
                    <PopoverContent className="w-auto p-0 border-border" align="start">
                      <Calendar
                        mode="single"
                        selected={field.value}
                        onSelect={(date) => field.onChange(date || new Date())}
                        className="bg-card text-foreground"
                      />
                    </PopoverContent>
                  </Popover>
                )}
              />
              {errors.returnDate && (
                <p className="text-[10px] text-destructive">{errors.returnDate.message}</p>
              )}
            </div>
          </div>

          {/* Notes Field */}
          <div className="space-y-2">
            <Label htmlFor="notes">Notes / Term Details (Optional)</Label>
            <Textarea
              id="notes"
              placeholder="Add details about interest compound intervals, collateral details..."
              className="bg-background/50 resize-none h-16 text-xs"
              disabled={submitting}
              {...register("notes")}
            />
            {errors.notes && (
              <p className="text-[10px] text-destructive">{errors.notes.message}</p>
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
                "Save Record"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
