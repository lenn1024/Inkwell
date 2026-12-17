import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Noto_Sans_SC, Noto_Serif_SC } from "next/font/google";
import { ToastProvider } from "@/components/ui/Toast";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

// CJK 字体不设 subsets：next/font 会抓取全部 unicode-range 分片，
// 首次构建较慢但结果本地缓存，运行时零网络请求。
// preload: false 消除「Preload is enabled but no subsets」构建错误
// （Noto SC 系列 google fonts metadata 未提供 chinese subset 标签）。
const notoSansSC = Noto_Sans_SC({
  variable: "--font-noto-sans-sc",
  display: "swap",
  preload: false,
});

const notoSerifSC = Noto_Serif_SC({
  variable: "--font-noto-serif-sc",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: {
    default: "Isle 屿",
    template: "%s · Isle 屿",
  },
  description: "本地优先的个人生活与信息管理系统",
  applicationName: "Isle",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="zh-CN"
      className={`${inter.variable} ${jetbrainsMono.variable} ${notoSansSC.variable} ${notoSerifSC.variable}`}
    >
      <body className="font-ui antialiased">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
