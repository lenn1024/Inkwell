import {
  Bookmark,
  Disc3,
  Feather,
  Film,
  FolderGit2,
  Images,
  ListTodo,
  NotebookPen,
  Quote,
  Settings,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  id: string;
  href: string;
  label: string;
  icon: LucideIcon;
  /** 面包屑文案 */
  crumb: string;
  shortcut?: { mod: true; key: string } | string;
}

export interface NavSection {
  title: string;
  items: NavItem[];
}

/** 侧栏两节：记录 / 生活 */
export const NAV_SECTIONS: NavSection[] = [
  {
    title: "记录",
    items: [
      { id: "notes", href: "/notes", label: "笔记", icon: NotebookPen, crumb: "笔记" },
      { id: "poetry", href: "/poetry", label: "诗词歌赋", icon: Feather, crumb: "诗词歌赋" },
      { id: "quotes", href: "/quotes", label: "金词金句", icon: Quote, crumb: "金词金句" },
      { id: "gallery", href: "/gallery", label: "画廊", icon: Images, crumb: "画廊" },
    ],
  },
  {
    title: "生活",
    items: [
      { id: "tasks", href: "/tasks", label: "任务", icon: ListTodo, crumb: "任务" },
      { id: "bookmarks", href: "/bookmarks", label: "收藏", icon: Bookmark, crumb: "收藏" },
      { id: "projects", href: "/projects", label: "开源项目", icon: FolderGit2, crumb: "开源项目" },
      { id: "music", href: "/music", label: "音乐", icon: Disc3, crumb: "音乐" },
      { id: "videos", href: "/videos", label: "视频", icon: Film, crumb: "视频" },
    ],
  },
];

export const NAV_SETTINGS: NavItem = {
  id: "settings",
  href: "/settings",
  label: "设置",
  icon: Settings,
  crumb: "设置",
};

export const ALL_NAV_ITEMS: NavItem[] = [
  ...NAV_SECTIONS.flatMap((s) => s.items),
  NAV_SETTINGS,
];
