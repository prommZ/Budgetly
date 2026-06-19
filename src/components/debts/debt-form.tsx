"use client";

import { useEffect, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { debtSchema, DebtFormData } from "@/lib/validators/debt";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { format } from "date-fns";
import { CalendarIcon, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Timestamp } from "firebase/firestore";

interface DebtFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  debtId?: string; // If passed, we are in Edit mode
  initialData?: any;
  onSuccess?: () => void;
}

export function DebtForm({
  open,
  onOpenChange,
  debtId,
  initialData,
  onSuccess,
}: DebtFormProps) {
  const { user } = useAuthStore();
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    control,
    setValue,
    reset,
    formState: { errors },
  } = useForm<DebtFormData>({
    resolver: zodResolver(debtSchema),
    defaultValues: {
      debtName: "",
      personName: "",
      notes: "",
      debtType: "",
      amount: undefined as any,
      interestRate: undefined as any,
      interestType: "simple" as any,
      repaymentFrequency: "monthly" as any,
      date: new Date(),
      dueDate: new Date(),
    },
  });

  useEffect(() => {
    if (open) {
      if (initialData) {
        setValue("debtName", initialData.debtName || "");
        setValue("personName", initialData.personName || "");
        setValue("notes", initialData.notes || "");
        setValue("debtType", initialData.debtType || "");
        setValue("amount", initialData.amount);
        setValue("interestRate", initialData.interestRate || 0);
        setValue("interestType", initialData.interestType || "simple");
        setValue("repaymentFrequency", initialData.repaymentFrequency || "monthly");
        setValue("date", initialData.date instanceof Timestamp ? initialData.date.toDate() : initialData.date);
        setValue("dueDate", initialData.dueDate instanceof Timestamp ? initialData.dueDate.toDate() : initialData.dueDate);
      } else {
        reset({
          debtName: "",
          personName: "",
          notes: "",
          debtType: "",
          amount: undefined as any,
          interestRate: undefined as any,
          interestType: "simple" as any,
          repaymentFrequency: "monthly" as any,
          date: new Date(),
          dueDate: new Date(),
        });
      }
    }
  }, [open, initialData, setValue, reset]);

  const onSubmit = async (values: DebtFormData) => {
    if (!user) return;
    setSubmitting(true);

    try {
      const dataToSave = {
        debtName: values.debtName,
        personName: values.personName,
        notes: values.notes || "",
        debtType: values.debtType,
        amount: Number(values.amount),
        interestRate: Number(values.interestRate),
        interestType: values.interestType,
        repaymentFrequency: values.repaymentFrequency,
        date: Timestamp.fromDate(values.date),
        dueDate: Timestamp.fromDate(values.dueDate),
        status: (initialData?.status || "pending") as any,
        repayments: initialData?.repayments || [],
      };

      if (debtId) {
        await updateDocument(user.uid, "debts", debtId, {
          debtName: values.debtName,
          personName: values.personName,
          notes: values.notes || "",
          debtType: values.debtType,
          amount: Number(values.amount),
          interestRate: Number(values.interestRate),
          interestType: values.interestType,
          repaymentFrequency: values.repaymentFrequency,
          date: Timestamp.fromDate(values.date),
          dueDate: Timestamp.fromDate(values.dueDate),
        });
        toast.success("Debt record updated successfully!");
      } else {
        await addDocument(user.uid, "debts", dataToSave);
        toast.success("Debt record created successfully!");
      }

      onOpenChange(false);
      reset();
      if (onSuccess) onSuccess();
    } catch (error) {
      console.error(error);
      toast.error("Failed to save debt record. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[550px] premium-dropdown border-border">
        <DialogHeader>
          <DialogTitle>{debtId ? "Edit Loan/Debt" : "Add Loan/Debt"}</DialogTitle>
          <DialogDescription>
            Record borrowing settings, interest parameters, and payment structures.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 py-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Debt Name */}
            <div className="space-y-2">
              <Label htmlFor="debtName">Debt Name</Label>
              <Input
                id="debtName"
                placeholder="e.g. SBI Home Loan"
                className="bg-background/50"
                disabled={submitting}
                {...register("debtName")}
              />
              {errors.debtName && (
                <p className="text-xs text-destructive">{errors.debtName.message}</p>
              )}
            </div>

            {/* Person Name */}
            <div className="space-y-2">
              <Label htmlFor="personName">Lender Name</Label>
              <Input
                id="personName"
                placeholder="e.g. SBI Bank"
                className="bg-background/50"
                disabled={submitting}
                {...register("personName")}
              />
              {errors.personName && (
                <p className="text-xs text-destructive">{errors.personName.message}</p>
              )}
            </div>

            {/* Debt Type */}
            <div className="space-y-2">
              <Label htmlFor="debtType">Debt Type</Label>
              <Controller
                name="debtType"
                control={control}
                render={({ field }) => (
                  <Select
                    onValueChange={field.onChange}
                    value={field.value ?? ""}
                    disabled={submitting}
                  >
                    <SelectTrigger className="bg-background/50 border-input">
                      <SelectValue placeholder="Select type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="home_loan">🏠 Home Loan</SelectItem>
                      <SelectItem value="personal_loan">💸 Personal Loan</SelectItem>
                      <SelectItem value="credit_card">💳 Credit Card</SelectItem>
                      <SelectItem value="friend">👥 Friend Borrowed Money</SelectItem>
                      <SelectItem value="education_loan">🎓 Education Loan</SelectItem>
                      <SelectItem value="business_loan">🏢 Business Loan</SelectItem>
                      <SelectItem value="other">📦 Other</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.debtType && (
                <p className="text-xs text-destructive">{errors.debtType.message}</p>
              )}
            </div>

            {/* Principal Amount */}
            <div className="space-y-2">
              <Label htmlFor="amount">Principal Amount (INR)</Label>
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

            {/* Interest Rate */}
            <div className="space-y-2">
              <Label htmlFor="interestRate">Interest Rate (% per year)</Label>
              <Input
                id="interestRate"
                type="number"
                step="any"
                placeholder="e.g. 8.5"
                className="bg-background/50"
                disabled={submitting}
                {...register("interestRate", { valueAsNumber: true })}
              />
              {errors.interestRate && (
                <p className="text-xs text-destructive">{errors.interestRate.message}</p>
              )}
            </div>

            {/* Interest Type */}
            <div className="space-y-2">
              <Label htmlFor="interestType">Interest Type</Label>
              <Controller
                name="interestType"
                control={control}
                render={({ field }) => (
                  <Select
                    onValueChange={field.onChange}
                    value={field.value ?? ""}
                    disabled={submitting}
                  >
                    <SelectTrigger className="bg-background/50 border-input">
                      <SelectValue placeholder="Select interest type" />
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
                <p className="text-xs text-destructive">{errors.interestType.message}</p>
              )}
            </div>

            {/* Repayment Settings */}
            <div className="space-y-2">
              <Label htmlFor="repaymentFrequency">Repayment Schedule</Label>
              <Controller
                name="repaymentFrequency"
                control={control}
                render={({ field }) => (
                  <Select
                    onValueChange={field.onChange}
                    value={field.value ?? ""}
                    disabled={submitting}
                  >
                    <SelectTrigger className="bg-background/50 border-input">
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
                <p className="text-xs text-destructive">{errors.repaymentFrequency.message}</p>
              )}
            </div>

            <div className="hidden sm:block"></div>

            {/* Start Date */}
            <div className="space-y-2 flex flex-col">
              <Label htmlFor="date">Start Date</Label>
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
                        <CalendarIcon className="mr-1.5 h-4 w-4 shrink-0 text-muted-foreground" />
                        <span className="truncate text-xs">
                          {field.value ? format(field.value, "MMM dd, yyyy") : "Pick start date"}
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
                <p className="text-xs text-destructive">{errors.date.message}</p>
              )}
            </div>

            {/* Due Date */}
            <div className="space-y-2 flex flex-col">
              <Label htmlFor="dueDate">Due Date / End Date</Label>
              <Controller
                name="dueDate"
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
                        <CalendarIcon className="mr-1.5 h-4 w-4 shrink-0 text-muted-foreground" />
                        <span className="truncate text-xs">
                          {field.value ? format(field.value, "MMM dd, yyyy") : "Pick end date"}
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
              {errors.dueDate && (
                <p className="text-xs text-destructive">{errors.dueDate.message}</p>
              )}
            </div>
          </div>

          {/* Notes Field */}
          <div className="space-y-2">
            <Label htmlFor="notes">Description / Notes</Label>
            <Textarea
              id="notes"
              placeholder="Add payment terms, notes or descriptions..."
              className="bg-background/50 resize-none h-16 text-xs"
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
                "Save Loan"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
