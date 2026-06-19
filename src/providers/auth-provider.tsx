"use client";

import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useAuthStore } from "@/stores/auth-store";
import { onAuthChange } from "@/lib/firebase/auth";
import { getUserProfile } from "@/lib/firebase/firestore";

const PUBLIC_ROUTES = ["/login", "/register", "/reset-password"];

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { setUser, setLoading, setProfileCompleted, setProfile, loading } = useAuthStore();

  useEffect(() => {
    const unsubscribe = onAuthChange(async (user) => {
      setUser(user);

      if (user) {
        // 1. Immediately handle offline case without hitting Firestore
        const isOffline = typeof navigator !== "undefined" && !navigator.onLine;
        
        if (isOffline) {
          const cachedCompleted = localStorage.getItem("profileCompleted") === "true";
          const cachedProfileStr = localStorage.getItem("cachedProfile");
          
          if (cachedProfileStr) {
            try {
              const cachedProfile = JSON.parse(cachedProfileStr);
              setProfileCompleted(cachedCompleted);
              setProfile(cachedProfile);
              if (cachedCompleted && PUBLIC_ROUTES.includes(pathname)) {
                router.push("/");
              }
              setLoading(false);
              return;
            } catch {
              // Cache corrupt
            }
          }
          
          // If offline and no cache available, do NOT force redirect to profile-setup, stay on current page
          setProfileCompleted(false);
          setProfile(null);
          setLoading(false);
          return;
        }

        // 2. Online path: Fetch from Firestore
        try {
          const profileData = await getUserProfile(user.uid);
          
          if (!profileData) {
            const cachedCompleted = localStorage.getItem("profileCompleted") === "true";
            const cachedProfileStr = localStorage.getItem("cachedProfile");
            if (cachedCompleted && cachedProfileStr) {
              try {
                const cachedProfile = JSON.parse(cachedProfileStr);
                setProfileCompleted(true);
                setProfile(cachedProfile);
                if (PUBLIC_ROUTES.includes(pathname)) {
                  router.push("/");
                }
                setLoading(false);
                return;
              } catch {
                // Cache corrupt or empty, ignore and continue
              }
            }
          }

          const completed = profileData?.profileCompleted === true;
          
          // Cache in localStorage for offline persistence
          localStorage.setItem("profileCompleted", completed ? "true" : "false");
          if (profileData) {
            localStorage.setItem("cachedProfile", JSON.stringify(profileData));
          }

          setProfileCompleted(completed);
          setProfile(profileData as any);

          if (!completed && pathname !== "/profile-setup") {
            router.push("/profile-setup");
          } else if (completed && PUBLIC_ROUTES.includes(pathname)) {
            router.push("/");
          }
        } catch (err) {
          console.error("Auth change logic error:", err);
          
          // Recovery from local storage cache if offline/unavailable
          const cachedCompleted = localStorage.getItem("profileCompleted") === "true";
          const cachedProfileStr = localStorage.getItem("cachedProfile");
          
          if (cachedProfileStr) {
            try {
              const cachedProfile = JSON.parse(cachedProfileStr);
              setProfileCompleted(cachedCompleted);
              setProfile(cachedProfile);
              if (cachedCompleted && PUBLIC_ROUTES.includes(pathname)) {
                router.push("/");
              }
            } catch {
              // Cache corrupt, fallback
              setProfileCompleted(false);
              setProfile(null);
            }
          } else {
            // No cache available, but since it is a connectivity failure, do NOT redirect to profile setup
            setProfileCompleted(false);
            setProfile(null);
          }
        }
      } else {
        setProfileCompleted(false);
        setProfile(null);
        if (!PUBLIC_ROUTES.includes(pathname)) {
          router.push("/login");
        }
      }

      setLoading(false);
    });

    return () => unsubscribe();
  }, [pathname, router, setLoading, setProfileCompleted, setProfile, setUser]);

  if (loading) {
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
