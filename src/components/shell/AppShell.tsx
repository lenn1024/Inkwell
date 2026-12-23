"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Bookmark, Keyboard, ListTodo, NotebookPen, PanelLeft, Quote } from "lucide-react";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { ShortcutsDialog } from "./ShortcutsDialog";
import { CommandPalette, type PaletteAction } from "@/components/palette/CommandPalette";
import { useGlobalHotkeys } from "@/lib/hotkeys";
import { createNote } from "@/lib/actions/notes";

const SIDEBAR_KEY = "isle.sidebar.collapsed";

export function AppShell({ children, indexCount = 0 }: { children: React.ReactNode; indexCount?: number }) {
  const router = useRouter();
  const [collapsed, setCollapsed] = React.useState(false);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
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

  // 新建笔记：⌘⌥N（⌘⇧N 被 Chrome 占用为无痕窗口）+ 命令面板入口
  async function newNote() {
    const res = await createNote({});
    if (res.ok && res.data) {
      router.push(`/notes/${encodeURIComponent(res.data.path.replace(/^notes\//, "").replace(/\.md$/, ""))}`);
    }
  }

  useGlobalHotkeys([
    { combo: "mod+k", inEditor: true, handler: () => setPaletteOpen(true) },
    { combo: "mod+b", inEditor: true, handler: toggleSidebar },
    { combo: "mod+alt+n", inEditor: true, handler: () => void newNote() },
    // ⌘?：US 布局是 mod+shift+/（e.key "/"），多数布局直接出 "?"；两种都绑
    { combo: "mod+shift+/", inEditor: true, handler: () => setShortcutsOpen(true) },
    { combo: "mod+shift+?", inEditor: true, handler: () => setShortcutsOpen(true) },
    { combo: "?", handler: () => setShortcutsOpen(true) },
  ]);

  const paletteActions: PaletteAction[] = [
    {
      id: "new-note",
      label: "新建笔记",
      icon: <NotebookPen size={16} strokeWidth={1.5} />,
      kbd: ["⌘", "⌥", "N"],
      run: () => void newNote(),
    },
    {
      id: "new-task",
      label: "新建任务",
      icon: <ListTodo size={16} strokeWidth={1.5} />,
      run: () => router.push("/tasks?new=1"),
    },
    {
      id: "new-bookmark",
      label: "新建收藏",
      icon: <Bookmark size={16} strokeWidth={1.5} />,
      run: () => router.push("/bookmarks?new=1"),
    },
    {
      id: "new-quote",
      label: "新建金句",
      icon: <Quote size={16} strokeWidth={1.5} />,
      run: () => router.push("/quotes?new=1"),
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
          <Topbar onOpenPalette={() => setPaletteOpen(true)} />
          <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
        </div>
      </div>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} actions={paletteActions} />
      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </div>
  );
}
