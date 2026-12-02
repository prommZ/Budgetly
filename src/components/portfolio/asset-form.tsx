"use client";

import { useEffect, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { assetSchema, AssetFormData } from "@/lib/validators/portfolio";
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

interface AssetFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  assetId?: string; // If passed, we are in Edit mode
  initialData?: {
    assetName: string;
    category: "mutual_fund" | "direct_stock" | "gov_bond" | "lic_policy" | "fixed_deposit" | "gold" | "digital_gold" | "etf" | "ppf" | "nps" | "savings_account" | "custom";
    investmentAmount: number;
    currentValue: number;
    purchaseDate: DateInput;
    maturityDate?: DateInput;
    riskLevel: "low" | "medium" | "high";
    notes: string;
  };
  onSuccess?: () => void;
}

export function AssetForm({
  open,
  onOpenChange,
  assetId,
  initialData,
  onSuccess,
}: AssetFormProps) {
  const { user } = useAuthStore();
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    control,
    setValue,
    reset,
    formState: { errors },
  } = useForm<AssetFormData>({
    resolver: zodResolver(assetSchema),
    defaultValues: {
      assetName: "",
      category: "mutual_fund",
      investmentAmount: undefined as any,
      currentValue: undefined as any,
      purchaseDate: new Date(),
      maturityDate: null,
      riskLevel: "medium",
      notes: "",
    },
  });

  useEffect(() => {
    if (open) {
      if (initialData) {
        setValue("assetName", initialData.assetName || "");
        setValue("category", initialData.category || "mutual_fund");
        setValue("investmentAmount", initialData.investmentAmount);
        setValue("currentValue", initialData.currentValue);
        setValue("purchaseDate", toSafeDate(initialData.purchaseDate) ?? (undefined as any));
        setValue("maturityDate", toSafeDate(initialData.maturityDate));
        setValue("riskLevel", initialData.riskLevel || "medium");
        setValue("notes", initialData.notes || "");
      } else {
        reset({
          assetName: "",
          category: "mutual_fund",
          investmentAmount: undefined as any,
          currentValue: undefined as any,
          purchaseDate: new Date(),
          maturityDate: null,
          riskLevel: "medium",
          notes: "",
        });
      }
    }
  }, [open, initialData, setValue, reset]);

  const onSubmit = async (values: AssetFormData) => {
    if (!user) return;
    setSubmitting(true);

    try {
      const dataToSave = {
        assetName: values.assetName,
        category: values.category,
        investmentAmount: Number(values.investmentAmount),
        currentValue: Number(values.currentValue),
        purchaseDate: Timestamp.fromDate(values.purchaseDate),
        maturityDate: values.maturityDate ? Timestamp.fromDate(values.maturityDate) : null,
        riskLevel: values.riskLevel,
        notes: values.notes || "",
        createdAt: Timestamp.now(),
      };

      if (assetId) {
        await updateDocument(user.uid, "assets", assetId, {
          assetName: values.assetName,
          category: values.category,
          investmentAmount: Number(values.investmentAmount),
          currentValue: Number(values.currentValue),
          purchaseDate: Timestamp.fromDate(values.purchaseDate),
          maturityDate: values.maturityDate ? Timestamp.fromDate(values.maturityDate) : null,
          riskLevel: values.riskLevel,
          notes: values.notes || "",
        });
        toast.success("Asset record updated successfully!");
      } else {
        await addDocument(user.uid, "assets", dataToSave);
        toast.success("Asset added to portfolio successfully!");
      }

      onOpenChange(false);
      reset();
      if (onSuccess) onSuccess();
    } catch (error) {
      console.error(error);
      toast.error("Failed to save asset. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px] premium-dropdown border-border max-h-[90vh] overflow-y-auto pr-6 no-scrollbar">
        <DialogHeader>
          <DialogTitle>{assetId ? "Edit Asset" : "Add Asset to Portfolio"}</DialogTitle>
          <DialogDescription>
            Record shares, mutual funds, gold bonds, fixed deposits, and other investments to track gains and allocations.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 py-2">
          {/* Asset Name */}
          <div className="space-y-2">
            <Label htmlFor="assetName">Asset / Investment Name</Label>
            <Input
              id="assetName"
              placeholder="e.g. HDFC Nifty 50 Index Fund, Tesla Stock, SBI FD"
              className="bg-background/50 text-xs"
              disabled={submitting}
              {...register("assetName")}
            />
            {errors.assetName && (
              <p className="text-[10px] text-destructive">{errors.assetName.message}</p>
            )}
          </div>

          {/* Category Selector */}
          <div className="space-y-2">
            <Label>Asset Category</Label>
            <Controller
              name="category"
              control={control}
              render={({ field }) => (
                <Select onValueChange={field.onChange} value={field.value}>
                  <SelectTrigger className="bg-background/50 border-input text-xs">
                    <SelectValue placeholder="Select asset category" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="mutual_fund">📈 Mutual Fund</SelectItem>
                    <SelectItem value="direct_stock">💼 Direct Stock</SelectItem>
                    <SelectItem value="gov_bond">🇮🇳 Government Bond</SelectItem>
                    <SelectItem value="lic_policy">🛡️ LIC Policy</SelectItem>
                    <SelectItem value="fixed_deposit">🔒 Fixed Deposit (FD)</SelectItem>
                    <SelectItem value="gold">🪙 Gold Investment</SelectItem>
                    <SelectItem value="digital_gold">📱 Digital Gold</SelectItem>
                    <SelectItem value="etf">📊 ETF</SelectItem>
                    <SelectItem value="ppf">🐷 PPF</SelectItem>
                    <SelectItem value="nps">👵 NPS (National Pension Scheme)</SelectItem>
                    <SelectItem value="savings_account">🏦 Savings Account</SelectItem>
                    <SelectItem value="custom">📦 Custom Asset</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
            {errors.category && (
              <p className="text-[10px] text-destructive">{errors.category.message}</p>
            )}
          </div>

          {/* Invested vs Current Values Grid */}
          <div className="grid grid-cols-2 gap-4">
            {/* Investment Amount */}
            <div className="space-y-2">
              <Label htmlFor="investmentAmount">Invested Amount (INR)</Label>
              <Input
                id="investmentAmount"
                type="number"
                step="any"
                placeholder="0.00"
                className="bg-background/50 text-xs"
                disabled={submitting}
                {...register("investmentAmount", { valueAsNumber: true })}
              />
              {errors.investmentAmount && (
                <p className="text-[10px] text-destructive">{errors.investmentAmount.message}</p>
              )}
            </div>

            {/* Current Value */}
            <div className="space-y-2">
              <Label htmlFor="currentValue">Current Value (INR)</Label>
              <Input
                id="currentValue"
                type="number"
                step="any"
                placeholder="0.00"
                className="bg-background/50 text-xs"
                disabled={submitting}
                {...register("currentValue", { valueAsNumber: true })}
              />
              {errors.currentValue && (
                <p className="text-[10px] text-destructive">{errors.currentValue.message}</p>
              )}
            </div>
          </div>

          {/* Risk Level & Purchase Date */}
          <div className="grid grid-cols-2 gap-4">
            {/* Risk Level */}
            <div className="space-y-2">
              <Label>Risk Level</Label>
              <Controller
                name="riskLevel"
                control={control}
                render={({ field }) => (
                  <Select onValueChange={field.onChange} value={field.value}>
                    <SelectTrigger className="bg-background/50 border-input text-xs">
                      <SelectValue placeholder="Select risk level" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">🟢 Low Risk</SelectItem>
                      <SelectItem value="medium">🟡 Medium Risk</SelectItem>
                      <SelectItem value="high">🔴 High Risk</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.riskLevel && (
                <p className="text-[10px] text-destructive">{errors.riskLevel.message}</p>
              )}
            </div>

            {/* Purchase Date */}
            <div className="space-y-2 flex flex-col">
              <Label htmlFor="purchaseDate">Purchase / Invest Date</Label>
              <Controller
                name="purchaseDate"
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
                          {field.value ? format(field.value, "MMM dd, yyyy") : "Date"}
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
              {errors.purchaseDate && (
                <p className="text-[10px] text-destructive">{errors.purchaseDate.message}</p>
              )}
            </div>
          </div>

          {/* Maturity Date (Optional) */}
          <div className="space-y-2 flex flex-col">
            <Label htmlFor="maturityDate">Maturity Date (Optional)</Label>
            <Controller
              name="maturityDate"
              control={control}
              render={({ field }) => (
                <div className="flex gap-2 items-center">
                  <Popover>
                    <PopoverTrigger render={
                      <Button
                        variant="outline"
                        type="button"
                        className={`flex-1 justify-start text-left font-normal bg-background/50 border-input hover:bg-accent text-xs ${
                          !field.value && "text-muted-foreground"
                        }`}
                        disabled={submitting}
                      >
                        <CalendarIcon className="mr-1 h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">
                          {field.value ? format(field.value, "MMM dd, yyyy") : "Maturity Date (Not Set)"}
                        </span>
                      </Button>
                    } />
                    <PopoverContent className="w-auto p-0 border-border" align="start">
                      <Calendar
                        mode="single"
                        selected={field.value || undefined}
                        onSelect={(date) => field.onChange(date || null)}
                        className="bg-card text-foreground"
                      />
                    </PopoverContent>
                  </Popover>
                  {field.value && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => field.onChange(null)}
                      className="text-xs text-destructive shrink-0"
                    >
                      Clear
                    </Button>
                  )}
                </div>
              )}
            />
            {errors.maturityDate && (
              <p className="text-[10px] text-destructive">{errors.maturityDate.message}</p>
            )}
          </div>

          {/* Notes Field */}
          <div className="space-y-2">
            <Label htmlFor="notes">Notes / Details (Optional)</Label>
            <Textarea
              id="notes"
              placeholder="e.g. Folio Number, Lock-in period details, account details..."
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
                "Save Asset"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
