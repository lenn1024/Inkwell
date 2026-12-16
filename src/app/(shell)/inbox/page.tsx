import type { Metadata } from "next";
import { Inbox } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";

export const metadata: Metadata = { title: "收件箱" };

export default function InboxPage() {
  return (
    <EmptyState
      icon={Inbox}
      title="收件箱"
      description="快速捕捉的内容将汇总在这里，等待整理（里程碑 M2）。"
    />
  );
}
