import type { Metadata } from "next";
import { Settings } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";

export const metadata: Metadata = { title: "设置" };

export default function SettingsPage() {
  return (
    <EmptyState
      icon={Settings}
      title="设置"
      description="索引重建、数据导出与导入将在里程碑 M5 就绪。"
    />
  );
}
