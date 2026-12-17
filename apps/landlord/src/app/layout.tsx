import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SITE } from "@/lib/check-copy.js";
import "./globals.css";

export const metadata: Metadata = {
  title: SITE.pageTitle,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="de">
      <body>{children}</body>
    </html>
  );
}
