"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useAuthStore } from "@/stores/auth-store";
import { signOut } from "@/lib/firebase/auth";
import { getDocuments, setUserProfile } from "@/lib/firebase/firestore";
import { SUPPORTED_CURRENCIES } from "@/lib/currency";
import { updatePassword } from "firebase/auth";
import { clearIndexedDbPersistence } from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase/config";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  Save,
  Shield,
  Sliders,
} from "lucide-react";
import { toast } from "sonner";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";

const TIMEZONES = [
  "Asia/Kolkata",
  "UTC",
  "America/New_York",
  "Europe/London",
  "Asia/Dubai",
  "Asia/Singapore",
];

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
  const { profile } = useAuthStore();
  return <SettingsInner key={profile ? "profile-ready" : "profile-init"} />;
}

function SettingsInner() {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const { user, profile, setProfile } = useAuthStore();
  const prefs = profile?.preferences;
  const [submittingPassword, setSubmittingPassword] = useState(false);
  const [exportingData, setExportingData] = useState(false);
  const [resettingCache, setResettingCache] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);

  // User Financial Preferences
  const [preferredCurrency, setPreferredCurrency] = useState(prefs?.currency || "INR");
  const [timezone, setTimezone] = useState(prefs?.timezone || "Asia/Kolkata");
  const [monthlySavingsTarget, setMonthlySavingsTarget] = useState(
    typeof prefs?.monthlySavingsTarget === "number" ? String(prefs.monthlySavingsTarget) : "10000"
  );
  const [budgetCarryForwardDefault, setBudgetCarryForwardDefault] = useState(
    Boolean(prefs?.budgetCarryForwardDefault)
  );
  const [aiAssistantEnabled, setAiAssistantEnabled] = useState(prefs?.aiAssistantEnabled !== false);
  const [privacyHideBalances, setPrivacyHideBalances] = useState(
    Boolean(prefs?.privacyHideBalancesOnCards)
  );
  const [billReminders, setBillReminders] = useState(
    prefs?.notificationPreferences?.billReminders !== false
  );
  const [subscriptionRenewals, setSubscriptionRenewals] = useState(
    prefs?.notificationPreferences?.subscriptionRenewals !== false
  );
  const [budgetAlerts, setBudgetAlerts] = useState(
    prefs?.notificationPreferences?.budgetAlerts !== false
  );
  const [unusualSpending, setUnusualSpending] = useState(
    prefs?.notificationPreferences?.unusualSpending !== false
  );
  const [goalMilestones, setGoalMilestones] = useState(
    prefs?.notificationPreferences?.goalMilestones !== false
  );

  const handleSavePreferences = async () => {
    if (!user) return;
    setSavingPrefs(true);
    try {
      const updatedPrefs = {
        ...(profile?.preferences || {}),
        theme: theme || "dark",
        currency: preferredCurrency,
        timezone,
        monthlySavingsTarget: Number(monthlySavingsTarget) || 0,
        budgetCarryForwardDefault,
        aiAssistantEnabled,
        privacyHideBalancesOnCards: privacyHideBalances,
        notificationsEnabled: true,
        notificationPreferences: {
          ...(profile?.preferences?.notificationPreferences || {}),
          billReminders,
          emiReminders: billReminders,
          subscriptionRenewals,
          budgetAlerts,
          unusualSpending,
          goalMilestones,
        },
      };

      await setUserProfile(user.uid, { preferences: updatedPrefs });
      if (profile) {
        setProfile({ ...profile, preferences: updatedPrefs });
      }
      toast.success("Preferences saved to your profile!");
    } catch (err) {
      console.error(err);
      toast.error("Failed to save preferences");
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleResetCache = async () => {
    setResettingCache(true);
    toast.info("Clearing offline database cache...");
    try {
      await clearIndexedDbPersistence(getFirebaseDb());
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
    defaultValues: { password: "", confirmPassword: "" },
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

  const handleExportData = async () => {
    if (!user) return;
    setExportingData(true);
    toast.info("Compiling all records across all modules...");

    try {
      const collectionsToExport = [
        "expenses",
        "income",
        "budgets",
        "wallets",
        "transfers",
        "subscriptions",
        "savings_goals",
        "goal_contributions",
        "bills",
        "split_groups",
        "split_expenses",
        "split_settlements",
        "debts",
        "lends",
        "assets",
        "gullak_config",
        "gullak_transactions",
        "financial_snapshots",
        "net_worth_items",
        "challenges",
        "financial_scenarios",
        "notifications",
      ];
      const compiledData: Record<string, any> = {};

      for (const colName of collectionsToExport) {
        const docs = await getDocuments(user.uid, colName);
        compiledData[colName] = docs;
      }

      const dataStr =
        "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(compiledData, null, 2));
      const downloadAnchor = document.createElement("a");
      downloadAnchor.setAttribute("href", dataStr);
      downloadAnchor.setAttribute("download", `budgetly_full_backup_${Date.now()}.json`);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();

      toast.success("Complete JSON backup exported!");
    } catch (err) {
      console.error(err);
      toast.error("Failed to compile user data.");
    } finally {
      setExportingData(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Settings & Personalization"
        description="Configure currency, timezone, notifications, AI assistant, privacy, security, and full data backups."
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 select-none">
        {/* Left Column */}
        <div className="space-y-6">
          {/* Currency, Timezone & Budget Preferences */}
          <Card className="glass-card border-border">
            <CardHeader>
              <CardTitle className="text-sm flex items-center gap-2">
                <Sliders className="h-4 w-4 text-primary" /> Financial & Reporting Preferences
              </CardTitle>
              <CardDescription className="text-xs">
                Stored securely with your authenticated account.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Preferred Base Currency</Label>
                  <Select
                    value={preferredCurrency}
                    onValueChange={(v) => setPreferredCurrency(v || "INR")}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SUPPORTED_CURRENCIES.map((c) => (
                        <SelectItem key={c.code} value={c.code}>
                          {c.code} — {c.name} ({c.symbol})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Financial Timezone</Label>
                  <Select value={timezone} onValueChange={(v) => setTimezone(v || "Asia/Kolkata")}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TIMEZONES.map((tz) => (
                        <SelectItem key={tz} value={tz}>
                          {tz}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Monthly Savings Target (INR)</Label>
                <Input
                  type="number"
                  value={monthlySavingsTarget}
                  onChange={(e) => setMonthlySavingsTarget(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-2 pt-2 border-t border-border/50">
                <Label className="text-xs font-bold">Notifications & AI Controls</Label>
                {[
                  { label: "Bill & EMI Reminders", state: billReminders, set: setBillReminders },
                  {
                    label: "Subscription Renewal Alerts",
                    state: subscriptionRenewals,
                    set: setSubscriptionRenewals,
                  },
                  { label: "Monthly Budget Threshold Alerts", state: budgetAlerts, set: setBudgetAlerts },
                  { label: "Unusual Spending Alerts", state: unusualSpending, set: setUnusualSpending },
                  { label: "Savings Goal Milestone Alerts", state: goalMilestones, set: setGoalMilestones },
                  {
                    label: "Default Carry-Forward Preference for Budgets",
                    state: budgetCarryForwardDefault,
                    set: setBudgetCarryForwardDefault,
                  },
                  {
                    label: "Enable AI Financial Assistant",
                    state: aiAssistantEnabled,
                    set: setAiAssistantEnabled,
                  },
                  {
                    label: "Privacy: Mask sensitive balances in previews",
                    state: privacyHideBalances,
                    set: setPrivacyHideBalances,
                  },
                ].map((item) => (
                  <label
                    key={item.label}
                    className="flex items-center justify-between py-1 cursor-pointer"
                  >
                    <span>{item.label}</span>
                    <input
                      type="checkbox"
                      className="accent-primary"
                      checked={item.state}
                      onChange={(e) => item.set(e.target.checked)}
                    />
                  </label>
                ))}
              </div>

              <Button
                onClick={handleSavePreferences}
                disabled={savingPrefs}
                className="w-full rounded-xl h-10 text-xs font-semibold"
              >
                {savingPrefs ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Save className="mr-2 h-4 w-4" />
                )}
                Save Personalization Preferences
              </Button>
            </CardContent>
          </Card>

          {/* Theme card */}
          <Card className="glass-card border-border">
            <CardHeader>
              <CardTitle className="text-sm">Appearance Preference</CardTitle>
              <CardDescription className="text-xs">
                Adjust color themes for your device screen.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex gap-4">
              <Button
                variant={theme === "light" ? "default" : "outline"}
                onClick={() => setTheme("light")}
                className="flex-1 rounded-xl h-12 flex items-center justify-center gap-2"
              >
                <Sun className="h-4 w-4" /> Light Mode
                {theme === "light" && <Check className="ml-auto h-4 w-4" />}
              </Button>
              <Button
                variant={theme === "dark" ? "default" : "outline"}
                onClick={() => setTheme("dark")}
                className="flex-1 rounded-xl h-12 flex items-center justify-center gap-2"
              >
                <Moon className="h-4 w-4" /> Dark Mode
                {theme === "dark" && <Check className="ml-auto h-4 w-4" />}
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* Right Column */}
        <div className="space-y-6">
          <Card className="glass-card border-border">
            <CardHeader>
              <CardTitle className="text-sm">Personal Details & Full Data Export</CardTitle>
              <CardDescription className="text-xs">
                Edit your profile or download a complete JSON backup of all Budgetly collections.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button
                onClick={() => router.push("/profile-setup")}
                className="w-full rounded-xl bg-card border-border hover:bg-accent hover:text-accent-foreground border text-foreground flex justify-start items-center gap-3 h-11 text-sm font-semibold"
              >
                <UserIcon className="h-4 w-4 text-primary" /> Modify Profile Details
              </Button>

              <Button
                onClick={handleExportData}
                data-testid="settings-export-json-btn"
                disabled={exportingData}
                className="w-full rounded-xl bg-card border-border hover:bg-accent hover:text-accent-foreground border text-foreground flex justify-start items-center gap-3 h-11 text-sm font-semibold"
              >
                {exportingData ? (
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                ) : (
                  <Download className="h-4 w-4 text-primary" />
                )}
                Export Complete Financial Backup (JSON)
              </Button>

              <Button
                onClick={handleResetCache}
                data-testid="settings-reset-cache-btn"
                disabled={resettingCache}
                className="w-full rounded-xl bg-card border-border hover:bg-destructive/10 hover:text-destructive border text-foreground flex justify-start items-center gap-3 h-11 text-sm font-semibold"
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

          <Card className="glass-card border-border">
            <CardHeader>
              <CardTitle className="text-sm flex items-center gap-2">
                <Shield className="h-4 w-4 text-primary" /> Update Password
              </CardTitle>
              <CardDescription className="text-xs">
                Set a secure password for account protection.
              </CardDescription>
            </CardHeader>
            <form onSubmit={handleSubmit(handlePasswordChange)}>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="password">New Password</Label>
                  <Input
                    id="password"
                    data-testid="settings-password-input"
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
                    data-testid="settings-confirm-password-input"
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
                  data-testid="settings-password-submit"
                  disabled={submittingPassword}
                  className="w-full rounded-xl bg-primary hover:bg-primary/95 text-xs font-semibold h-10"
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

          <Card className="glass-card border-border border-destructive/20 bg-destructive/5">
            <CardHeader>
              <CardTitle className="text-sm text-destructive">Session Management</CardTitle>
              <CardDescription className="text-xs text-destructive/80">
                Log out of this session safely.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                variant="destructive"
                data-testid="settings-signout-btn"
                onClick={handleSignOut}
                className="w-full rounded-xl h-10 text-xs font-semibold flex items-center justify-center gap-2"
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
