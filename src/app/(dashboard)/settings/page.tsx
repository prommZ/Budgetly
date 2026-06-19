"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useAuthStore } from "@/stores/auth-store";
import { signOut } from "@/lib/firebase/auth";
import { getDocuments } from "@/lib/firebase/firestore";
import { updatePassword } from "firebase/auth";
import { clearIndexedDbPersistence } from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/shared/page-header";
import {
  Sun,
  Moon,
  User as UserIcon,
  Download,
  LogOut,
  Loader2,
  Check,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";

const passwordSchema = z
  .object({
    password: z.string().min(6, "Password must be at least 6 characters"),
    confirmPassword: z.string().min(6, "Confirm password must match"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

type PasswordValues = z.infer<typeof passwordSchema>;

export default function SettingsPage() {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const { user } = useAuthStore();
  const [submittingPassword, setSubmittingPassword] = useState(false);
  const [exportingData, setExportingData] = useState(false);
  const [resettingCache, setResettingCache] = useState(false);

  const handleResetCache = async () => {
    setResettingCache(true);
    toast.info("Clearing offline database cache...");
    try {
      await clearIndexedDbPersistence(db);
      toast.success("Cache cleared! Reloading the application...");
      setTimeout(() => {
        if (typeof window !== "undefined") {
          window.location.reload();
        }
      }, 1500);
    } catch (err) {
      console.error(err);
      toast.error("Failed to clear local cache. Please reload manually.");
    } finally {
      setResettingCache(false);
    }
  };

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<PasswordValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: {
      password: "",
      confirmPassword: "",
    },
  });

  const handleSignOut = async () => {
    try {
      await signOut();
      toast.success("Signed out successfully");
      router.push("/login");
    } catch {
      toast.error("Failed to sign out");
    }
  };

  const handlePasswordChange = async (values: PasswordValues) => {
    if (!user) return;
    setSubmittingPassword(true);

    try {
      await updatePassword(user, values.password);
      toast.success("Password changed successfully!");
      reset();
    } catch (error: any) {
      console.error(error);
      let message = "Failed to update password. Try logging in again first.";
      if (error.code === "auth/requires-recent-login") {
        message = "Security verification needed. Please log out and sign back in to modify password.";
      }
      toast.error(message);
    } finally {
      setSubmittingPassword(false);
    }
  };

  // Export all user data as JSON file
  const handleExportData = async () => {
    if (!user) return;
    setExportingData(true);
    toast.info("Compiling all records. Please wait...");

    try {
      const collectionsToExport = ["expenses", "income", "budgets", "debts", "lends", "notifications"];
      const compiledData: Record<string, any> = {};

      for (const colName of collectionsToExport) {
        const docs = await getDocuments(user.uid, colName);
        compiledData[colName] = docs;
      }

      // Download file action
      const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(compiledData, null, 2));
      const downloadAnchor = document.createElement("a");
      downloadAnchor.setAttribute("href", dataStr);
      downloadAnchor.setAttribute("download", `budgetly_data_export_${new Date().getTime()}.json`);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();

      toast.success("JSON data export compiled successfully!");
    } catch (err) {
      console.error(err);
      toast.error("Failed to compile user data.");
    } finally {
      setExportingData(false);
    }
  };

  return (
    <>
      {/* Page Header */}
      <PageHeader
        title="Settings"
        description="Manage security, configure theme parameters, and export your transaction backups."
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 select-none">
        {/* Left Column: Visual Theme Preference & Profile Edit access */}
        <div className="space-y-6">
          {/* Theme card */}
          <Card className="glass-card border-border">
            <CardHeader>
              <CardTitle className="text-sm">Appearance Preference</CardTitle>
              <CardDescription className="text-xs">Adjust color themes for your device screen.</CardDescription>
            </CardHeader>
            <CardContent className="flex gap-4">
              <Button
                variant={theme === "light" ? "default" : "outline"}
                onClick={() => setTheme("light")}
                className="flex-1 rounded-xl h-14 flex items-center justify-center gap-2"
              >
                <Sun className="h-4 w-4" /> Light Mode
                {theme === "light" && <Check className="ml-auto h-4 w-4" />}
              </Button>
              <Button
                variant={theme === "dark" ? "default" : "outline"}
                onClick={() => setTheme("dark")}
                className="flex-1 rounded-xl h-14 flex items-center justify-center gap-2"
              >
                <Moon className="h-4 w-4" /> Dark Mode
                {theme === "dark" && <Check className="ml-auto h-4 w-4" />}
              </Button>
            </CardContent>
          </Card>

          {/* Quick Profile Setup link card */}
          <Card className="glass-card border-border">
            <CardHeader>
              <CardTitle className="text-sm">Personal details</CardTitle>
              <CardDescription className="text-xs">Update your first/last name, mobile number, and interests.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                onClick={() => router.push("/profile-setup")}
                className="w-full rounded-xl bg-card border-border hover:bg-accent hover:text-accent-foreground border text-foreground flex justify-start items-center gap-3 h-12 text-sm font-semibold"
              >
                <UserIcon className="h-4 w-4 text-primary" /> Modify Profile details
              </Button>
            </CardContent>
          </Card>

          {/* Data Export card */}
          <Card className="glass-card border-border">
            <CardHeader>
              <CardTitle className="text-sm">Backup and Data export</CardTitle>
              <CardDescription className="text-xs">Export all raw transactions and records as a JSON backup.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                onClick={handleExportData}
                disabled={exportingData}
                className="w-full rounded-xl bg-card border-border hover:bg-accent hover:text-accent-foreground border text-foreground flex justify-start items-center gap-3 h-12 text-sm font-semibold"
              >
                {exportingData ? (
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                ) : (
                  <Download className="h-4 w-4 text-primary" />
                )}
                Export all documents (JSON)
              </Button>
            </CardContent>
          </Card>

          {/* Troubleshooting card */}
          <Card className="glass-card border-border">
            <CardHeader>
              <CardTitle className="text-sm">Troubleshooting & Cache</CardTitle>
              <CardDescription className="text-xs">Reset local database offline cache if you notice indexing synchronization issues.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                onClick={handleResetCache}
                disabled={resettingCache}
                className="w-full rounded-xl bg-card border-border hover:bg-destructive/10 hover:text-destructive border border-border text-foreground flex justify-start items-center gap-3 h-12 text-sm font-semibold"
              >
                {resettingCache ? (
                  <Loader2 className="h-4 w-4 animate-spin text-destructive" />
                ) : (
                  <RefreshCw className="h-4 w-4 text-destructive" />
                )}
                Reset Offline Cache
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Security Credential updates */}
        <div className="space-y-6">
          {/* Change Password Card */}
          <Card className="glass-card border-border">
            <CardHeader>
              <CardTitle className="text-sm">Update Password</CardTitle>
              <CardDescription className="text-xs">Set a secure password for account protection.</CardDescription>
            </CardHeader>
            <form onSubmit={handleSubmit(handlePasswordChange)}>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="password">New Password</Label>
                  <Input
                    id="password"
                    type="password"
                    placeholder="••••••••"
                    className="bg-background/50 rounded-xl"
                    disabled={submittingPassword}
                    {...register("password")}
                  />
                  {errors.password && (
                    <p className="text-xs text-destructive">{errors.password.message}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="confirmPassword">Confirm Password</Label>
                  <Input
                    id="confirmPassword"
                    type="password"
                    placeholder="••••••••"
                    className="bg-background/50 rounded-xl"
                    disabled={submittingPassword}
                    {...register("confirmPassword")}
                  />
                  {errors.confirmPassword && (
                    <p className="text-xs text-destructive">{errors.confirmPassword.message}</p>
                  )}
                </div>

                <Button
                  type="submit"
                  disabled={submittingPassword}
                  className="w-full rounded-xl bg-primary hover:bg-primary/95 text-xs font-semibold h-11"
                >
                  {submittingPassword ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Updating...
                    </>
                  ) : (
                    "Change Password"
                  )}
                </Button>
              </CardContent>
            </form>
          </Card>

          {/* Sign Out Section */}
          <Card className="glass-card border-border border-destructive/20 bg-destructive/5">
            <CardHeader>
              <CardTitle className="text-sm text-destructive">Danger Zone</CardTitle>
              <CardDescription className="text-xs text-destructive/80">Log out of this session safely.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                variant="destructive"
                onClick={handleSignOut}
                className="w-full rounded-xl h-11 text-xs font-semibold flex items-center justify-center gap-2"
              >
                <LogOut className="h-4 w-4" /> End Session (Sign Out)
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
