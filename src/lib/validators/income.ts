import { z } from "zod";

export const incomeSchema = z.object({
  amount: z
    .number({ message: "Amount is required" })
    .positive("Amount must be positive")
    .max(100000000, "Amount is too large"),
  source: z.enum(
    ["salary", "freelancing", "business", "scholarship", "other"],
    { message: "Please select a source" }
  ),
  date: z.date({ message: "Please select a date" }),
  notes: z.string().max(500, "Notes must be less than 500 characters").optional(),
  walletId: z.string().optional(),
  currency: z.string().max(10).optional(),
  isRecurring: z.boolean().optional(),
  recurrenceFrequency: z.enum(["none", "daily", "weekly", "monthly", "quarterly", "yearly"]).optional(),
});

export type IncomeFormData = z.infer<typeof incomeSchema>;
