"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { FilePlus2, ListTodo, Trash2 } from "lucide-react";
import { convertInboxToNote, convertInboxToTask, deleteInboxItem } from "@/lib/actions/inbox";
import { useToast } from "@/components/ui/Toast";
import type { InboxRow } from "@/lib/indexer";

export interface InboxListProps {
  items: InboxRow[];
}

/**
 * 收件箱列表：捕捉内容速览 + 三动作（转笔记 / 转任务 / 删除）。
 * 捕捉原文首行即预览；转笔记保留全文，转任务取首行为标题、其余为 notes。
 */
export function InboxList({ items }: InboxListProps) {
  return (
    <div>
      {items.length === 0 ? (
        <div className="rounded-card border border-hairline bg-surface p-10 text-center">
          <p className="text-sm text-ink-muted">收件箱是空的</p>
          <p className="mt-1 text-xs text-ink-tertiary">按 ⌘⇧A 或点顶栏捕捉按钮，随手记下想法</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => (
            <InboxRowItem key={item.id} item={item} />
          ))}
        </ul>
      )}
    </div>
  );
}

function InboxRowItem({ item }: { item: InboxRow }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [expanded, setExpanded] = React.useState(false);

  async function convert(kind: "note" | "task") {
    if (busy) return;
    setBusy(kind);
    const res = kind === "note" ? await convertInboxToNote({ id: item.id }) : await convertInboxToTask({ id: item.id });
    setBusy(null);
    if (res.ok) {
      toast({
        title: kind === "note" ? "已转为笔记" : "已转为任务",
        variant: "success",
      });
      router.refresh();
      if (kind === "note") router.push("/notes");
      else router.push("/tasks");
    } else {
      toast({ title: "转换失败", description: res.error, variant: "error" });
    }
  }

  async function onDelete() {
    if (busy) return;
    setBusy("delete");
    const res = await deleteInboxItem({ id: item.id });
    setBusy(null);
    if (res.ok) router.refresh();
    else toast({ title: "删除失败", description: res.error, variant: "error" });
  }

  return (
    <li className="rounded-card border border-hairline bg-surface px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          title={expanded ? "收起" : "展开全文"}
          className="min-w-0 flex-1 text-left"
        >
          <span className="block text-xs text-ink-tertiary">{item.created_at.split(" ")[0] ?? item.created_at}</span>
          <span className="mt-0.5 block truncate text-sm text-ink-muted">{item.title}</span>
        </button>
        <span className="flex shrink-0 items-center gap-0.5">
          <ActionButton
            title="转为笔记（保留全文）"
            icon={<FilePlus2 size={14} strokeWidth={1.5} />}
            label="转笔记"
            busy={busy === "note"}
            onClick={() => void convert("note")}
          />
          <ActionButton
            title="转为任务（首行为标题）"
            icon={<ListTodo size={14} strokeWidth={1.5} />}
            label="转任务"
            busy={busy === "task"}
            onClick={() => void convert("task")}
          />
          <ActionButton
            title="删除"
            icon={<Trash2 size={14} strokeWidth={1.5} />}
            label=""
            busy={busy === "delete"}
            danger
            onClick={() => void onDelete()}
          />
        </span>
      </div>
    </li>
  );
}

function ActionButton({
  title,
  icon,
  label,
  busy,
  danger,
  onClick,
}: {
  title: string;
  icon: React.ReactNode;
  label: string;
  busy: boolean;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={label || title}
      disabled={busy}
      onClick={onClick}
      className={`flex items-center gap-1 rounded-btn px-2 py-1 text-[11px] transition-colors disabled:opacity-40 ${
        danger
          ? "text-ink-tertiary hover:bg-danger/10 hover:text-danger"
          : "text-ink-tertiary hover:bg-surface-3 hover:text-ink-muted"
      }`}
    >
      {icon}
      {label && <span>{label}</span>}
    </button>
  );
}
