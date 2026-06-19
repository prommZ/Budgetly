import { z } from "zod";

export const debtSchema = z.object({
  debtName: z
    .string()
    .min(2, "Debt name must be at least 2 characters")
    .max(100, "Debt name is too long"),
  personName: z
    .string()
    .min(2, "Name must be at least 2 characters")
    .max(100, "Name is too long"),
  notes: z.string().max(500, "Description must be less than 500 characters").optional(),
  debtType: z.string().min(1, "Please select a debt type"),
  amount: z
    .number({ message: "Amount is required" })
    .positive("Amount must be positive")
    .max(100000000, "Amount is too large"),
  interestRate: z
    .number({ message: "Interest rate is required" })
    .min(0, "Interest rate cannot be negative")
    .max(100, "Interest rate is too high"),
  interestType: z.enum(["none", "simple", "compound"], { message: "Please select an interest type" }),
  repaymentFrequency: z.enum(["daily", "weekly", "monthly", "quarterly", "yearly"], { message: "Please select a repayment frequency" }),
  date: z.date({ message: "Please select a start date" }),
  dueDate: z.date({ message: "Please select a due date" }),
});

export type DebtFormData = z.infer<typeof debtSchema>;
