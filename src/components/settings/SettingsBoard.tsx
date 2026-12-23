"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Database, Download, FolderOpen, Palette, RefreshCw, Upload } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { rebuildIndexAction, importBackup } from "@/lib/actions/settings";
import { ThemeSelector } from "./ThemeSelector";
import type { DataStats } from "@/lib/settings";
import { cn } from "@/lib/utils";

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} kB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

const COUNT_ITEMS: Array<{ key: keyof DataStats["counts"]; label: string }> = [
  { key: "note", label: "笔记" },
  { key: "quotes", label: "金词金句" },
  { key: "tasksOpen", label: "任务 · 进行中" },
  { key: "tasksDone", label: "任务 · 已完成" },
  { key: "bookmarks", label: "收藏" },
];

export function SettingsBoard({ stats }: { stats: DataStats }) {
  const router = useRouter();
  const { toast } = useToast();
  const [rebuilding, setRebuilding] = React.useState(false);
  const [importing, setImporting] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  async function handleRebuild() {
    setRebuilding(true);
    try {
      const result = await rebuildIndexAction();
      if (result.ok && result.data) {
        toast({ title: "索引重建完成", description: `共 ${result.data.pages} 个文件`, variant: "success" });
        router.refresh();
      } else {
        toast({ title: "索引重建失败", description: result.error, variant: "error" });
      }
    } catch {
      toast({ title: "索引重建失败", variant: "error" });
    } finally {
      setRebuilding(false);
    }
  }

  async function handleImport(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const input = fileInputRef.current;
    if (!input?.files?.length) {
      toast({ title: "请先选择备份 zip 文件", variant: "error" });
      return;
    }
    const fd = new FormData();
    fd.set("file", input.files[0]);
    setImporting(true);
    try {
      const result = await importBackup(fd);
      if (result.ok && result.data) {
        const d = result.data;
        const parts = [`${d.files} 个文件`];
        if (d.hasDb) parts.push(`${d.tables} 张数据表合并`);
        parts.push(`索引 ${d.pages} 页`);
        toast({ title: "导入完成", description: parts.join("，"), variant: "success" });
        input.value = "";
        router.refresh();
      } else {
        toast({ title: "导入失败", description: result.error, variant: "error" });
      }
    } catch {
      toast({ title: "导入失败", description: "导入过程出现异常，未完成", variant: "error" });
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="flex items-center gap-2.5 text-xl font-semibold text-ink">
          <Database size={22} strokeWidth={1.75} className="text-ink-tertiary" />
          设置
        </h1>
        <p className="mt-1 text-[13px] text-ink-subtle">外观、数据目录、索引与备份</p>
      </header>

      {/* 外观（主题） */}
      <section className="rounded-card border border-hairline bg-surface p-5">
        <h2 className="flex items-center gap-2 text-[15px] font-medium text-ink">
          <Palette size={16} strokeWidth={1.5} className="text-ink-tertiary" />
          外观
        </h2>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-subtle">
          深色 / 浅色 / 暖星云 / 樱花粉，选择即生效并记忆在本地；跟随系统时按系统偏好切换深浅两色。
        </p>
        <ThemeSelector />
      </section>

      {/* 数据概况 */}
      <section className="rounded-card border border-hairline bg-surface p-5">
        <h2 className="flex items-center gap-2 text-[15px] font-medium text-ink">
          <FolderOpen size={16} strokeWidth={1.5} className="text-ink-tertiary" />
          数据目录
        </h2>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-subtle">
          本地优先：全部数据都在这一个目录里，<span className="text-ink">复制它就完成了全量备份</span>。
        </p>
        <code className="mt-2 block w-fit rounded-chip border border-hairline bg-surface-2 px-2.5 py-1 font-mono text-[13px] text-ink-subtle">
          {stats.dataDir}
        </code>
        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-5">
          {COUNT_ITEMS.map((item) => (
            <div key={item.key} className="flex items-baseline justify-between gap-2 border-b border-hairline pb-1.5">
              <dt className="text-xs text-ink-subtle">{item.label}</dt>
              <dd className="font-mono text-[13px] tabular-nums text-ink">{stats.counts[item.key]}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs text-ink-subtle">
          数据库 {formatBytes(stats.bytes.db)} · Markdown {stats.mdFiles} 个文件 {formatBytes(stats.bytes.content)} ·
          附件 {formatBytes(stats.bytes.uploads)} · 合计 {formatBytes(stats.bytes.total)}
        </p>
      </section>

      {/* 索引 */}
      <section className="rounded-card border border-hairline bg-surface p-5">
        <h2 className="text-[15px] font-medium text-ink">索引</h2>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-subtle">
          SQLite 索引（标题、双链、全文搜索）由 Markdown 文件派生。文件被外部工具修改后，在这里重建即可。
        </p>
        <button
          type="button"
          onClick={handleRebuild}
          disabled={rebuilding}
          className={cn(
            "mt-3 flex h-9 items-center gap-2 rounded-btn border border-hairline bg-surface-2 px-3.5 text-[13px] text-ink-subtle",
            "transition-colors duration-150 hover:border-hairline-strong hover:text-ink",
            "disabled:cursor-not-allowed disabled:opacity-60",
          )}
        >
          <RefreshCw size={14} strokeWidth={1.5} className={rebuilding ? "animate-spin" : undefined} aria-hidden />
          {rebuilding ? "重建中…" : "重建索引"}
        </button>
      </section>

      {/* 备份与恢复 */}
      <section className="rounded-card border border-hairline bg-surface p-5">
        <h2 className="text-[15px] font-medium text-ink">备份与恢复</h2>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-subtle">
          备份 = 复制 <code className="font-mono">data/</code> 目录，或导出一个 zip 快照（数据库 + 全部文件）。
        </p>
        <a
          href="/api/settings/export"
          download
          className={cn(
            "mt-3 flex h-9 w-fit items-center gap-2 rounded-btn border border-hairline bg-surface-2 px-3.5 text-[13px] text-ink-subtle",
            "transition-colors duration-150 hover:border-hairline-strong hover:text-ink",
          )}
        >
          <Download size={14} strokeWidth={1.5} aria-hidden />
          导出 zip 备份
        </a>
        <form onSubmit={handleImport} className="mt-5 border-t border-hairline pt-4">
          <p className="text-[13px] leading-relaxed text-ink-subtle">
            导入为合并式恢复：同名文件覆盖，数据库按主键合并，导入后自动重建索引。不会删除现有数据。
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".zip"
              aria-label="选择备份 zip 文件"
              className="w-full max-w-xs text-[13px] text-ink-subtle file:mr-3 file:h-9 file:rounded-btn file:border file:border-hairline file:bg-surface-2 file:px-3 file:text-[13px] file:text-ink-subtle"
            />
            <button
              type="submit"
              disabled={importing}
              className={cn(
                "flex h-9 items-center gap-2 rounded-btn border border-hairline bg-surface-2 px-3.5 text-[13px] text-ink-subtle",
                "transition-colors duration-150 hover:border-hairline-strong hover:text-ink",
                "disabled:cursor-not-allowed disabled:opacity-60",
              )}
            >
              <Upload size={14} strokeWidth={1.5} aria-hidden />
              {importing ? "导入中…" : "导入"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
