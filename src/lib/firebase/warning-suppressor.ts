"use client";

if (typeof window !== "undefined") {
  const originalWarn = console.warn;
  const originalError = console.error;

  const suppressedPatterns = [
    "Applying bloom filter failed",
    "BloomFilter",
    "WatchChangeAggregator",
    "Failed to get document because the client is offline",
    "Could not reach Cloud Firestore backend",
  ];

  const shouldSuppress = (args: any[]) => {
    return args.some((arg) => {
      if (typeof arg === "string") {
        return suppressedPatterns.some((pattern) => arg.includes(pattern));
      }
      if (arg && typeof arg === "object" && arg.message) {
        return suppressedPatterns.some((pattern) => arg.message.includes(pattern));
      }
      return false;
    });
  };

  console.warn = function (...args: any[]) {
    if (shouldSuppress(args)) return;
    originalWarn.apply(console, args);
  };

  console.error = function (...args: any[]) {
    if (shouldSuppress(args)) return;
    originalError.apply(console, args);
  };
}
