import {
  Bookmark,
  Calendar,
  ListTodo,
  NotebookPen,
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
      { id: "journal", href: "/journal", label: "日记", icon: Calendar, crumb: "日记" },
    ],
  },
  {
    title: "生活",
    items: [
      { id: "tasks", href: "/tasks", label: "任务", icon: ListTodo, crumb: "任务" },
      { id: "bookmarks", href: "/bookmarks", label: "收藏", icon: Bookmark, crumb: "收藏" },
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
