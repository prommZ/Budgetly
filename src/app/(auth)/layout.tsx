"use client";

import { motion } from "framer-motion";
import { APP_NAME, APP_DESCRIPTION } from "@/lib/constants";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4 relative overflow-hidden">
      {/* Decorative background grid/gradients */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#8080800a_1px,transparent_1px),linear-gradient(to_bottom,#8080800a_1px,transparent_1px)] bg-[size:14px_24px]" />
      <div className="absolute top-[-20%] left-[-10%] h-[500px] w-[500px] rounded-full bg-primary/5 blur-[120px]" />
      <div className="absolute bottom-[-20%] right-[-10%] h-[500px] w-[500px] rounded-full bg-indigo-500/5 blur-[120px]" />

      <div className="w-full max-w-[440px] z-10 flex flex-col items-center">
        {/* Branding header */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="flex flex-col items-center mb-8 text-center"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-white font-bold text-2xl shadow-[0_0_20px_rgba(255,91,138,0.3)] select-none mb-3">
            B
          </div>
          <h1 className="text-2xl font-bold tracking-tight">{APP_NAME}</h1>
          <p className="text-sm text-muted-foreground mt-1">{APP_DESCRIPTION}</p>
        </motion.div>

        {/* Children card with framer motion entrance */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.1 }}
          className="w-full"
        >
          {children}
        </motion.div>
      </div>
    </div>
  );
}
