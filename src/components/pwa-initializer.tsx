"use client";

import { useEffect } from "react";
import { registerServiceWorker } from "@/lib/pwa";

export function PWAInitializer() {
  useEffect(() => {
    registerServiceWorker();
  }, []);

  return null;
}
