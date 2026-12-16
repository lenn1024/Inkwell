"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Flame, Plus, Trash2 } from "lucide-react";
import { createHabit, deleteHabit, toggleHabitCheckin } from "@/lib/actions/habits";
import { buildHeatmap, computeStreak, weekProgress } from "@/lib/habits";
import { todayStr } from "@/lib/dates";
import { useToast } from "@/components/ui/Toast";
import type { HabitWithLogs } from "@/lib/tasks";

export interface HabitsBoardProps {
  habits: HabitWithLogs[];
}

/** 习惯看板：卡片列表 + 新建表单 */
export function HabitsBoard({ habits }: HabitsBoardProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [name, setName] = React.useState("");
  const [target, setTarget] = React.useState(5);
  const [creating, setCreating] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const nameRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1") nameRef.current?.focus();
  }, []);

  async function onCreate() {
    if (creating || !name.trim()) return;
    setCreating(true);
    const res = await createHabit({ name: name.trim(), targetPerWeek: target });
    setCreating(false);
    if (res.ok) {
      setName("");
      router.refresh();
    } else {
      toast({ title: "创建失败", description: res.error, variant: "error" });
    }
  }

  async function onCheckin(habit: HabitWithLogs) {
    if (busyId) return;
    setBusyId(habit.id);
    const res = await toggleHabitCheckin({ habitId: habit.id });
    setBusyId(null);
    if (!res.ok) toast({ title: "打卡失败", description: res.error, variant: "error" });
    else router.refresh();
  }

  async function onDelete(habit: HabitWithLogs) {
    if (busyId) return;
    setBusyId(habit.id);
    const res = await deleteHabit({ id: habit.id });
    setBusyId(null);
    if (!res.ok) toast({ title: "删除失败", description: res.error, variant: "error" });
    else router.refresh();
  }

  return (
    <div>
      {/* 新建习惯 */}
      <div className="mb-6 flex items-center gap-2 rounded-btn border border-hairline-strong bg-surface px-3 py-2 focus-within:border-accent">
        <Plus size={14} strokeWidth={1.5} className="shrink-0 text-ink-tertiary" />
        <input
          ref={nameRef}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) void onCreate();
          }}
          placeholder="新习惯名称，回车创建…"
          className="h-7 min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-tertiary"
        />
        <label className="flex shrink-0 items-center gap-1.5 text-xs text-ink-subtle">
          周目标
          <select
            value={target}
            onChange={(e) => setTarget(Number(e.target.value))}
            className="rounded-btn border border-hairline bg-surface px-1.5 py-0.5 text-xs text-ink outline-none focus:border-accent"
          >
            {[3, 4, 5, 6, 7].map((n) => (
              <option key={n} value={n}>
                {n}/7
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => void onCreate()}
          disabled={creating || !name.trim()}
          className="shrink-0 rounded-btn bg-accent px-3 py-1 text-[13px] font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-30"
        >
          创建
        </button>
      </div>

      {habits.length === 0 ? (
        <div className="rounded-card border border-hairline bg-surface p-10 text-center">
          <p className="text-sm text-ink-muted">还没有追踪中的习惯</p>
          <p className="mt-1 text-xs text-ink-tertiary">在上方创建第一个习惯，每天来打个卡</p>
        </div>
      ) : (
        <div className="space-y-4">
          {habits.map((habit) => (
            <HabitCard
              key={habit.id}
              habit={habit}
              busy={busyId === habit.id}
              onCheckin={() => void onCheckin(habit)}
              onDelete={() => void onDelete(habit)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function HabitCard(props: {
  habit: HabitWithLogs;
  busy: boolean;
  onCheckin(): void;
  onDelete(): void;
}) {
  const { habit, busy } = props;
  const today = todayStr();
  const logDates = React.useMemo(() => Object.keys(habit.logs), [habit.logs]);
  const streak = React.useMemo(() => computeStreak(logDates, today), [logDates, today]);
  const heat = React.useMemo(() => buildHeatmap(habit.logs, today, 12), [habit.logs, today]);
  const progress = React.useMemo(() => weekProgress(logDates, today), [logDates, today]);
  const checkedToday = habit.logs[today] !== undefined;

  return (
    <div className="rounded-card border border-hairline bg-surface p-6">
      <div className="flex items-center gap-4">
        {/* 今日打卡圆钮：28px，已打 success 填充 */}
        <button
          type="button"
          role="switch"
          aria-checked={checkedToday}
          aria-label={`${checkedToday ? "取消今日打卡" : "今日打卡"}：${habit.name}`}
          title={checkedToday ? "取消今日打卡" : "今日打卡"}
          onClick={props.onCheckin}
          disabled={busy}
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-all disabled:opacity-40 ${
            checkedToday
              ? "border-success bg-success text-white"
              : "border-hairline-strong text-transparent hover:border-success hover:text-success/60"
          }`}
        >
          <Check size={14} strokeWidth={2} />
        </button>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-ink">{habit.name}</p>
          <p className="mt-0.5 flex items-center gap-3 text-xs text-ink-subtle">
            <span
              className={`flex items-center gap-1 ${streak > 0 ? "text-warning" : "text-ink-tertiary"}`}
              title="连续天数"
            >
              <Flame size={14} strokeWidth={1.5} />
              {streak} 天
            </span>
            <span className="font-mono text-[11px]">
              本周 {progress}/{habit.target_per_week}
            </span>
          </p>
        </div>

        {/* 本周进度条（x/target） */}
        <div className="hidden h-1 w-24 overflow-hidden rounded-full bg-surface-3 sm:block" title={`本周 ${progress}/${habit.target_per_week}`}>
          <div
            className={`h-full rounded-full transition-all ${
              progress >= habit.target_per_week ? "bg-success" : "bg-accent"
            }`}
            style={{ width: `${Math.min(100, (progress / habit.target_per_week) * 100)}%` }}
          />
        </div>

        <button
          type="button"
          onClick={props.onDelete}
          disabled={busy}
          title="删除习惯（含打卡记录）"
          aria-label={`删除习惯：${habit.name}`}
          className="shrink-0 rounded-btn p-1.5 text-ink-tertiary transition-colors hover:bg-error/10 hover:text-error disabled:opacity-40"
        >
          <Trash2 size={13} strokeWidth={1.5} />
        </button>
      </div>

      {/* 12 周 × 7 热力图（SVG，10px 方格 2px 圆角，四档 success 透明度，未来格隐藏） */}
      <div className="mt-4 overflow-x-auto pb-1">
        <Heatmap grid={heat} />
      </div>
    </div>
  );
}

const CELL = 10;
const GAP = 3;
const WEEKS = 12;
/** 四档 success 透明度（§6.3：0.25 / 0.5 / 0.75 / 1） */
const LEVEL_OPACITY = [0, 0.25, 0.5, 0.75, 1] as const;

function Heatmap({ grid }: { grid: ReturnType<typeof buildHeatmap> }) {
  const width = WEEKS * CELL + (WEEKS - 1) * GAP;
  const height = 7 * CELL + 6 * GAP;
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="近 12 周打卡热力图"
      className="block"
    >
      {grid.map((week, w) =>
        week.map((cell, d) => {
          const x = w * (CELL + GAP);
          const y = d * (CELL + GAP);
          if (cell.future) return null; // 未来格隐藏
          const fill = cell.logged ? "var(--tl-success)" : "var(--tl-surface-3)";
          const opacity = cell.logged ? LEVEL_OPACITY[cell.level] : 1;
          return (
            <rect
              key={cell.date}
              x={x}
              y={y}
              width={CELL}
              height={CELL}
              rx={2}
              fill={fill}
              opacity={opacity}
              className={cell.isToday ? "outline outline-1 outline-offset-1 outline-[var(--tl-accent)]" : undefined}
            >
              <title>{`${cell.date}${cell.logged ? " · 已打卡" : ""}`}</title>
            </rect>
          );
        }),
      )}
    </svg>
  );
}
