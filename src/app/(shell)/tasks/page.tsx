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
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-4xl px-5 py-6 sm:px-8 lg:px-10">
        <TaskBoard tasks={tasks} view={taskView} pageRefs={pageRefs} />
      </div>
    </div>
  );
}
