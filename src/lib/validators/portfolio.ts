import { z } from "zod";

export const assetSchema = z.object({
  assetName: z
    .string()
    .min(2, "Asset name must be at least 2 characters")
    .max(100, "Asset name is too long"),
  category: z.enum([
    "mutual_fund",
    "direct_stock",
    "gov_bond",
    "lic_policy",
    "fixed_deposit",
    "gold",
    "digital_gold",
    "etf",
    "ppf",
    "nps",
    "savings_account",
    "custom"
  ], { message: "Please select an asset category" }),
  investmentAmount: z
    .number({ message: "Investment amount is required" })
    .positive("Investment amount must be positive")
    .max(1000000000, "Amount is too large"),
  currentValue: z
    .number({ message: "Current value is required" })
    .nonnegative("Current value cannot be negative")
    .max(1000000000, "Amount is too large"),
  purchaseDate: z.date({ message: "Please select a purchase date" }),
  maturityDate: z.date().optional().nullable(),
  riskLevel: z.enum(["low", "medium", "high"], { message: "Please select a risk level" }),
  notes: z.string().max(500, "Notes must be less than 500 characters").optional(),
});

export type AssetFormData = z.infer<typeof assetSchema>;
