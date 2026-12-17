"use client";

import * as React from "react";
import type { Editor } from "@tiptap/react";
import { FilePlus2, FileText } from "lucide-react";
import type { PageRef } from "./types";

interface Props {
  editor: Editor;
  from: number;
  query: string;
  pages: PageRef[];
  onPick: (target: string, alias?: string) => void;
  onClose: () => void;
}

const MAX_ITEMS = 8;
const POP_W = 288; // w-72
const POP_H_MAX = 288; // max-h-72 + 余量

/** 纸面补全弹层：跟随光标位置，下溢时翻转到上方 */
export function WikilinkSuggest({ editor, from, query, pages, onPick, onClose }: Props) {
  const [active, setActive] = React.useState(0);
  const [pos, setPos] = React.useState<{ top: number; left: number } | null>(null);
  const ref = React.useRef<HTMLDivElement>(null);

  const q = query.trim().toLowerCase();
  const candidates = React.useMemo(() => {
    const matched = q
      ? pages.filter((p) => p.title.toLowerCase().includes(q))
      : pages.slice(0, MAX_ITEMS);
    return matched.slice(0, MAX_ITEMS);
  }, [q, pages]);

  const items = React.useMemo(() => {
    const exact = q ? candidates.some((c) => c.title.toLowerCase() === q) : false;
    const create: { kind: "create"; title: string } | null =
      q && !exact ? { kind: "create", title: query.trim() } : null;
    return { candidates, create };
  }, [candidates, q, query]);

  const total = items.candidates.length + (items.create ? 1 : 0);

  // 查询变化时重置选中项
  React.useEffect(() => setActive(0), [q]);

  // 光标锚定：coordsAtPos（视口坐标）换算为纸页内偏移
  React.useLayoutEffect(() => {
    const sheet = ref.current?.offsetParent as HTMLElement | null;
    if (!sheet) return;
    try {
      const c = editor.view.coordsAtPos(from);
      const rect = sheet.getBoundingClientRect();
      const left = Math.min(Math.max(c.left - rect.left, 8), Math.max(rect.width - POP_W - 8, 8));
      const below = c.bottom - rect.top + 6;
      const top =
        below + POP_H_MAX > rect.height ? Math.max(c.top - rect.top - POP_H_MAX - 6, 8) : below;
      setPos({ top, left });
    } catch {
      setPos(null);
    }
  }, [editor, from]);

  // 键盘导航：↑↓ 选择，Enter/Tab 确认，Esc 关闭（IME 输入期间全部放行给输入法）
  React.useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === "Tab") {
        if (total === 0) return;
        e.preventDefault();
        if (e.key === "ArrowDown") setActive((i) => (i + 1) % total);
        else if (e.key === "ArrowUp") setActive((i) => (i - 1 + total) % total);
        else {
          if (items.create && active === items.candidates.length) onPick(items.create.title);
          else if (items.candidates[active]) onPick(items.candidates[active].title);
        }
      }
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [active, total, items, onPick, onClose, editor]);

  if (total === 0) return null;

  return (
    <div
      ref={ref}
      role="listbox"
      aria-label="链接页面"
      className={`absolute z-20 w-72 animate-panel-in overflow-hidden rounded-card border border-paper-hairline bg-paper-card ${
        pos ? "" : "bottom-4 left-8"
      }`}
      style={
        pos
          ? {
              top: pos.top,
              left: pos.left,
              boxShadow: "0 8px 24px -8px rgba(25, 24, 23, 0.22), 0 1px 2px rgba(25, 24, 23, 0.08)",
            }
          : undefined
      }
    >
      <ul className="max-h-72 overflow-y-auto py-1.5">
        {items.candidates.map((c, i) => (
          <li
            key={c.id}
            role="option"
            aria-selected={i === active}
            className={`flex items-center gap-2.5 px-3.5 py-2 text-sm ${
              i === active ? "bg-paper-tint text-paper-ink" : "text-paper-body"
            }`}
            onMouseDown={(e) => {
              e.preventDefault();
              onPick(c.title);
            }}
            onMouseEnter={() => setActive(i)}
          >
            <FileText size={15} strokeWidth={1.5} className="shrink-0 text-paper-ink-subtle" />
            <span className="truncate">{c.title}</span>
          </li>
        ))}
        {items.create && (
          <li
            role="option"
            aria-selected={active === items.candidates.length}
            className={`flex items-center gap-2.5 border-t border-paper-hairline px-3.5 py-2 text-sm ${
              active === items.candidates.length
                ? "bg-paper-tint text-paper-ink"
                : "text-paper-body"
            }`}
            onMouseDown={(e) => {
              e.preventDefault();
              onPick(items.create!.title);
            }}
            onMouseEnter={() => setActive(items.candidates.length)}
          >
            <FilePlus2 size={15} strokeWidth={1.5} className="shrink-0 text-paper-accent" />
            <span className="truncate">
              创建 <span className="font-medium">{items.create.title}</span>
            </span>
          </li>
        )}
      </ul>
    </div>
  );
}
