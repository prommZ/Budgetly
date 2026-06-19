import { z } from "zod";

export const profileSchema = z.object({
  firstName: z
    .string()
    .min(2, "First name must be at least 2 characters")
    .max(50, "First name must be less than 50 characters"),
  lastName: z
    .string()
    .min(2, "Last name must be at least 2 characters")
    .max(50, "Last name must be less than 50 characters"),
  username: z
    .string()
    .min(3, "Username must be at least 3 characters")
    .max(20, "Username must be less than 20 characters")
    .regex(/^[a-zA-Z0-9_]+$/, "Username can only contain letters, numbers, and underscores"),
  email: z.string().email("Invalid email address"),
  mobile: z
    .string()
    .min(10, "Mobile number must be at least 10 digits")
    .regex(/^[+]?[\d\s-]+$/, "Invalid mobile number"),
  age: z
    .number()
    .min(13, "Must be at least 13 years old")
    .max(120, "Invalid age"),
  gender: z.string().min(1, "Please select a gender"),
  interests: z.array(z.string()).min(1, "Please select at least one interest"),
});

export type ProfileFormData = z.infer<typeof profileSchema>;
