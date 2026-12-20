"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Calendar,
  ChevronDown,
  GripVertical,
  Link2,
  Trash2,
} from "lucide-react";
import { createTask, deleteTask, reorderTasks, toggleTask, updateTask } from "@/lib/actions/tasks";
import { extractDueDate } from "@/lib/natural-dates";
import { todayStr } from "@/lib/dates";
import { contentHref, type PageRef } from "@/lib/routes";
import { useToast } from "@/components/ui/Toast";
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
const PRIORITY_COLOR: Record<TaskRow["priority"], string> = {
  urgent: "bg-urgent",
  high: "bg-high",
  medium: "bg-medium",
  low: "bg-low",
};

/** 任务看板：视图切换（URL ?view=）+ 快速添加（自然日期）+ 行 + 拖拽排序 + 详情 */
export function TaskBoard({ tasks, view, pageRefs }: TaskBoardProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [input, setInput] = React.useState("");
  const [adding, setAdding] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [expandedId, setExpandedId] = React.useState<string | null>(null);
  const quickAddRef = React.useRef<HTMLInputElement>(null);

  // ?new=1 时聚焦快速添加（命令面板「新建任务」直达）
  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1") quickAddRef.current?.focus();
  }, []);

  // 快速添加：即时解析自然日期，回车创建
  const preview = React.useMemo(() => (input.trim() ? extractDueDate(input) : null), [input]);

  async function onQuickAdd() {
    if (adding || !input.trim()) return;
    const { title, dueDate } = extractDueDate(input);
    if (!title) return;
    setAdding(true);
    const res = await createTask({ title, dueDate });
    setAdding(false);
    if (res.ok) {
      setInput("");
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
    else router.refresh();
  }

  async function onCyclePriority(task: TaskRow) {
    if (busyId) return;
    const next = PRIORITY_ORDER[(PRIORITY_ORDER.indexOf(task.priority) + 1) % PRIORITY_ORDER.length];
    setBusyId(task.id);
    const res = await updateTask({ id: task.id, priority: next });
    setBusyId(null);
    if (!res.ok) toast({ title: "更新失败", description: res.error, variant: "error" });
    else router.refresh();
  }

  async function onSetPage(task: TaskRow, pageId: string) {
    if (busyId) return;
    setBusyId(task.id);
    const res = await updateTask({ id: task.id, pageId: pageId || null });
    setBusyId(null);
    if (!res.ok) toast({ title: "关联失败", description: res.error, variant: "error" });
    else router.refresh();
  }

  async function onSetDue(task: TaskRow, due: string) {
    if (busyId) return;
    setBusyId(task.id);
    const res = await updateTask({ id: task.id, dueDate: due || null });
    setBusyId(null);
    if (!res.ok) toast({ title: "更新失败", description: res.error, variant: "error" });
    else router.refresh();
  }

  // —— 拖拽排序（仅未完成视图行可拖；done 视图排序无意义）——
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

  return (
    <div>
      {/* 视图切换（结构切换用中性选中态，accent 只留给内容筛选） */}
      <div className="mb-4 flex items-center gap-1 border-b border-hairline pb-3">
        {VIEWS.map((v) => (
          <Link
            key={v.key}
            href={v.key === "today" ? "/tasks" : `/tasks?view=${v.key}`}
            className={`flex h-9 items-center rounded-btn px-3.5 text-sm transition-colors ${
              view === v.key
                ? "bg-surface-4 font-medium text-ink"
                : "text-ink-subtle hover:bg-surface-2 hover:text-ink"
            }`}
          >
            {v.label}
          </Link>
        ))}
        <span className="ml-auto font-mono text-xs tabular-nums text-ink-subtle">{tasks.length} 项</span>
      </div>

      {/* 快速添加 */}
      <div className="mb-2 flex items-center gap-2 rounded-btn border border-hairline-strong bg-surface px-3 focus-within:border-accent">
        <input
          ref={quickAddRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) void onQuickAdd();
          }}
          placeholder="添加任务，回车保存…（支持「明天 周五 3月1日」）"
          className="h-11 min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-tertiary"
        />
        {preview?.dueDate && (
          <span className="flex items-center gap-1 font-mono text-xs text-accent">
            <Calendar size={12} strokeWidth={1.5} />
            {preview.dueDate}
          </span>
        )}
        <button
          type="button"
          onClick={() => void onQuickAdd()}
          disabled={adding || !input.trim()}
          className="h-9 rounded-btn bg-accent px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-30"
        >
          添加
        </button>
      </div>

      {/* 任务列表 */}
      {tasks.length === 0 ? (
        <div className="mt-8 rounded-card border border-hairline bg-surface p-10 text-center">
          <p className="text-[15px] text-ink-muted">
            {view === "done" ? "还没有完成的任务" : view === "today" ? "今天没有到期任务" : "没有任务"}
          </p>
          <p className="mt-1 text-[13px] text-ink-subtle">在上方输入框快速添加</p>
        </div>
      ) : (
        <ul className="mt-2 border-t border-hairline">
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
              onCyclePriority={() => void onCyclePriority(task)}
              onSetPage={(v) => void onSetPage(task, v)}
              onSetDue={(v) => void onSetDue(task, v)}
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
  onCyclePriority(): void;
  onSetPage(pageId: string): void;
  onSetDue(due: string): void;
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
  const [draftDue, setDraftDue] = React.useState(task.due_date ?? "");

  // 详情展开时同步一次草稿（外部刷新后不回写编辑中的值）
  React.useEffect(() => {
    if (expanded) setDraftDue(task.due_date ?? "");
  }, [expanded, task.due_date]);

  return (
    <li
      draggable={draggable && !busy}
      onDragStart={props.onDragStart}
      onDragEnter={props.onDragEnter}
      onDragOver={(e) => e.preventDefault()}
      onDragEnd={props.onDragEnd}
      className={`group border-b border-hairline transition-colors ${
        dragging ? "opacity-40" : over ? "bg-surface-2" : "hover:bg-surface-2/60"
      }`}
    >
      <div className="flex h-12 items-center gap-2.5 px-1">
        {draggable && (
          <button
            type="button"
            aria-label="拖拽排序"
            className="flex size-8 cursor-grab items-center justify-center rounded-btn text-ink-tertiary opacity-0 transition-opacity group-hover:opacity-100"
            tabIndex={-1}
          >
            <GripVertical size={15} strokeWidth={1.5} />
          </button>
        )}

        {/* 18px 复选框：hairline-strong 边框，选中 accent 填充 */}
        <button
          type="button"
          role="checkbox"
          aria-checked={done}
          aria-label={done ? "标记为未完成" : "完成任务"}
          onClick={props.onToggle}
          disabled={busy}
          className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border transition-colors disabled:opacity-40 ${
            done
              ? "border-accent bg-accent text-white"
              : "border-hairline-strong bg-transparent hover:border-accent"
          }`}
        >
          {done && (
            <svg width="11" height="11" viewBox="0 0 10 10" fill="none" aria-hidden>
              <path d="M2 5.2 4 7.2 8 3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </button>

        {/* 标题（完成态删除线 + ink-subtle） */}
        <button
          type="button"
          onClick={props.onExpand}
          className={`min-w-0 flex-1 truncate text-left text-[15px] transition-colors ${
            done ? "text-ink-subtle line-through" : "text-ink"
          }`}
        >
          {task.title}
          {linkedPage && (
            <span className="ml-2 inline-flex translate-y-[1px] items-center gap-0.5 text-xs text-ink-tertiary">
              <Link2 size={12} strokeWidth={1.5} className="text-accent" />
              {linkedPage.title}
            </span>
          )}
        </button>

        {/* 右侧 meta */}
        <div className="flex shrink-0 items-center gap-2.5">
          {task.area && (
            <span className="rounded-chip bg-surface-2 px-2 py-0.5 text-xs text-ink-subtle">{task.area}</span>
          )}
          <button
            type="button"
            onClick={props.onCyclePriority}
            title={`优先级：${PRIORITY_LABEL[task.priority]}（点击切换）`}
            aria-label={`优先级 ${PRIORITY_LABEL[task.priority]}`}
            className="flex h-8 w-8 items-center justify-center rounded-btn transition-colors hover:bg-surface-3"
          >
            <span className={`h-2 w-2 rounded-full ${PRIORITY_COLOR[task.priority]}`} />
          </button>
          {task.due_date && (
            <span
              className={`font-mono text-[13px] tabular-nums ${
                done ? "text-ink-tertiary" : overdue ? "text-error" : isToday ? "font-bold text-ink" : "text-ink-subtle"
              }`}
            >
              {formatDue(task.due_date, today)}
            </span>
          )}
          {linkedPage && (
            <Link
              href={contentHref(linkedPage.path)}
              title={`打开关联页面：${linkedPage.title}`}
              aria-label={`打开关联页面：${linkedPage.title}`}
              className="flex size-8 items-center justify-center rounded-btn text-ink-tertiary transition-colors hover:text-accent"
            >
              <Link2 size={15} strokeWidth={1.5} />
            </Link>
          )}
          <button
            type="button"
            onClick={props.onExpand}
            aria-label={expanded ? "收起详情" : "展开详情"}
            className="flex size-8 items-center justify-center rounded-btn text-ink-tertiary transition-colors hover:bg-surface-3 hover:text-ink-muted"
          >
            <ChevronDown
              size={15}
              strokeWidth={1.5}
              className={`transition-transform ${expanded ? "rotate-180" : ""}`}
            />
          </button>
        </div>
      </div>

      {/* 展开详情：备注 / 日期 / 关联页面 / 删除 */}
      {expanded && (
        <div className="border-b border-hairline bg-surface/40 px-2 pb-3 pt-1 pl-9">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px]">
            <label className="flex items-center gap-2 text-ink-subtle">
              到期
              <input
                type="date"
                value={draftDue}
                onChange={(e) => setDraftDue(e.target.value)}
                onBlur={() => draftDue !== (task.due_date ?? "") && props.onSetDue(draftDue)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (draftDue !== (task.due_date ?? "")) props.onSetDue(draftDue);
                  }
                }}
                className="h-8 rounded-btn border border-hairline-strong bg-surface px-2.5 font-mono text-[13px] text-ink outline-none focus:border-accent"
              />
            </label>
            <label className="flex items-center gap-2 text-ink-subtle">
              关联页面
              <select
                value={task.page_id ?? ""}
                onChange={(e) => props.onSetPage(e.target.value)}
                className="h-8 max-w-56 rounded-btn border border-hairline-strong bg-surface px-2 text-[13px] text-ink outline-none focus:border-accent"
              >
                <option value="">无</option>
                {pageRefs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={props.onDelete}
              disabled={busy}
              className="ml-auto flex h-8 items-center gap-1.5 rounded-btn px-2.5 text-[13px] text-ink-subtle transition-colors hover:bg-error/10 hover:text-error disabled:opacity-40"
            >
              <Trash2 size={13} strokeWidth={1.5} />
              删除任务
            </button>
          </div>
          {task.notes && (
            <p className="mt-2 whitespace-pre-wrap text-[13px] leading-relaxed text-ink-subtle">{task.notes}</p>
          )}
          <p className="mt-2 font-mono text-xs text-ink-tertiary">
            创建 {task.created_at.slice(0, 16).replace("T", " ")}
            {task.completed_at && ` · 完成 ${task.completed_at.slice(0, 16).replace("T", " ")}`}
          </p>
        </div>
      )}
    </li>
  );
}

/** 截止日显示：今天/明天/昨天 → 相对词；否则 M-DD */
function formatDue(due: string, today: string): string {
  if (due === today) return "今天";
  const t = new Date(`${today}T00:00:00`);
  const d = new Date(`${due}T00:00:00`);
  const diff = Math.round((d.getTime() - t.getTime()) / 86400000);
  if (diff === 1) return "明天";
  if (diff === -1) return "昨天";
  return due.slice(5).replace("-", "/");
}
