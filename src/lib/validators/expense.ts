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
});

export type ExpenseFormData = z.infer<typeof expenseSchema>;
