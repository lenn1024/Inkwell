import type { Metadata } from "next";
import { Inbox } from "lucide-react";
import { listInbox } from "@/lib/indexer";
import { InboxList } from "@/components/inbox/InboxList";

export const metadata: Metadata = { title: "收件箱" };

export default function InboxPage() {
  const items = listInbox();

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-canvas">
      <div className="mx-auto w-full max-w-2xl px-4 py-6">
        <header className="mb-5">
          <h1 className="flex items-center gap-2 text-lg font-medium text-ink">
            <Inbox size={18} strokeWidth={1.5} className="text-ink-tertiary" />
            收件箱
          </h1>
          <p className="mt-1 text-xs text-ink-tertiary">
            {items.length === 0
              ? "⌘⇧A 随时捕捉，稍后整理"
              : `共 ${items.length} 条待整理 · 转为笔记保留全文，转为任务提取首行`}
          </p>
        </header>

        <InboxList items={items} />
      </div>
    </div>
  );
}
