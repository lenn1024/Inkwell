import type { Metadata } from "next";
import { ListTodo } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";

export const metadata: Metadata = { title: "任务" };

export default function TasksPage() {
  return (
    <EmptyState
      icon={ListTodo}
      title="任务"
      description="任务视图、优先级与到期日将在里程碑 M3 就绪。"
    />
  );
}
