import type { Metadata } from "next";
import { HabitsBoard } from "@/components/habits/HabitsBoard";
import { listHabits } from "@/lib/tasks";

export const metadata: Metadata = { title: "习惯" };
export const dynamic = "force-dynamic";

export default function HabitsPage() {
  const habits = listHabits();

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-8">
      <h1 className="mb-1 text-base font-medium tracking-[-0.2px] text-ink">习惯</h1>
      <p className="mb-6 text-xs text-ink-tertiary">
        点击圆钮打卡 · 连续天数与 12 周热力图自动更新 · 周目标进度条
      </p>
      <HabitsBoard habits={habits} />
    </div>
  );
}
