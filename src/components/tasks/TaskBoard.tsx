"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Calendar,
  CheckCircle2,
  ChevronDown,
  GripVertical,
  Link2,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { createTask, deleteTask, reorderTasks, toggleTask, updateTask } from "@/lib/actions/tasks";
import { extractDueDate } from "@/lib/natural-dates";
import { todayStr } from "@/lib/dates";
import { contentHref, type PageRef } from "@/lib/routes";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";
import type { TaskRow, TaskView } from "@/lib/tasks";

export interface TaskBoardProps {
  tasks: TaskRow[];
  view: TaskView;
  pageRefs: PageRef[];
}

const VIEWS: { key: TaskView; label: string }[] = [
  { key: "today", label: "今天" },
  { key: "week", label: "近 7 天" },
  { key: "all", label: "全部" },
  { key: "done", label: "已完成" },
];

const PRIORITY_ORDER: TaskRow["priority"][] = ["low", "medium", "high", "urgent"];
const PRIORITY_LABEL: Record<TaskRow["priority"], string> = {
  urgent: "紧急",
  high: "高",
  medium: "中",
  low: "低",
};
const PRIORITY_DOT: Record<TaskRow["priority"], string> = {
  urgent: "bg-urgent",
  high: "bg-high",
  medium: "bg-medium",
  low: "bg-low",
};
const PRIORITY_BADGE: Record<TaskRow["priority"], string> = {
  urgent: "border-urgent/35 bg-urgent/12 text-urgent",
  high: "border-high/35 bg-high/12 text-high",
  medium: "border-hairline bg-surface-2 text-ink-subtle",
  low: "border-hairline bg-surface-2 text-ink-tertiary",
};

function offsetDateStr(days: number): string {
  const d = new Date(`${todayStr()}T00:00:00`);
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function TaskBoard({ tasks, view, pageRefs }: TaskBoardProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [input, setInput] = React.useState("");
  const [quickDue, setQuickDue] = React.useState<string | null>(null);
  const [quickPriority, setQuickPriority] = React.useState<TaskRow["priority"]>("medium");
  const [adding, setAdding] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [expandedId, setExpandedId] = React.useState<string | null>(null);
  const quickAddRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1") quickAddRef.current?.focus();
  }, []);

  const preview = React.useMemo(() => (input.trim() ? extractDueDate(input) : null), [input]);
  const effectiveDue = preview?.dueDate ?? quickDue;

  async function onQuickAdd() {
    if (adding || !input.trim()) return;
    const { title, dueDate } = extractDueDate(input);
    if (!title) return;
    setAdding(true);
    const res = await createTask({
      title,
      dueDate: dueDate ?? quickDue,
      priority: quickPriority,
    });
    setAdding(false);
    if (res.ok) {
      setInput("");
      setQuickDue(null);
      setQuickPriority("medium");
      router.refresh();
    } else {
      toast({ title: "创建失败", description: res.error, variant: "error" });
    }
  }

  async function onToggle(task: TaskRow) {
    if (busyId) return;
    setBusyId(task.id);
    const res = await toggleTask({ id: task.id, done: task.status !== "done" });
    setBusyId(null);
    if (!res.ok) toast({ title: "更新失败", description: res.error, variant: "error" });
    else router.refresh();
  }

  async function onDelete(task: TaskRow) {
    if (busyId) return;
    setBusyId(task.id);
    const res = await deleteTask({ id: task.id });
    setBusyId(null);
    if (!res.ok) toast({ title: "删除失败", description: res.error, variant: "error" });
    else {
      toast({ title: "已删除任务", variant: "success", duration: 2000 });
      if (expandedId === task.id) setExpandedId(null);
      router.refresh();
    }
  }

  async function onPatch(
    task: TaskRow,
    patch: {
      title?: string;
      notes?: string | null;
      priority?: TaskRow["priority"];
      dueDate?: string | null;
      area?: string | null;
      pageId?: string | null;
    },
  ) {
    if (busyId) return;
    setBusyId(task.id);
    const res = await updateTask({ id: task.id, ...patch });
    setBusyId(null);
    if (!res.ok) toast({ title: "更新失败", description: res.error, variant: "error" });
    else router.refresh();
  }

  // 拖拽排序
  const [dragId, setDragId] = React.useState<string | null>(null);
  const [overId, setOverId] = React.useState<string | null>(null);

  function onDragEnd() {
    const from = dragId;
    const to = overId;
    setDragId(null);
    setOverId(null);
    if (!from || !to || from === to) return;
    const ids = tasks.map((t) => t.id);
    const fromIdx = ids.indexOf(from);
    const toIdx = ids.indexOf(to);
    if (fromIdx < 0 || toIdx < 0) return;
    ids.splice(toIdx, 0, ids.splice(fromIdx, 1)[0]);
    void reorderTasks({ ids }).then((res) => {
      if (!res.ok) toast({ title: "排序失败", description: res.error, variant: "error" });
      else router.refresh();
    });
  }

  const today = todayStr();
  const tomorrow = offsetDateStr(1);
  const nextWeek = offsetDateStr(7);

  return (
    <div>
      {/* 紧凑页头：标题 + 分段视图切换 + 计数 */}
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-[22px] font-semibold tracking-tight text-ink">任务</h1>
          <span className="font-mono text-xs tabular-nums text-ink-tertiary">{tasks.length} 项</span>
        </div>

        <nav
          aria-label="任务视图"
          className="flex items-center rounded-btn border border-hairline bg-surface p-0.5 shadow-card"
        >
          {VIEWS.map((v) => (
            <Link
              key={v.key}
              href={v.key === "today" ? "/tasks" : `/tasks?view=${v.key}`}
              className={cn(
                "flex h-8 items-center rounded-[7px] px-3 text-[13px] transition-colors",
                view === v.key
                  ? "bg-surface-4 font-medium text-ink"
                  : "text-ink-subtle hover:text-ink",
              )}
            >
              {v.label}
            </Link>
          ))}
        </nav>
      </header>

      {/* 快速添加：自然日期解析 + 快捷日期/优先级 */}
      <div className="studio-card mb-5 p-2.5 transition-colors focus-within:border-accent/55">
        <div className="flex items-center gap-2 px-1">
          <Plus size={16} strokeWidth={2} className="shrink-0 text-accent" aria-hidden />
          <input
            ref={quickAddRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) void onQuickAdd();
            }}
            placeholder="添加任务，回车保存…（支持自然日期：明天 / 周五 / 3月1日）"
            className="h-9 min-w-0 flex-1 bg-transparent text-[14.5px] text-ink outline-none placeholder:text-ink-tertiary"
          />
          {effectiveDue && (
            <span className="flex shrink-0 items-center gap-1 rounded-chip bg-accent/15 px-2 py-0.5 font-mono text-[11.5px] text-accent">
              <Calendar size={11} strokeWidth={1.75} />
              {formatDue(effectiveDue, today)}
              {!preview?.dueDate && (
                <button
                  type="button"
                  aria-label="清除日期"
                  onClick={() => setQuickDue(null)}
                  className="ml-0.5 hover:text-ink"
                >
                  <X size={10.5} />
                </button>
              )}
            </span>
          )}
          <button
            type="button"
            onClick={() => void onQuickAdd()}
            disabled={adding || !input.trim()}
            className="h-8 shrink-0 rounded-btn bg-accent px-3.5 text-[13px] font-medium text-white shadow-sm transition-all hover:bg-accent-hover active:scale-[0.98] disabled:opacity-35"
          >
            添加
          </button>
        </div>

        {/* 快捷日期与优先级微调栏 */}
        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-hairline/70 pt-2 pl-7 text-[11.5px]">
          <span className="text-ink-tertiary">日期</span>
          {[
            { label: "今天", value: today },
            { label: "明天", value: tomorrow },
            { label: "下周", value: nextWeek },
          ].map((opt) => (
            <button
              key={opt.label}
              type="button"
              onClick={() => setQuickDue((prev) => (prev === opt.value ? null : opt.value))}
              className={cn(
                "rounded-chip px-2 py-0.5 transition-colors",
                quickDue === opt.value
                  ? "bg-accent/18 font-medium text-accent"
                  : "bg-surface-2 text-ink-subtle hover:bg-surface-3 hover:text-ink",
              )}
            >
              {opt.label}
            </button>
          ))}
          <span aria-hidden className="mx-1 h-3 w-px bg-hairline-strong" />
          <span className="text-ink-tertiary">优先级</span>
          {PRIORITY_ORDER.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setQuickPriority(p)}
              className={cn(
                "flex items-center gap-1 rounded-chip px-2 py-0.5 transition-colors",
                quickPriority === p
                  ? "bg-surface-4 font-medium text-ink"
                  : "text-ink-subtle hover:bg-surface-2 hover:text-ink",
              )}
            >
              <span className={cn("size-1.5 rounded-full", PRIORITY_DOT[p])} />
              {PRIORITY_LABEL[p]}
            </button>
          ))}
        </div>
      </div>

      {/* 任务列表 */}
      {tasks.length === 0 ? (
        <div className="studio-card border-dashed px-6 py-14 text-center">
          <div className="mx-auto flex size-11 items-center justify-center rounded-card border border-hairline bg-surface-2">
            <CheckCircle2 size={18} className="text-accent" aria-hidden />
          </div>
          <p className="mt-3.5 text-[15px] font-medium text-ink">
            {view === "done" ? "还没有已完成的任务" : view === "today" ? "今天没有到期任务" : "暂无任务"}
          </p>
          <p className="mt-1 text-[13px] text-ink-subtle">在上方输入框直接键入任务并回车添加</p>
        </div>
      ) : (
        <ul className="studio-card divide-y divide-hairline overflow-hidden">
          {tasks.map((task) => (
            <TaskRowItem
              key={task.id}
              task={task}
              busy={busyId === task.id}
              expanded={expandedId === task.id}
              pageRefs={pageRefs}
              draggable={view !== "done"}
              dragging={dragId === task.id}
              over={overId === task.id}
              onToggle={() => void onToggle(task)}
              onDelete={() => void onDelete(task)}
              onPatch={(patch) => void onPatch(task, patch)}
              onExpand={() => setExpandedId((p) => (p === task.id ? null : task.id))}
              onDragStart={() => setDragId(task.id)}
              onDragEnter={() => overId !== task.id && setOverId(task.id)}
              onDragEnd={onDragEnd}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function TaskRowItem(props: {
  task: TaskRow;
  busy: boolean;
  expanded: boolean;
  pageRefs: PageRef[];
  draggable: boolean;
  dragging: boolean;
  over: boolean;
  onToggle(): void;
  onDelete(): void;
  onPatch(patch: {
    title?: string;
    notes?: string | null;
    priority?: TaskRow["priority"];
    dueDate?: string | null;
    area?: string | null;
    pageId?: string | null;
  }): void;
  onExpand(): void;
  onDragStart(): void;
  onDragEnter(): void;
  onDragEnd(): void;
}) {
  const { task, busy, expanded, pageRefs, draggable, dragging, over } = props;
  const today = todayStr();
  const done = task.status === "done";
  const overdue = !!task.due_date && task.due_date < today && !done;
  const isToday = task.due_date === today;
  const linkedPage = task.page_id ? pageRefs.find((p) => p.id === task.page_id) : undefined;

  const [draftTitle, setDraftTitle] = React.useState(task.title);
  const [draftNotes, setDraftNotes] = React.useState(task.notes ?? "");
  const [draftArea, setDraftArea] = React.useState(task.area ?? "");
  const [draftDue, setDraftDue] = React.useState(task.due_date ?? "");
  const [confirmDelete, setConfirmDelete] = React.useState(false);

  React.useEffect(() => {
    if (expanded) {
      setDraftTitle(task.title);
      setDraftNotes(task.notes ?? "");
      setDraftArea(task.area ?? "");
      setDraftDue(task.due_date ?? "");
      setConfirmDelete(false);
    }
  }, [expanded, task.title, task.notes, task.area, task.due_date]);

  React.useEffect(() => {
    if (!confirmDelete) return;
    const t = window.setTimeout(() => setConfirmDelete(false), 3000);
    return () => window.clearTimeout(t);
  }, [confirmDelete]);

  function commitTitle() {
    const t = draftTitle.trim();
    if (!t || t === task.title) {
      setDraftTitle(task.title);
      return;
    }
    props.onPatch({ title: t });
  }

  function commitNotes() {
    const next = draftNotes.trim() || null;
    if (next === (task.notes ?? null)) return;
    props.onPatch({ notes: next });
  }

  function commitArea() {
    const next = draftArea.trim() || null;
    if (next === (task.area ?? null)) return;
    props.onPatch({ area: next });
  }

  function cyclePriority() {
    const next = PRIORITY_ORDER[(PRIORITY_ORDER.indexOf(task.priority) + 1) % PRIORITY_ORDER.length];
    props.onPatch({ priority: next });
  }

  return (
    <li
      draggable={draggable && !busy}
      onDragStart={props.onDragStart}
      onDragEnter={props.onDragEnter}
      onDragOver={(e) => e.preventDefault()}
      onDragEnd={props.onDragEnd}
      className={cn(
        "group transition-colors",
        dragging ? "opacity-40" : over ? "bg-surface-3" : expanded ? "bg-surface-2/45" : "hover:bg-surface-2/55",
      )}
    >
      <div className="flex min-h-12 items-center gap-2.5 px-3 py-2">
        {draggable && (
          <span
            aria-hidden
            className="flex size-6 shrink-0 cursor-grab items-center justify-center rounded-btn text-ink-tertiary opacity-0 transition-opacity group-hover:opacity-100"
          >
            <GripVertical size={14} strokeWidth={1.6} />
          </span>
        )}

        {/* 触感复选框 */}
        <button
          type="button"
          role="checkbox"
          aria-checked={done}
          aria-label={done ? "标记为未完成" : "完成任务"}
          onClick={props.onToggle}
          disabled={busy}
          className={cn(
            "flex size-[19px] shrink-0 items-center justify-center rounded-[6px] border transition-all duration-150 disabled:opacity-40",
            done
              ? "animate-check-pop border-accent bg-accent text-white"
              : "border-hairline-bright bg-canvas/50 hover:border-accent",
          )}
        >
          {done && (
            <svg width="11" height="11" viewBox="0 0 10 10" fill="none" aria-hidden>
              <path
                d="M2 5.2 4 7.2 8 3"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}
        </button>

        {/* 标题 + 备注/关联提示 */}
        <button
          type="button"
          onClick={props.onExpand}
          className="min-w-0 flex-1 text-left"
        >
          <span
            className={cn(
              "block truncate text-[14.5px] transition-colors",
              done ? "text-ink-subtle line-through" : "font-medium text-ink",
            )}
          >
            {task.title}
          </span>
          {(task.notes || linkedPage) && !expanded && (
            <span className="mt-0.5 flex items-center gap-2 truncate text-[11.5px] text-ink-tertiary">
              {linkedPage && (
                <span className="inline-flex items-center gap-0.5 text-accent/90">
                  <Link2 size={11} strokeWidth={1.75} />
                  {linkedPage.title}
                </span>
              )}
              {task.notes && <span className="truncate">{task.notes}</span>}
            </span>
          )}
        </button>

        {/* 右侧 meta */}
        <div className="flex shrink-0 items-center gap-2">
          {task.area && (
            <span className="hidden rounded-chip bg-surface-2 px-2 py-0.5 text-[11.5px] text-ink-subtle sm:inline-block">
              {task.area}
            </span>
          )}

          {/* 优先级按钮：紧急/高显示微标，中/低显示色点 */}
          <button
            type="button"
            onClick={cyclePriority}
            title={`优先级：${PRIORITY_LABEL[task.priority]}（点击切换）`}
            aria-label={`优先级 ${PRIORITY_LABEL[task.priority]}`}
            className={cn(
              "flex h-6.5 items-center gap-1 rounded-chip border px-2 text-[11px] font-medium transition-colors hover:brightness-110",
              task.priority === "urgent" || task.priority === "high"
                ? PRIORITY_BADGE[task.priority]
                : "border-transparent bg-transparent text-ink-tertiary hover:bg-surface-3",
            )}
          >
            <span className={cn("size-1.5 rounded-full", PRIORITY_DOT[task.priority])} />
            {(task.priority === "urgent" || task.priority === "high") && PRIORITY_LABEL[task.priority]}
          </button>

          {task.due_date && (
            <span
              className={cn(
                "rounded-chip px-1.5 py-0.5 font-mono text-[12px] tabular-nums",
                done
                  ? "text-ink-tertiary"
                  : overdue
                    ? "bg-error/12 font-medium text-error"
                    : isToday
                      ? "bg-accent/15 font-medium text-accent"
                      : "text-ink-subtle",
              )}
            >
              {formatDue(task.due_date, today)}
            </span>
          )}

          {linkedPage && (
            <Link
              href={contentHref(linkedPage.path)}
              title={`打开关联页面：${linkedPage.title}`}
              aria-label={`打开关联页面：${linkedPage.title}`}
              className="flex size-7 items-center justify-center rounded-btn text-ink-tertiary transition-colors hover:bg-surface-3 hover:text-accent"
            >
              <Link2 size={14} strokeWidth={1.75} />
            </Link>
          )}

          <button
            type="button"
            onClick={props.onExpand}
            aria-label={expanded ? "收起详情" : "展开详情"}
            className="flex size-7 items-center justify-center rounded-btn text-ink-tertiary transition-colors hover:bg-surface-3 hover:text-ink"
          >
            <ChevronDown
              size={14}
              strokeWidth={1.75}
              className={cn("transition-transform duration-150", expanded && "rotate-180")}
            />
          </button>
        </div>
      </div>

      {/* 展开详情：支持就地编辑标题、备注、优先级、日期、分组与关联页面 */}
      {expanded && (
        <div className="border-t border-hairline/80 bg-surface-2/40 px-4 py-3.5 sm:pl-12">
          <div className="flex flex-col gap-3">
            <input
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
              aria-label="编辑任务标题"
              className="h-8.5 w-full rounded-btn border border-hairline bg-surface px-2.5 text-[14px] font-medium text-ink outline-none focus:border-accent"
            />

            <textarea
              value={draftNotes}
              onChange={(e) => setDraftNotes(e.target.value)}
              onBlur={commitNotes}
              rows={2}
              placeholder="添加备注或细节…"
              aria-label="任务备注"
              className="w-full resize-y rounded-btn border border-hairline bg-surface px-2.5 py-2 text-[13px] leading-relaxed text-ink outline-none placeholder:text-ink-tertiary focus:border-accent"
            />

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 text-[12.5px]">
              <label className="flex items-center gap-1.5 text-ink-subtle">
                到期
                <input
                  type="date"
                  value={draftDue}
                  onChange={(e) => setDraftDue(e.target.value)}
                  onBlur={() => draftDue !== (task.due_date ?? "") && props.onPatch({ dueDate: draftDue || null })}
                  className="h-8 rounded-btn border border-hairline bg-surface px-2 font-mono text-[12.5px] text-ink outline-none focus:border-accent"
                />
              </label>

              <label className="flex items-center gap-1.5 text-ink-subtle">
                分组
                <input
                  type="text"
                  value={draftArea}
                  onChange={(e) => setDraftArea(e.target.value)}
                  onBlur={commitArea}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                  placeholder="如：工作台"
                  className="h-8 w-28 rounded-btn border border-hairline bg-surface px-2 text-[12.5px] text-ink outline-none placeholder:text-ink-tertiary focus:border-accent"
                />
              </label>

              <label className="flex items-center gap-1.5 text-ink-subtle">
                关联笔记
                <select
                  value={task.page_id ?? ""}
                  onChange={(e) => props.onPatch({ pageId: e.target.value || null })}
                  className="h-8 max-w-48 rounded-btn border border-hairline bg-surface px-2 text-[12.5px] text-ink outline-none focus:border-accent"
                >
                  <option value="">无</option>
                  {pageRefs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex items-center gap-1">
                {PRIORITY_ORDER.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => props.onPatch({ priority: p })}
                    className={cn(
                      "flex h-7 items-center gap-1 rounded-chip border px-2 text-[11.5px] transition-colors",
                      task.priority === p
                        ? PRIORITY_BADGE[p]
                        : "border-hairline bg-surface text-ink-subtle hover:text-ink",
                    )}
                  >
                    <span className={cn("size-1.5 rounded-full", PRIORITY_DOT[p])} />
                    {PRIORITY_LABEL[p]}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-hairline/70 pt-2.5 text-[11.5px] text-ink-tertiary">
              <span className="font-mono tabular-nums">
                创建 {task.created_at.slice(0, 16).replace("T", " ")}
                {task.completed_at && ` · 完成 ${task.completed_at.slice(0, 16).replace("T", " ")}`}
              </span>
              <button
                type="button"
                onClick={() => {
                  if (!confirmDelete) {
                    setConfirmDelete(true);
                    return;
                  }
                  setConfirmDelete(false);
                  props.onDelete();
                }}
                disabled={busy}
                className={cn(
                  "flex h-7 items-center gap-1 rounded-btn px-2.5 text-xs font-medium transition-colors disabled:opacity-40",
                  confirmDelete
                    ? "bg-error/15 text-error"
                    : "text-ink-subtle hover:bg-error/12 hover:text-error",
                )}
              >
                <Trash2 size={12.5} strokeWidth={1.75} />
                {confirmDelete ? "再点确认删除" : "删除任务"}
              </button>
            </div>
          </div>
        </div>
      )}
    </li>
  );
}

function formatDue(due: string, today: string): string {
  if (due === today) return "今天";
  const t = new Date(`${today}T00:00:00`);
  const d = new Date(`${due}T00:00:00`);
  const diff = Math.round((d.getTime() - t.getTime()) / 86400000);
  if (diff === 1) return "明天";
  if (diff === -1) return "昨天";
  return due.slice(5).replace("-", "/");
}
