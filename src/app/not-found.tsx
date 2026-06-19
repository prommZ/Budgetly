"use client";

import { Button } from "@/components/ui/button";
import { Link2Off } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6 text-center relative overflow-hidden">
      {/* Decorative background blur */}
      <div className="absolute top-[-10%] right-[-10%] h-[400px] w-[400px] rounded-full bg-primary/5 blur-[100px]" />
      <div className="absolute bottom-[-10%] left-[-10%] h-[400px] w-[400px] rounded-full bg-violet-500/5 blur-[100px]" />

      <div className="max-w-md w-full space-y-6 z-10 glass-card p-8 border border-border rounded-2xl shadow-xl bg-card">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary mx-auto animate-pulse">
          <Link2Off className="h-8 w-8" />
        </div>

        <div className="space-y-2">
          <h1 className="text-3xl font-extrabold tracking-tight text-foreground">
            404
          </h1>
          <h2 className="text-lg font-semibold text-foreground">
            Page Not Found
          </h2>
          <p className="text-sm text-muted-foreground">
            The workspace view you are trying to access does not exist or has been moved.
          </p>
        </div>

        <div className="pt-2">
          <Button
            onClick={() => window.location.href = "/"}
            className="w-full bg-primary text-white hover:bg-primary/90 rounded-xl py-6 font-semibold shadow-md"
          >
            Back to Dashboard
          </Button>
        </div>
      </div>
    </div>
  );
}
