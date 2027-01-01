"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Keyboard, X } from "lucide-react";
import { Kbd } from "@/components/ui/Kbd";

interface ShortcutRow {
  keys: string[];
  description: string;
}

const GLOBAL_SHORTCUTS: ShortcutRow[] = [
  { keys: ["⌘", "K"], description: "命令面板：搜索、跳转、新建" },
  { keys: ["⌘", "⌥", "N"], description: "新建笔记并开始编辑" },
  { keys: ["⌘", "⇧", "?"], description: "快捷键帮助（本浮层）" },
  { keys: ["⌘", "B"], description: "折叠 / 展开侧栏" },
];

const EDITOR_SHORTCUTS: ShortcutRow[] = [
  { keys: ["⌘", "S"], description: "立即保存当前文档" },
  { keys: ["⌘", "⇧", "H"], description: "把选中文字标为 ==高亮==（阅读笔记）" },
  { keys: ["["], description: "编辑器中输入 [[ 触发双链补全" },
  { keys: ["Esc"], description: "关闭弹层 / 取消补全" },
];

const MEDIA_SHORTCUTS: ShortcutRow[] = [
  { keys: ["Space"], description: "音乐 / 视频播放与暂停" },
  { keys: ["F"], description: "进入 / 退出音乐沉浸舞台或视频全屏" },
  { keys: ["←", "→"], description: "视频快退 / 快进 5 秒（↑↓ 调音量，M 静音，P 画中画）" },
];

export function ShortcutsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 animate-fade-in bg-[rgba(2,3,5,0.55)]" />
        <Dialog.Content
          aria-label="快捷键帮助"
          className="fixed top-[18vh] left-1/2 z-50 w-[min(480px,calc(100vw-32px))] -translate-x-1/2 animate-panel-in rounded-card border border-hairline bg-surface-3 outline-none"
          style={{
            boxShadow: "var(--tl-shadow-overlay), inset 0 1px 0 var(--tl-overlay-highlight)",
          }}
        >
          <div className="flex items-center justify-between border-b border-hairline px-4 py-3">
            <Dialog.Title className="flex items-center gap-2 text-[13px] font-medium text-ink">
              <Keyboard size={15} strokeWidth={1.5} className="text-ink-tertiary" aria-hidden />
              快捷键
            </Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="关闭快捷键帮助"
                className="flex size-6 items-center justify-center rounded-btn text-ink-tertiary transition-colors duration-150 hover:bg-surface-2 hover:text-ink-subtle"
              >
                <X size={13} strokeWidth={1.5} aria-hidden />
              </button>
            </Dialog.Close>
          </div>

          <div className="px-4 py-3">
            <p className="text-[11px] font-medium tracking-wide text-ink-tertiary">全局</p>
            <ul className="mt-1.5 flex flex-col gap-0.5">
              {GLOBAL_SHORTCUTS.map((row) => (
                <li key={row.description} className="flex h-8 items-center justify-between gap-4">
                  <span className="text-[13px] text-ink-subtle">{row.description}</span>
                  <span className="flex shrink-0 items-center gap-1">
                    {row.keys.map((k, i) => (
                      <Kbd key={i}>{k}</Kbd>
                    ))}
                  </span>
                </li>
              ))}
            </ul>

            <p className="mt-4 text-[11px] font-medium tracking-wide text-ink-tertiary">编辑器</p>
            <ul className="mt-1.5 flex flex-col gap-0.5">
              {EDITOR_SHORTCUTS.map((row) => (
                <li key={row.description} className="flex h-8 items-center justify-between gap-4">
                  <span className="text-[13px] text-ink-subtle">{row.description}</span>
                  <span className="flex shrink-0 items-center gap-1">
                    {row.keys.map((k, i) => (
                      <Kbd key={i}>{k}</Kbd>
                    ))}
                  </span>
                </li>
              ))}
            </ul>

            <p className="mt-4 text-[11px] font-medium tracking-wide text-ink-tertiary">音视频</p>
            <ul className="mt-1.5 flex flex-col gap-0.5">
              {MEDIA_SHORTCUTS.map((row) => (
                <li key={row.description} className="flex h-8 items-center justify-between gap-4">
                  <span className="text-[13px] text-ink-subtle">{row.description}</span>
                  <span className="flex shrink-0 items-center gap-1">
                    {row.keys.map((k, i) => (
                      <Kbd key={i}>{k}</Kbd>
                    ))}
                  </span>
                </li>
              ))}
            </ul>

            <p className="mt-3 border-t border-hairline pt-3 text-[11px] text-ink-tertiary">
              Windows / Linux 上 ⌘ 对应 Ctrl，⌥ 对应 Alt。输入法组合输入期间快捷键不触发。
            </p>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
