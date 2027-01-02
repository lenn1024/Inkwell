"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bookmark, Disc3, Feather, Film, FolderGit2, Images, Keyboard, ListTodo, NotebookPen, PanelLeft, Quote } from "lucide-react";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { ShortcutsDialog } from "./ShortcutsDialog";
import { CommandPalette, type PaletteAction } from "@/components/palette/CommandPalette";
import { MusicPlayerProvider } from "@/components/music/MusicPlayerContext";
import { MiniPlayerDock } from "@/components/music/MiniPlayerDock";
import type { InitialMusicPlayback } from "@/lib/music-playback";
import { useGlobalHotkeys } from "@/lib/hotkeys";
import { createNote } from "@/lib/actions/notes";
import { useToast } from "@/components/ui/Toast";

const SIDEBAR_KEY = "inkwell.sidebar.collapsed";

export function AppShell({
  children,
  indexCount = 0,
  initialMusicPlayback = null,
}: {
  children: React.ReactNode;
  indexCount?: number;
  initialMusicPlayback?: InitialMusicPlayback | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { toast } = useToast();
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [shortcutsOpen, setShortcutsOpen] = React.useState(false);
  const [creatingNote, setCreatingNote] = React.useState(false);

  // 折叠状态持久化
  React.useEffect(() => {
    const stored = window.localStorage.getItem(SIDEBAR_KEY);
    if (stored === "1") setCollapsed(true);
  }, []);

  // 路由切换时自动关闭移动端抽屉
  React.useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  function toggleSidebar() {
    setCollapsed((prev) => {
      const next = !prev;
      window.localStorage.setItem(SIDEBAR_KEY, next ? "1" : "0");
      return next;
    });
  }

  // 新建笔记：⌘⌥N + 侧栏/命令面板入口
  async function newNote() {
    if (creatingNote) return;
    setCreatingNote(true);
    const res = await createNote({});
    setCreatingNote(false);
    if (res.ok && res.data) {
      router.push(`/notes/${encodeURIComponent(res.data.path.replace(/^notes\//, "").replace(/\.md$/, ""))}?edit=1`);
    } else {
      toast({ title: "新建失败", description: res.error, variant: "error" });
    }
  }

  useGlobalHotkeys([
    { combo: "mod+k", inEditor: true, handler: () => setPaletteOpen(true) },
    { combo: "mod+b", inEditor: true, handler: toggleSidebar },
    { combo: "mod+alt+n", inEditor: true, handler: () => void newNote() },
    { combo: "mod+shift+/", inEditor: true, handler: () => setShortcutsOpen(true) },
    { combo: "mod+shift+?", inEditor: true, handler: () => setShortcutsOpen(true) },
    { combo: "?", handler: () => setShortcutsOpen(true) },
  ]);

  const paletteActions: PaletteAction[] = [
    {
      id: "new-note",
      label: "新建笔记",
      icon: <NotebookPen size={16} strokeWidth={1.6} />,
      kbd: ["⌘", "⌥", "N"],
      run: () => void newNote(),
    },
    {
      id: "new-task",
      label: "新建任务",
      icon: <ListTodo size={16} strokeWidth={1.6} />,
      run: () => router.push("/tasks?new=1"),
    },
    {
      id: "new-bookmark",
      label: "新建收藏",
      icon: <Bookmark size={16} strokeWidth={1.6} />,
      run: () => router.push("/bookmarks?new=1"),
    },
    {
      id: "new-project",
      label: "记录开源项目",
      icon: <FolderGit2 size={16} strokeWidth={1.6} />,
      run: () => router.push("/projects?new=1"),
    },
    {
      id: "new-gallery",
      label: "收藏图片到画廊",
      icon: <Images size={16} strokeWidth={1.6} />,
      run: () => router.push("/gallery?new=1"),
    },
    {
      id: "new-poetry",
      label: "录入诗词歌赋",
      icon: <Feather size={16} strokeWidth={1.6} />,
      run: () => router.push("/poetry?new=1"),
    },
    {
      id: "new-quote",
      label: "新建金句",
      icon: <Quote size={16} strokeWidth={1.6} />,
      run: () => router.push("/quotes?new=1"),
    },
    {
      id: "import-music",
      label: "关联本地音乐文件夹",
      icon: <Disc3 size={16} strokeWidth={1.6} />,
      run: () => router.push("/music?import=1"),
    },
    {
      id: "import-videos",
      label: "关联本地视频文件夹",
      icon: <Film size={16} strokeWidth={1.6} />,
      run: () => router.push("/videos?import=1"),
    },
    {
      id: "toggle-sidebar",
      label: collapsed ? "展开侧栏" : "折叠侧栏",
      icon: <PanelLeft size={16} strokeWidth={1.6} />,
      kbd: ["⌘", "B"],
      run: toggleSidebar,
    },
    {
      id: "shortcuts-help",
      label: "快捷键帮助",
      icon: <Keyboard size={16} strokeWidth={1.6} />,
      kbd: ["⌘", "⇧", "?"],
      run: () => setShortcutsOpen(true),
    },
  ];

  return (
    <MusicPlayerProvider initialPlayback={initialMusicPlayback}>
      <div className="flex h-dvh flex-col overflow-hidden bg-canvas">
        <div className="flex min-h-0 min-w-0 flex-1">
          {/* 移动端抽屉遮罩 */}
          {mobileOpen && (
            <div
              aria-hidden
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 z-30 animate-fade-in bg-black/50 backdrop-blur-[2px] md:hidden"
            />
          )}

          <Sidebar
            collapsed={collapsed}
            mobileOpen={mobileOpen}
            indexCount={indexCount}
            creatingNote={creatingNote}
            onNewNote={() => void newNote()}
            onCloseMobile={() => setMobileOpen(false)}
            onOpenShortcuts={() => setShortcutsOpen(true)}
          />

          <div className="studio-canvas flex min-h-0 min-w-0 flex-1 flex-col">
            <Topbar
              sidebarCollapsed={collapsed}
              onToggleSidebar={toggleSidebar}
              onOpenMobileNav={() => setMobileOpen(true)}
              onOpenPalette={() => setPaletteOpen(true)}
            />
            <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
          </div>
        </div>
        <MiniPlayerDock />
        <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} actions={paletteActions} />
        <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
      </div>
    </MusicPlayerProvider>
  );
}
