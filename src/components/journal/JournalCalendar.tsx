"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  buildMonthMatrix,
  monthLabel,
  monthParam,
  prevMonth,
  nextMonth,
  parseMonthParam,
  todayStr,
  MONTH_WEEKDAYS,
} from "@/lib/dates";

export interface JournalCalendarProps {
  /** 有日记文件的日期集合（YYYY-MM-DD） */
  journalDates: Set<string>;
}

/**
 * 月历：深色面板、周一开头、6 行固定网格。
 * - 有记录的日期：格底 surface-2 + 数字加粗 + 数字下方 accent 圆点
 * - 今天：accent 填充圆 + 格底 accent 淡色
 * - 点日期 → /journal/<date>（不存在则自动按模板创建）
 * - 上/下月翻页（?month=YYYY-MM，URL 即状态）+ 回到今天
 */
export function JournalCalendar({ journalDates }: JournalCalendarProps) {
  const router = useRouter();
  const today = todayStr();

  // ?month= 参数从 window.location 读取（避免 useSearchParams 的 CSR bailout / Suspense 限制）
  const [urlMonth, setUrlMonth] = React.useState<string | null>(null);
  React.useEffect(() => {
    const m = new URLSearchParams(window.location.search).get("month");
    setUrlMonth(m);
    // popstate：浏览器返回/前进时同步
    const onPop = () => setUrlMonth(new URLSearchParams(window.location.search).get("month"));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const { year, month0 } =
    parseMonthParam(urlMonth ?? undefined) ??
    (() => {
      const t = new Date();
      return { year: t.getFullYear(), month0: t.getMonth() };
    })();

  const goToMonth = (y: number, m: number) => {
    setUrlMonth(monthParam(y, m));
    router.push(`/journal?month=${monthParam(y, m)}`);
  };

  const weeks = buildMonthMatrix(year, month0, today);
  const p = prevMonth(year, month0);
  const n = nextMonth(year, month0);
  const t = new Date();
  const notCurrentMonth = year !== t.getFullYear() || month0 !== t.getMonth();

  return (
    <div className="mx-auto w-full max-w-3xl">
      {/* 月标题居中 + 翻页 + 回到今天 */}
      <div className="mb-5 grid grid-cols-[1fr_auto_1fr] items-center">
        <span aria-hidden />
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => goToMonth(p.year, p.month0)}
            aria-label="上一个月"
            className="flex size-8 items-center justify-center rounded-btn text-ink-subtle transition-colors hover:bg-surface-3 hover:text-ink"
          >
            <ChevronLeft size={16} strokeWidth={1.5} />
          </button>
          <h1 className="px-2 text-xl font-semibold text-ink">{monthLabel(year, month0)}</h1>
          <button
            type="button"
            onClick={() => goToMonth(n.year, n.month0)}
            aria-label="下一个月"
            className="flex size-8 items-center justify-center rounded-btn text-ink-subtle transition-colors hover:bg-surface-3 hover:text-ink"
          >
            <ChevronRight size={16} strokeWidth={1.5} />
          </button>
        </div>
        <div className="flex justify-end">
          {notCurrentMonth && (
            <Link
              href="/journal"
              className="flex h-8 items-center rounded-btn px-3 text-[13px] text-ink-subtle transition-colors hover:bg-surface-3 hover:text-ink"
            >
              回到今天
            </Link>
          )}
        </div>
      </div>

      {/* 周表头（周一开头） */}
      <div className="mb-1.5 grid grid-cols-7 gap-1.5">
        {MONTH_WEEKDAYS.map((d) => (
          <div
            key={d}
            className="py-1 text-center text-xs font-medium uppercase tracking-[0.4px] text-ink-subtle"
          >
            周{d}
          </div>
        ))}
      </div>

      {/* 日期网格：6 行固定（布局稳定不跳动） */}
      <div className="grid grid-cols-7 gap-1.5">
        {weeks.flat().map((cell) => {
          const has = journalDates.has(cell.date);
          const dayHref = `/journal/${cell.date}`;
          return (
            <Link
              key={cell.date}
              href={dayHref}
              title={has ? `${cell.date} · 有日记` : cell.date}
              className={[
                "relative flex h-[92px] flex-col items-center justify-center gap-1.5 rounded-card border text-[15px] transition-colors",
                cell.isToday ? "border-accent/60 bg-accent/10" : "border-hairline",
                cell.isToday ? "" : has ? "bg-surface-2" : cell.inMonth ? "bg-surface/50" : "bg-transparent",
                cell.inMonth
                  ? "text-ink-muted hover:border-accent hover:bg-surface-2"
                  : "text-ink-tertiary/60 hover:bg-surface-2/50",
              ].join(" ")}
            >
              {cell.isToday ? (
                <span className="flex size-7 items-center justify-center rounded-full bg-accent text-[13px] font-semibold text-white">
                  {cell.day}
                </span>
              ) : (
                <span className={has ? "font-medium text-ink" : undefined}>{cell.day}</span>
              )}
              {has && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-accent" />}
            </Link>
          );
        })}
      </div>

      <p className="mt-5 text-center text-xs text-ink-subtle">
        点击任意日期开始当日记录 · 跨月翻页使用顶部箭头
      </p>
    </div>
  );
}
