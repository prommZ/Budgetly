import { z } from "zod";

export const expenseSchema = z.object({
  amount: z
    .number({ message: "Amount is required" })
    .positive("Amount must be positive")
    .max(100000000, "Amount is too large"),
  category: z.enum(
    ["food", "rent", "travel", "medical", "shopping", "education", "utilities", "entertainment", "other"],
    { message: "Please select a category" }
  ),
  date: z.date({ message: "Please select a date" }),
  notes: z.string().max(500, "Notes must be less than 500 characters").optional(),
  walletId: z.string().optional(),
  currency: z.string().max(10).optional(),
  isRecurring: z.boolean().optional(),
  recurrenceFrequency: z.enum(["none", "daily", "weekly", "monthly", "quarterly", "yearly"]).optional(),
  merchantName: z.string().max(120).optional(),
});

export type ExpenseFormData = z.infer<typeof expenseSchema>;
