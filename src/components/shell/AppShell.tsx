"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Bookmark, Keyboard, ListTodo, PanelLeft, PenLine, Repeat } from "lucide-react";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { ShortcutsDialog } from "./ShortcutsDialog";
import { CommandPalette, type PaletteAction } from "@/components/palette/CommandPalette";
import { QuickCapture } from "@/components/capture/QuickCapture";
import { useGlobalHotkeys } from "@/lib/hotkeys";

const SIDEBAR_KEY = "isle.sidebar.collapsed";

export function AppShell({ children, indexCount = 0 }: { children: React.ReactNode; indexCount?: number }) {
  const router = useRouter();
  const [collapsed, setCollapsed] = React.useState(false);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [captureOpen, setCaptureOpen] = React.useState(false);
  const [shortcutsOpen, setShortcutsOpen] = React.useState(false);

  // 折叠状态持久化
  React.useEffect(() => {
    const stored = window.localStorage.getItem(SIDEBAR_KEY);
    if (stored === "1") setCollapsed(true);
  }, []);

  function toggleSidebar() {
    setCollapsed((prev) => {
      const next = !prev;
      window.localStorage.setItem(SIDEBAR_KEY, next ? "1" : "0");
      return next;
    });
  }

  useGlobalHotkeys([
    { combo: "mod+k", inEditor: true, handler: () => setPaletteOpen(true) },
    { combo: "mod+shift+a", inEditor: true, handler: () => setCaptureOpen(true) },
    { combo: "mod+b", inEditor: true, handler: toggleSidebar },
    // ⌘?：US 布局是 mod+shift+/（e.key "/"），多数布局直接出 "?"；两种都绑
    { combo: "mod+shift+/", inEditor: true, handler: () => setShortcutsOpen(true) },
    { combo: "mod+shift+?", inEditor: true, handler: () => setShortcutsOpen(true) },
    { combo: "?", handler: () => setShortcutsOpen(true) },
  ]);

  const paletteActions: PaletteAction[] = [
    {
      id: "capture",
      label: "快速捕捉",
      icon: <PenLine size={16} strokeWidth={1.5} />,
      kbd: ["⌘", "⇧", "A"],
      run: () => setCaptureOpen(true),
    },
    {
      id: "new-task",
      label: "新建任务",
      icon: <ListTodo size={16} strokeWidth={1.5} />,
      run: () => router.push("/tasks?new=1"),
    },
    {
      id: "new-habit",
      label: "新建习惯",
      icon: <Repeat size={16} strokeWidth={1.5} />,
      run: () => router.push("/habits?new=1"),
    },
    {
      id: "new-bookmark",
      label: "新建收藏",
      icon: <Bookmark size={16} strokeWidth={1.5} />,
      run: () => router.push("/bookmarks?new=1"),
    },
    {
      id: "toggle-sidebar",
      label: collapsed ? "展开侧栏" : "折叠侧栏",
      icon: <PanelLeft size={16} strokeWidth={1.5} />,
      kbd: ["⌘", "B"],
      run: toggleSidebar,
    },
    {
      id: "shortcuts-help",
      label: "快捷键帮助",
      icon: <Keyboard size={16} strokeWidth={1.5} />,
      kbd: ["⌘", "⇧", "?"],
      run: () => setShortcutsOpen(true),
    },
  ];

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-canvas">
      <div className="flex min-h-0 min-w-0 flex-1">
        <Sidebar collapsed={collapsed} indexCount={indexCount} onOpenShortcuts={() => setShortcutsOpen(true)} />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <Topbar onOpenPalette={() => setPaletteOpen(true)} onOpenCapture={() => setCaptureOpen(true)} />
          <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
        </div>
      </div>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} actions={paletteActions} />
      <QuickCapture open={captureOpen} onOpenChange={setCaptureOpen} />
      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </div>
  );
}
