import type { Metadata } from "next";
import { NotebookPen } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";

export const metadata: Metadata = { title: "笔记" };

export default function NotesPage() {
  return (
    <EmptyState
      icon={NotebookPen}
      title="笔记"
      description="自由笔记与标签视图将在里程碑 M1–M2 就绪。"
    />
  );
}
