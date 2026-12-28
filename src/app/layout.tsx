import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Noto_Sans_SC, Noto_Serif_SC } from "next/font/google";
import { ToastProvider } from "@/components/ui/Toast";
import { getSavedThemePrefRaw } from "@/lib/settings";
import "./globals.css";

export const dynamic = "force-dynamic";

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
    default: "墨池 Inkwell",
    template: "%s · 墨池 Inkwell",
  },
  description: "本地优先的个人生活与信息管理系统",
  applicationName: "Inkwell",
};

/** 首屏防闪烁：服务端 SQLite 优先，同步回写 localStorage 并在绘制前落到 <html data-theme> */
function buildThemeInitScript(serverPref: string | null): string {
  return `(function(){try{var s=${JSON.stringify(serverPref)};if(s){localStorage.setItem("inkwell.theme",s)}var t=s||localStorage.getItem("inkwell.theme");var p=(t==="light"||t==="nebula"||t==="sakura"||t==="tenmoku"||t==="celadon"||t==="system"||t==="song-system")?t:"dark";var d=window.matchMedia("(prefers-color-scheme: dark)").matches;var r=p==="system"?(d?"dark":"light"):p==="song-system"?(d?"tenmoku":"celadon"):p;document.documentElement.setAttribute("data-theme",r)}catch(e){}})()`;
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const savedPref = getSavedThemePrefRaw();
  const ssrTheme =
    savedPref === "system"
      ? "dark"
      : savedPref === "song-system"
        ? "tenmoku"
        : savedPref ?? "dark";
  const themeInit = buildThemeInitScript(savedPref);

  return (
    <html
      lang="zh-CN"
      data-theme={ssrTheme}
      suppressHydrationWarning
      className={`${inter.variable} ${jetbrainsMono.variable} ${notoSansSC.variable} ${notoSerifSC.variable}`}
    >
      <body className="font-ui antialiased">
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
