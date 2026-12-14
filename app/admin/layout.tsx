import type { Metadata } from "next";
import "../globals.css";

export const metadata: Metadata = {
  title: "Admin – Suman Home Appliances",
  robots: { index: false, follow: false },
};

export default function AdminRoot({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
