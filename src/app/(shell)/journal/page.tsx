import type { Metadata } from "next";
import { Calendar } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";

export const metadata: Metadata = { title: "日记" };

export default function JournalPage() {
  return (
    <EmptyState
      icon={Calendar}
      title="日记"
      description="月历导航与每日模板将在里程碑 M2 就绪。"
    />
  );
}
