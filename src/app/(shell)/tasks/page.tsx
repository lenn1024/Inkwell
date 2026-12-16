import type { Metadata } from "next";
import { TaskBoard } from "@/components/tasks/TaskBoard";
import { listTasks, parseTaskView } from "@/lib/tasks";
import { listAllPageRefs } from "@/lib/indexer";

export const metadata: Metadata = { title: "任务" };
export const dynamic = "force-dynamic";

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const { view } = await searchParams;
  const taskView = parseTaskView(view);
  const tasks = listTasks(taskView);
  const pageRefs = listAllPageRefs();

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-8">
      <h1 className="mb-1 text-base font-medium tracking-[-0.2px] text-ink">任务</h1>
      <p className="mb-6 text-xs text-ink-tertiary">
        回车快速添加 · 空格分词后支持自然日期（明天 / 周五 / 3月1日）· 拖拽排序 · 点标题展开详情
      </p>
      <TaskBoard tasks={tasks} view={taskView} pageRefs={pageRefs} />
    </div>
  );
}
