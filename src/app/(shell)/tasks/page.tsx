import type { Metadata } from "next";
import { ListTodo } from "lucide-react";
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
    <div className="mx-auto w-full max-w-4xl px-6 py-8 lg:px-10">
      <h1 className="mb-1 flex items-center gap-2.5 text-xl font-semibold text-ink">
        <ListTodo size={22} strokeWidth={1.75} className="text-ink-tertiary" aria-hidden />
        任务
      </h1>
      <p className="mb-6 text-[13px] text-ink-subtle">
        回车快速添加 · 空格分词后支持自然日期（明天 / 周五 / 3月1日）· 拖拽排序 · 点标题展开详情
      </p>
      <TaskBoard tasks={tasks} view={taskView} pageRefs={pageRefs} />
    </div>
  );
}
