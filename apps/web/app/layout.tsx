import type { Metadata } from "next";
import { Noto_Sans_SC } from "next/font/google";
import { SiteHeader } from "@/components/site-header";
import "./globals.css";

const sans = Noto_Sans_SC({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-sans",
});

export const metadata: Metadata = {
  title: "云汀商城",
  description: "分布式微服务架构的日用器物商店，支持浏览、登录与下单。",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-CN" className={`${sans.variable} h-full antialiased`}>
      <body className="min-h-full bg-[#f4efe6] text-[#1f3a32]">
        <SiteHeader />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>
        <footer className="border-t border-[#e4d8c4] px-4 py-6 text-center text-xs text-[#7a6a55]">
          云汀 · 茶、纸、居家与随身物件
        </footer>
      </body>
    </html>
  );
}
