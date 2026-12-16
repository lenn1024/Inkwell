"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useToast } from "@/components/ui/Toast";
import { Kbd } from "@/components/ui/Kbd";
import { captureToInbox } from "@/lib/actions/capture";

export function QuickCapture({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [text, setText] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const { toast } = useToast();
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  // 每次打开清空，保持捕捉的即时性
  React.useEffect(() => {
    if (open) {
      setText("");
      requestAnimationFrame(() => textareaRef.current?.focus());
    }
  }, [open]);

  async function save() {
    const value = text.trim();
    if (!value || saving) return;
    setSaving(true);
    const result = await captureToInbox(value);
    setSaving(false);
    if (result.ok) {
      toast({ title: "已保存到收件箱", variant: "success" });
      onOpenChange(false);
    } else {
      toast({ title: "保存失败", description: result.error, variant: "error" });
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    // IME 确认回车不触发保存
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void save();
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 animate-fade-in bg-[rgba(2,3,5,0.55)]" />
        <Dialog.Content
          aria-label="快速捕捉"
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="fixed top-[24vh] left-1/2 z-50 w-[min(560px,calc(100vw-32px))] -translate-x-1/2 animate-panel-in rounded-card border border-hairline bg-surface-3 outline-none"
          style={{
            boxShadow: "var(--tl-shadow-overlay), inset 0 1px 0 var(--tl-overlay-highlight)",
          }}
        >
          <Dialog.Title className="px-4 pt-4 pb-1 text-[13px] font-medium text-ink-subtle">
            快速捕捉
          </Dialog.Title>
          <div className="px-4 pb-2">
            <textarea
              ref={textareaRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={onKeyDown}
              rows={4}
              placeholder="想到什么，先扔进来……"
              className="min-h-[96px] w-full resize-none bg-transparent text-[14px] leading-6 text-ink outline-none placeholder:text-ink-tertiary"
            />
          </div>
          <div className="flex items-center justify-between border-t border-hairline px-4 py-2.5">
            <span className="flex items-center gap-2 text-[11px] text-ink-tertiary">
              <span className="flex items-center gap-1">
                <Kbd>Enter</Kbd> 保存
              </span>
              <span className="flex items-center gap-1">
                <Kbd>⇧</Kbd>
                <Kbd>Enter</Kbd> 换行
              </span>
            </span>
            <button
              type="button"
              onClick={() => void save()}
              disabled={!text.trim() || saving}
              className="h-7 rounded-btn bg-accent px-3 text-[12px] font-medium text-white transition-colors duration-150 hover:bg-accent-hover disabled:opacity-40"
            >
              保存
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
