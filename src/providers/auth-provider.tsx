"use client";

import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useAuthStore } from "@/stores/auth-store";
import { validateFirebaseConfig } from "@/lib/firebase/config";
import { onAuthChange } from "@/lib/firebase/auth";
import { getUserProfile } from "@/lib/firebase/firestore";
import { normalizeDocumentDates, rehydrateTimestamps } from "@/lib/date-utils";
import "@/lib/firebase/warning-suppressor";

const PUBLIC_ROUTES = ["/login", "/register", "/reset-password"];

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, profileCompleted, loading, setUser, setLoading, setProfileCompleted, setProfile } = useAuthStore();
  const configCheck = validateFirebaseConfig();
  const configError = configCheck.valid
    ? null
    : configCheck.message || "Firebase Web configuration is incomplete.";

  // 1. Mount listener for Firebase Auth state changes (runs once on client)
  useEffect(() => {
    if (!configCheck.valid) {
      return;
    }

    const unsubscribe = onAuthChange(async (firebaseUser) => {
      if (firebaseUser) {
        setLoading(true);
        setUser(firebaseUser);
        const isOffline = typeof navigator !== "undefined" && !navigator.onLine;

        if (isOffline) {
          const cachedCompleted = localStorage.getItem("profileCompleted") === "true";
          const cachedProfileStr = localStorage.getItem("cachedProfile");

          if (cachedProfileStr) {
            try {
              const cachedProfile = normalizeDocumentDates(rehydrateTimestamps(JSON.parse(cachedProfileStr)));
              setProfile(cachedProfile);
              setProfileCompleted(cachedCompleted);
              setLoading(false);
              return;
            } catch {
              // Cache corrupt
            }
          }

          // If offline and no cache is found, default to true to bypass setup redirects
          setProfile(null);
          setProfileCompleted(true);
          setLoading(false);
          return;
        }

        // Online path: Fetch from Firestore
        try {
          const profileData = await getUserProfile(firebaseUser.uid);

          if (!profileData) {
            const cachedCompleted = localStorage.getItem("profileCompleted") === "true";
            const cachedProfileStr = localStorage.getItem("cachedProfile");
            if (cachedCompleted && cachedProfileStr) {
              try {
                const cachedProfile = normalizeDocumentDates(rehydrateTimestamps(JSON.parse(cachedProfileStr)));
                setProfile(cachedProfile);
                setProfileCompleted(true);
                setLoading(false);
                return;
              } catch {
                // Cache corrupt or empty
              }
            }
          }

          const completed = profileData?.profileCompleted === true;

          // Cache in localStorage for offline persistence
          localStorage.setItem("profileCompleted", completed ? "true" : "false");
          if (profileData) {
            localStorage.setItem("cachedProfile", JSON.stringify(profileData));
          }

          setProfile(profileData as any);
          setProfileCompleted(completed);
        } catch (err) {
          console.error("Auth change logic error:", err);

          // Recovery from local storage cache if offline/unavailable
          const cachedCompleted = localStorage.getItem("profileCompleted") === "true";
          const cachedProfileStr = localStorage.getItem("cachedProfile");

          if (cachedProfileStr) {
            try {
              const cachedProfile = normalizeDocumentDates(rehydrateTimestamps(JSON.parse(cachedProfileStr)));
              setProfile(cachedProfile);
              setProfileCompleted(cachedCompleted);
            } catch {
              // Cache corrupt, fallback and bypass setup redirects during network drop
              setProfile(null);
              setProfileCompleted(true);
            }
          } else {
            // Default to bypass redirects on connectivity failure
            setProfile(null);
            setProfileCompleted(true);
          }
        }
      } else {
        setUser(null);
        setProfile(null);
        setProfileCompleted(false);
      }

      setLoading(false);
    });

    return () => unsubscribe();
  }, [configCheck.valid, setUser, setProfile, setProfileCompleted, setLoading]);

  // 2. Separate router redirect enforcement checking (runs on pathname / state change)
  useEffect(() => {
    if (loading || configError) return;

    if (user) {
      if (!profileCompleted && pathname !== "/profile-setup") {
        router.push("/profile-setup");
      } else if (profileCompleted && PUBLIC_ROUTES.includes(pathname)) {
        router.push("/");
      }
    } else {
      if (!PUBLIC_ROUTES.includes(pathname)) {
        router.push("/login");
      }
    }
  }, [user, profileCompleted, loading, configError, pathname, router]);

  if (configError) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-background p-6">
        <div className="max-w-md w-full rounded-2xl border border-destructive/30 bg-card p-6 space-y-3 text-center">
          <h2 className="text-lg font-bold text-destructive">Firebase Configuration Error</h2>
          <p className="text-xs text-muted-foreground leading-relaxed">{configError}</p>
          <p className="text-[11px] text-muted-foreground">
            Ensure all NEXT_PUBLIC_FIREBASE_* variables are configured for this environment and rebuild.
          </p>
        </div>
      </div>
    );
  }

  if (loading || (!user && !PUBLIC_ROUTES.includes(pathname))) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <div className="relative">
            <div className="h-12 w-12 rounded-full border-4 border-muted animate-spin border-t-primary" />
          </div>
          <p className="text-sm text-muted-foreground animate-pulse">
            Loading Budgetly...
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
