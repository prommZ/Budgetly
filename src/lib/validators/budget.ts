import { z } from "zod";

export const budgetSchema = z.object({
  category: z.enum(
    ["food", "rent", "travel", "medical", "shopping", "education", "utilities", "entertainment", "other"],
    { message: "Please select a category" }
  ),
  limit: z
    .number({ message: "Limit is required" })
    .positive("Limit must be positive")
    .max(100000000, "Limit is too large"),
  month: z.string().regex(/^\d{4}-\d{2}$/, "Invalid month format"),
});

export type BudgetFormData = z.infer<typeof budgetSchema>;
