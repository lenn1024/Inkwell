import type { Metadata } from "next";
import { Repeat } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";

export const metadata: Metadata = { title: "习惯" };

export default function HabitsPage() {
  return (
    <EmptyState
      icon={Repeat}
      title="习惯"
      description="习惯打卡、连续天数与热力图将在里程碑 M3 就绪。"
    />
  );
}
