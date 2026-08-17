import type { Metadata } from "next";
import "./globals.css";
import { PwaRegistration } from "@/components/pwa-registration";

export const metadata: Metadata = {
  title: "PPBC 籃球俱樂部｜線上預約",
  description: "PPBC 籃球俱樂部線上預約系統",
  applicationName: "PPBC 籃球俱樂部",
  appleWebApp: { capable: true, title: "PPBC 預約", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-Hant"><body><PwaRegistration />{children}</body></html>;
}
