"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { AlertOctagon } from "lucide-react";
import { APP_NAME } from "@/lib/constants";

const SENSITIVE_ERROR_PATTERN =
  /firebase|firestore|auth\/|users\/|googleapis|api[_-]?key|token|permission[-_ ]denied|project[_-]?id/i;

function getSafeDisplayMessage(error: Error & { digest?: string }): string {
  if (!error?.message || SENSITIVE_ERROR_PATTERN.test(error.message)) {
    return "An unexpected workspace error occurred. Please try again or return home.";
  }
  return error.message;
}

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[GlobalError] Unhandled error captured:", error?.name, error?.digest || "");
  }, [error]);

  const safeMessage = error ? getSafeDisplayMessage(error) : "";

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6 text-center relative overflow-hidden">
      {/* Decorative background blur */}
      <div className="absolute top-[-10%] right-[-10%] h-[400px] w-[400px] rounded-full bg-destructive/5 blur-[100px]" />
      <div className="absolute bottom-[-10%] left-[-10%] h-[400px] w-[400px] rounded-full bg-primary/5 blur-[100px]" />

      <div className="max-w-md w-full space-y-6 z-10 glass-card p-8 border border-border rounded-2xl shadow-xl bg-card">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-destructive/10 text-destructive mx-auto animate-pulse">
          <AlertOctagon className="h-8 w-8" />
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Something went wrong
          </h1>
          <p className="text-sm text-muted-foreground">
            An unexpected error occurred in your {APP_NAME} workspace. We have logged the issue and are looking into it.
          </p>
        </div>

        {safeMessage && (
          <div className="text-xs font-mono p-3 rounded-lg bg-secondary/50 text-destructive border border-destructive/10 text-left max-h-24 overflow-y-auto break-all">
            {error.name || "Error"}: {safeMessage}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <Button
            onClick={() => reset()}
            className="flex-1 bg-primary text-white hover:bg-primary/90 rounded-xl"
          >
            Try again
          </Button>
          <Button
            onClick={() => window.location.href = "/"}
            variant="outline"
            className="flex-1 border-border bg-card rounded-xl hover:bg-accent"
          >
            Return Home
          </Button>
        </div>
      </div>
    </div>
  );
}
