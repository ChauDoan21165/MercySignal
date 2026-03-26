// ============================================================================
// File: src/app/layout.tsx
// Project: Mercy Signal
// Purpose: Root layout.
// ============================================================================

import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mercy Signal",
  description: "Decision-support signals for production health.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
