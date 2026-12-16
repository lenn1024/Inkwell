import type { Metadata } from "next";
import { Bookmark } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";

export const metadata: Metadata = { title: "收藏" };

export default function BookmarksPage() {
  return (
    <EmptyState
      icon={Bookmark}
      title="收藏"
      description="稍后读看板与网页元信息抓取将在里程碑 M4 就绪。"
    />
  );
}
