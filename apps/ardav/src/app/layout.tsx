import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Altersverifikation mit Online Banking (TEST)",
  icons: { icon: "/ard-favicon.png" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de">
      <body>{children}</body>
    </html>
  );
}
