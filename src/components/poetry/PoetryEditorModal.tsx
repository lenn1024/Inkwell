"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Feather, Loader2, Save, X } from "lucide-react";
import {
  DYNASTY_PRESETS,
  POETRY_CATEGORIES,
  type PoetryCategory,
  type PoetryLayout,
  type PoetryWorkRow,
} from "@/lib/poetry-core";
import { createPoetryWork, updatePoetryWork } from "@/lib/actions/poetry";
import { SealStamp } from "./SealStamp";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

export function PoetryEditorModal({
  open,
  onOpenChange,
  editing,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: PoetryWorkRow | null;
  onSaved: (work: PoetryWorkRow, isNew: boolean) => void;
}) {
  const { toast } = useToast();
  const [category, setCategory] = React.useState<PoetryCategory>("shi");
  const [title, setTitle] = React.useState("");
  const [subtitle, setSubtitle] = React.useState("");
  const [dynasty, setDynasty] = React.useState("唐");
  const [author, setAuthor] = React.useState("");
  const [content, setContent] = React.useState("");
  const [highlight, setHighlight] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [tags, setTags] = React.useState("");
  const [layout, setLayout] = React.useState<PoetryLayout>("horizontal");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    if (editing) {
      setCategory(editing.category);
      setTitle(editing.title);
      setSubtitle(editing.subtitle);
      setDynasty(editing.dynasty);
      setAuthor(editing.author);
      setContent(editing.content);
      setHighlight(editing.highlight);
      setNotes(editing.notes);
      setTags(editing.tags);
      setLayout(editing.layout);
    } else {
      setCategory("shi");
      setTitle("");
      setSubtitle("");
      setDynasty("唐");
      setAuthor("");
      setContent("");
      setHighlight("");
      setNotes("");
      setTags("");
      setLayout("horizontal");
    }
  }, [editing, open]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      toast({ title: "请填写篇名与正文", variant: "error" });
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        const res = await updatePoetryWork({
          id: editing.id,
          title: title.trim(),
          subtitle: subtitle.trim(),
          category,
          dynasty: dynasty.trim(),
          author: author.trim(),
          content: content.trim(),
          highlight: highlight.trim(),
          notes: notes.trim(),
          tags,
          layout,
        });
        if (res.ok) {
          onSaved(
            {
              ...editing,
              title: title.trim(),
              subtitle: subtitle.trim(),
              category,
              dynasty: dynasty.trim(),
              author: author.trim(),
              content: content.trim(),
              highlight: highlight.trim(),
              notes: notes.trim(),
              tags: tags.trim(),
              layout,
            },
            false,
          );
          toast({ title: `已更新《${title.trim()}》`, variant: "success", duration: 2200 });
          onOpenChange(false);
        } else {
          toast({ title: "保存失败", description: res.error, variant: "error" });
        }
      } else {
        const res = await createPoetryWork({
          title: title.trim(),
          subtitle: subtitle.trim(),
          category,
          dynasty: dynasty.trim(),
          author: author.trim(),
          content: content.trim(),
          highlight: highlight.trim(),
          notes: notes.trim(),
          tags,
          layout,
        });
        if (res.ok && res.data) {
          onSaved(res.data, true);
          toast({ title: `已收录《${res.data.title}》`, variant: "success", duration: 2200 });
          onOpenChange(false);
        } else {
          toast({ title: "收录失败", description: res.error, variant: "error" });
        }
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 animate-fade-in bg-black/55 backdrop-blur-[4px]" />
        <Dialog.Content
          aria-label={editing ? "编辑诗词歌赋" : "录入诗词歌赋"}
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[88vh] w-[min(640px,calc(100vw-28px))] -translate-x-1/2 -translate-y-1/2 animate-panel-in flex-col overflow-hidden rounded-[20px] border border-hairline-strong bg-surface-3 outline-none"
          style={{
            boxShadow: "var(--tl-shadow-overlay), inset 0 1px 0 var(--tl-overlay-highlight)",
          }}
        >
          {/* 顶栏 */}
          <div className="flex shrink-0 items-center justify-between border-b border-hairline px-5 py-4">
            <div className="flex items-center gap-2.5">
              <span className="flex size-8 items-center justify-center rounded-lg bg-[#b83b2a]/12 text-[#b83b2a]">
                <Feather size={16} strokeWidth={1.8} />
              </span>
              <div>
                <Dialog.Title className="font-serif text-[16px] font-semibold text-ink">
                  {editing ? `修订《${editing.title}》` : "手录新篇"}
                </Dialog.Title>
                <p className="text-[11.5px] text-ink-tertiary">
                  收录古诗、宋词、古文、辞赋或元曲，配题眼名句与个人笺注
                </p>
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="关闭"
                className="flex size-7 items-center justify-center rounded-btn text-ink-tertiary hover:bg-surface-2 hover:text-ink"
              >
                <X size={15} />
              </button>
            </Dialog.Close>
          </div>

          {/* 表单滚动体 */}
          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col overflow-y-auto p-5 space-y-4">
            {/* 体裁选择 */}
            <div>
              <label className="mb-1.5 block text-[12px] font-medium text-ink-subtle">体裁</label>
              <div className="grid grid-cols-5 gap-1.5">
                {POETRY_CATEGORIES.map((cat) => {
                  const active = category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategory(cat.id)}
                      className={cn(
                        "flex h-10 items-center justify-center gap-1.5 rounded-xl border text-[12.5px] font-medium transition-all",
                        active
                          ? "border-[#b83b2a]/60 bg-[#b83b2a]/10 text-ink shadow-xs"
                          : "border-hairline bg-surface-2/60 text-ink-subtle hover:border-hairline-strong hover:text-ink",
                      )}
                    >
                      <SealStamp text={cat.seal} variant={active ? "solid" : "outline"} size="xs" />
                      <span>{cat.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 篇名 + 排式 */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_148px]">
              <div>
                <label className="mb-1 block text-[12px] font-medium text-ink-subtle">
                  {category === "ci" ? "词牌 · 篇名" : "篇名"}
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={category === "ci" ? "如：水调歌头·明月几时有" : "如：春江花月夜 / 岳阳楼记"}
                  className="h-9.5 w-full rounded-btn border border-hairline-strong bg-surface px-3 font-serif text-[14.5px] text-ink outline-none placeholder:font-sans placeholder:text-[12.5px] placeholder:text-ink-tertiary focus:border-accent"
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium text-ink-subtle">默认卷轴排式</label>
                <select
                  value={layout}
                  onChange={(e) => setLayout(e.target.value as PoetryLayout)}
                  className="h-9.5 w-full rounded-btn border border-hairline bg-surface px-2.5 text-[12.5px] text-ink outline-none focus:border-accent"
                >
                  <option value="horizontal">横排雅读</option>
                  <option value="vertical">竖排古籍</option>
                </select>
              </div>
            </div>

            {/* 朝代 + 作者 */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[12px] font-medium text-ink-subtle">朝代</label>
                <input
                  type="text"
                  value={dynasty}
                  onChange={(e) => setDynasty(e.target.value)}
                  placeholder="唐 / 宋 / 魏晋…"
                  className="h-9 w-full rounded-btn border border-hairline bg-surface px-3 text-[13px] text-ink outline-none focus:border-accent"
                />
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {DYNASTY_PRESETS.slice(0, 8).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDynasty(d)}
                      className={cn(
                        "rounded-md px-1.5 py-0.5 text-[11px] transition-colors",
                        dynasty === d
                          ? "bg-[#b83b2a]/15 font-medium text-[#b83b2a]"
                          : "bg-surface-2 text-ink-tertiary hover:text-ink",
                      )}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[12px] font-medium text-ink-subtle">作者</label>
                <input
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="如：苏轼 / 李白 / 王羲之"
                  className="h-9 w-full rounded-btn border border-hairline bg-surface px-3 font-serif text-[13.5px] text-ink outline-none placeholder:font-sans placeholder:text-[12.5px] focus:border-accent"
                />
              </div>
            </div>

            {/* 小序 / 副题 */}
            <div>
              <label className="mb-1 block text-[12px] font-medium text-ink-subtle">小序 / 题注（选填）</label>
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="如：丙辰中秋，欢饮达旦，大醉，作此篇，兼怀子由。"
                className="h-9 w-full rounded-btn border border-hairline bg-surface px-3 font-serif text-[13px] text-ink outline-none placeholder:font-sans placeholder:text-[12px] placeholder:text-ink-tertiary focus:border-accent"
              />
            </div>

            {/* 正文 */}
            <div>
              <label className="mb-1 block text-[12px] font-medium text-ink-subtle">
                正文（空一行自动分节 / 分阕 / 分段）
              </label>
              <textarea
                required
                rows={7}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={"明月几时有？把酒问青天。\n不知天上宫阙，今夕是何年。\n\n转朱阁，低绮户，照无眠…"}
                className="w-full resize-y rounded-xl border border-hairline-strong bg-surface p-3.5 font-serif text-[15px] leading-[1.9] tracking-[0.06em] text-ink outline-none placeholder:font-sans placeholder:text-[12.5px] placeholder:tracking-normal placeholder:text-ink-tertiary focus:border-accent"
              />
            </div>

            {/* 题眼名句 */}
            <div>
              <label className="mb-1 block text-[12px] font-medium text-ink-subtle">
                题眼名句（选填，留空则自动摘取首句）
              </label>
              <input
                type="text"
                value={highlight}
                onChange={(e) => setHighlight(e.target.value)}
                placeholder="如：但愿人长久，千里共婵娟。"
                className="h-9 w-full rounded-btn border border-hairline bg-surface px-3 font-serif text-[13.5px] text-ink outline-none placeholder:font-sans placeholder:text-[12px] focus:border-accent"
              />
            </div>

            {/* 笺注赏析 + 标签 */}
            <div className="grid grid-cols-1 gap-3">
              <div>
                <label className="mb-1 block text-[12px] font-medium text-ink-subtle">笺注 / 赏析 / 随感（选填）</label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="记录典故注释、译文或读到这首作品时的心境感悟…"
                  className="w-full resize-y rounded-xl border border-hairline bg-surface p-3 font-serif text-[13.5px] leading-relaxed text-ink outline-none placeholder:font-sans placeholder:text-[12px] focus:border-accent"
                />
              </div>

              <div>
                <label className="mb-1 block text-[12px] font-medium text-ink-subtle">标签（逗号分隔）</label>
                <input
                  type="text"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  placeholder="如：山水, 豪放, 明月, 魏晋风度"
                  className="h-9 w-full rounded-btn border border-hairline bg-surface px-3 text-[12.5px] text-ink outline-none focus:border-accent"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-hairline pt-3">
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="h-9 rounded-btn border border-hairline bg-surface-2 px-3.5 text-[13px] text-ink-subtle hover:text-ink"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex h-9 items-center gap-1.5 rounded-btn bg-[#b83b2a] px-4 text-[13px] font-medium text-[#fdf7f2] shadow-sm transition-all hover:bg-[#a23223] disabled:opacity-50"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                {editing ? "保存修订" : "收录雅集"}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
