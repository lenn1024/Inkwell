"use client";

import * as React from "react";
import {
  AlignCenter,
  AlignVerticalJustifyStart,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  Heart,
  Languages,
  Maximize2,
  Minimize2,
  Pencil,
  Pin,
  Printer,
  Trash2,
} from "lucide-react";
import {
  buildVerticalLeaves,
  countPoetryChars,
  formatAuthorColophon,
  POETRY_CATEGORY_MAP,
  splitPoetryStanzas,
  splitReciteClause,
  toChineseLeafNumber,
  type PoetryLayout,
  type PoetryWorkRow,
} from "@/lib/poetry-core";
import { countAnnotatedChars, tokenizePoetryPinyin } from "@/lib/poetry-pinyin";
import { tagsFromString } from "@/lib/bookmarks-core";
import { SealStamp } from "./SealStamp";
import { exportPoetryCardPng } from "./export-card";
import { PoetryPrintPreviewModal } from "./PoetryPrintPreviewModal";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

/**
 * 宣纸展卷主台：
 * - 宋式极简书房宣纸展卷，支持「横排雅读」与「竖排古籍卷轴（vertical-rl + 乌丝栏）」自由切换
 * - 内置「背诵遮句」雾化默写模式（悬停或轻点任意一句，墨字破雾显现）
 * - 支持一键导出 1080×1440 高清宣纸意境书签 PNG
 */
export function PoetryScrollStage({
  work,
  fullscreen = false,
  onToggleFullscreen,
  onChangeLayout,
  onToggleFavorite,
  onTogglePin,
  onEdit,
  onDelete,
}: {
  work: PoetryWorkRow;
  fullscreen?: boolean;
  onToggleFullscreen: () => void;
  onChangeLayout: (layout: PoetryLayout) => void;
  onToggleFavorite: () => void;
  onTogglePin: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { toast } = useToast();
  const [reciteMode, setReciteMode] = React.useState(false);
  const [showPinyin, setShowPinyin] = React.useState(true);
  const [revealedKeys, setRevealedKeys] = React.useState<Set<string>>(() => new Set());
  const [copied, setCopied] = React.useState(false);
  const [leafIndex, setLeafIndex] = React.useState(0);
  const [printOpen, setPrintOpen] = React.useState(false);

  // 切篇时重置默写遮句与书叶页码
  React.useEffect(() => {
    setRevealedKeys(new Set());
    setLeafIndex(0);
  }, [work.id, reciteMode]);

  const cat = POETRY_CATEGORY_MAP[work.category] ?? POETRY_CATEGORY_MAP.shi;
  const stanzas = React.useMemo(() => splitPoetryStanzas(work.content), [work.content]);
  const verticalLeaves = React.useMemo(
    () => buildVerticalLeaves(work, fullscreen ? 13 : 10),
    [fullscreen, work],
  );
  const safeLeafIdx = Math.min(leafIndex, Math.max(0, verticalLeaves.length - 1));
  const currentLeaf = verticalLeaves[safeLeafIdx] ?? [];
  const tags = React.useMemo(() => tagsFromString(work.tags), [work.tags]);
  const charCount = React.useMemo(() => countPoetryChars(work.content), [work.content]);
  const annotatedCount = React.useMemo(
    () => countAnnotatedChars(`${work.subtitle}\n${work.content}`),
    [work.content, work.subtitle],
  );
  const colophon = formatAuthorColophon(work.dynasty, work.author);
  const isVertical = work.layout === "vertical";

  function toggleReveal(key: string) {
    setRevealedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function handleCopy() {
    const full = [
      work.title,
      colophon,
      work.subtitle ? `（${work.subtitle}）` : "",
      "",
      work.content,
    ]
      .filter((s, idx) => idx === 3 || Boolean(s))
      .join("\n");
    try {
      await navigator.clipboard.writeText(full);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      toast({ title: "已复制全文到剪贴板", variant: "success", duration: 2000 });
    } catch {
      toast({ title: "复制失败", variant: "error" });
    }
  }

  function handleExportPng() {
    try {
      exportPoetryCardPng(work, work.layout);
      toast({ title: "已导出高清宣纸意境图", variant: "success", duration: 2400 });
    } catch {
      toast({ title: "导出失败", variant: "error" });
    }
  }

  return (
    <article
      className={cn(
        "paper-sheet relative flex flex-col overflow-hidden rounded-[22px] border border-paper-hairline bg-paper-bg text-paper-ink transition-all duration-300",
        fullscreen ? "mx-auto w-full max-w-[980px] shadow-2xl" : "min-h-full shadow-paper",
      )}
    >
      {/* 宣纸四隅极轻宋式内框线 */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-3 rounded-[15px] border border-paper-hairline/70"
      />

      {/* 宣纸右下淡墨远山暗纹 */}
      <svg
        aria-hidden
        viewBox="0 0 800 180"
        preserveAspectRatio="none"
        className="pointer-events-none absolute right-0 bottom-0 h-32 w-full text-paper-ink opacity-[0.035]"
      >
        <path
          fill="currentColor"
          d="M0,150 C140,105 260,130 390,92 C520,54 630,118 800,72 L800,180 L0,180 Z"
        />
      </svg>

      {/* 顶部极简雅致操作栏 */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-paper-hairline/80 px-6 py-3.5 sm:px-9">
        {/* 左：横排 / 竖排古籍切换 + 默写背诵开关 */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-full border border-paper-hairline bg-paper-tint p-0.5">
            <button
              type="button"
              onClick={() => onChangeLayout("horizontal")}
              className={cn(
                "flex h-6.5 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium transition-all",
                !isVertical
                  ? "bg-paper-card text-paper-ink shadow-xs"
                  : "text-paper-ink-muted hover:text-paper-ink",
              )}
            >
              <AlignCenter size={12} />
              横排雅读
            </button>
            <button
              type="button"
              onClick={() => onChangeLayout("vertical")}
              className={cn(
                "flex h-6.5 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium transition-all",
                isVertical
                  ? "bg-paper-card text-paper-ink shadow-xs"
                  : "text-paper-ink-muted hover:text-paper-ink",
              )}
            >
              <AlignVerticalJustifyStart size={12} />
              竖排古籍
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowPinyin((v) => !v)}
            title={
              annotatedCount > 0
                ? `本篇自动标注 ${annotatedCount} 处生僻字/古音读音`
                : "切换疑难字注音显示"
            }
            className={cn(
              "flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium transition-all",
              showPinyin
                ? "border-[#b83b2a]/40 bg-[#b83b2a]/10 text-[#b83b2a]"
                : "border-paper-hairline bg-paper-card/70 text-paper-ink-muted hover:border-paper-hairline-strong hover:text-paper-ink",
            )}
          >
            <Languages size={12.5} />
            <span>注音{annotatedCount > 0 && showPinyin ? ` · ${annotatedCount}` : ""}</span>
          </button>

          <button
            type="button"
            onClick={() => setReciteMode((v) => !v)}
            title="遮住后半句用于默写背诵，悬停或点击即可显现"
            className={cn(
              "flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium transition-all",
              reciteMode
                ? "border-[#b83b2a]/40 bg-[#b83b2a]/10 text-[#b83b2a]"
                : "border-paper-hairline bg-paper-card/70 text-paper-ink-muted hover:border-paper-hairline-strong hover:text-paper-ink",
            )}
          >
            {reciteMode ? <Eye size={12.5} /> : <EyeOff size={12.5} />}
            <span>{reciteMode ? "退出背诵" : "遮句背诵"}</span>
          </button>
        </div>

        {/* 右：珍藏 / 置顶 / 复制 / 导出意境图 / 编辑 / 全屏 / 删除 */}
        <div className="flex items-center gap-1">
          <PaperIconBtn
            onClick={onToggleFavorite}
            active={work.favorite === 1}
            activeClass="text-[#b83b2a]"
            title={work.favorite === 1 ? "取消珍藏" : "星标珍藏"}
          >
            <Heart size={14} fill={work.favorite === 1 ? "currentColor" : "none"} />
          </PaperIconBtn>
          <PaperIconBtn
            onClick={onTogglePin}
            active={work.pinned === 1}
            activeClass="text-paper-accent"
            title={work.pinned === 1 ? "取消置顶" : "置顶卷首"}
          >
            <Pin size={14} />
          </PaperIconBtn>
          <PaperIconBtn onClick={() => void handleCopy()} title="复制全文">
            {copied ? <Check size={14} className="text-emerald-700" /> : <Copy size={14} />}
          </PaperIconBtn>
          <PaperIconBtn onClick={() => setPrintOpen(true)} title="打印与打印预览">
            <Printer size={14} />
          </PaperIconBtn>
          <PaperIconBtn onClick={handleExportPng} title="导出高清宣纸意境书签 PNG">
            <Download size={14} />
          </PaperIconBtn>
          <PaperIconBtn onClick={onEdit} title="编辑篇目与笺注">
            <Pencil size={13.5} />
          </PaperIconBtn>
          <PaperIconBtn
            onClick={onToggleFullscreen}
            title={fullscreen ? "退出全屏赏读 (Esc)" : "全屏静心赏读 (F)"}
          >
            {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </PaperIconBtn>
          <PaperIconBtn
            onClick={onDelete}
            title="删除此篇"
            className="hover:bg-red-500/10 hover:text-red-700"
          >
            <Trash2 size={13.5} />
          </PaperIconBtn>
        </div>
      </div>

      {/* ========== 正文展卷主体 ========== */}
      <div className="relative z-10 flex-1 px-7 py-9 sm:px-12 sm:py-12">
        {isVertical ? (
          /* ----- 宋版线装古籍书叶（自右向左 · 真实乌丝栏 · 零滚动条分叶翻阅） ----- */
          <div className="mx-auto flex max-w-[760px] flex-col items-center">
            {/* 古籍书叶双栏版框 */}
            <div className="relative w-full rounded-[6px] border-[1.5px] border-paper-hairline-strong/80 bg-paper-card/45 p-1.5 shadow-[inset_0_0_0_1px_rgba(160,136,104,0.12)]">
              <div className="relative flex min-h-[380px] flex-row-reverse items-stretch justify-center rounded-[3px] border border-paper-hairline/90 px-3 py-6 sm:min-h-[430px] sm:px-5 sm:py-8">
                {currentLeaf.map((col, idx) => {
                  const isTitle = col.kind === "title";
                  const isAuthor = col.kind === "author";
                  const isSubtitle = col.kind === "subtitle";
                  const isLastCol = idx === currentLeaf.length - 1;

                  return (
                    <div
                      key={col.key}
                      className={cn(
                        "relative flex shrink-0 flex-col items-center justify-between",
                        showPinyin ? "px-3 sm:px-4" : "px-2.5 sm:px-3.5",
                        !isLastCol && "border-l border-paper-hairline/80",
                        col.gapAfter && "ml-3 sm:ml-4",
                        isTitle && "px-3.5 sm:px-5",
                      )}
                    >
                      <div
                        className={cn(
                          "font-serif select-text",
                          col.indent && "pt-7",
                          isAuthor && "pt-10 text-[13.5px] tracking-[0.22em] text-paper-ink-muted",
                          isSubtitle && "text-[12.5px] leading-[1.8] tracking-[0.12em] text-paper-ink-subtle",
                          isTitle && "text-[24px] font-semibold tracking-[0.2em] text-paper-ink sm:text-[27px]",
                          col.kind === "body" && "text-[18px] leading-[1.9] tracking-[0.16em] text-paper-body sm:text-[19.5px]",
                        )}
                        style={{
                          writingMode: "vertical-rl",
                          textOrientation: "mixed",
                        }}
                      >
                        {isTitle && idx === 0 && (
                          <span className="mb-3 inline-block align-middle">
                            <SealStamp text={cat.seal} variant="solid" size="xs" />
                          </span>
                        )}
                        {col.kind === "body" && reciteMode ? (
                          <VerticalReciteText
                            text={col.text}
                            showPinyin={showPinyin}
                            revealed={revealedKeys.has(col.key)}
                            onToggle={() => toggleReveal(col.key)}
                          />
                        ) : col.kind === "body" || col.kind === "subtitle" ? (
                          <AnnotatedText text={col.text} showPinyin={showPinyin} />
                        ) : (
                          col.text
                        )}
                      </div>

                      {/* 尾叶最左列落朱砂压角印 */}
                      {safeLeafIdx === verticalLeaves.length - 1 && isLastCol && (
                        <div className="mt-5 pt-1">
                          <SealStamp text="墨池" variant="outline" size="sm" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 多叶古籍翻叶器（零滚动条，优雅翻页） */}
            {verticalLeaves.length > 1 && (
              <div className="mt-4 flex items-center gap-3">
                <button
                  type="button"
                  disabled={safeLeafIdx >= verticalLeaves.length - 1}
                  onClick={() => setLeafIndex((i) => Math.min(verticalLeaves.length - 1, i + 1))}
                  className="flex h-8 items-center gap-1 rounded-full border border-paper-hairline bg-paper-card/85 px-3 font-serif text-[12px] text-paper-ink-muted transition-colors hover:border-paper-hairline-strong hover:text-paper-ink disabled:opacity-35"
                >
                  <ChevronLeft size={13.5} />
                  <span>下一叶</span>
                </button>
                <span className="font-serif text-[12px] tracking-[0.18em] text-paper-ink-subtle">
                  第{toChineseLeafNumber(safeLeafIdx + 1)}叶 · 共{toChineseLeafNumber(verticalLeaves.length)}叶
                </span>
                <button
                  type="button"
                  disabled={safeLeafIdx <= 0}
                  onClick={() => setLeafIndex((i) => Math.max(0, i - 1))}
                  className="flex h-8 items-center gap-1 rounded-full border border-paper-hairline bg-paper-card/85 px-3 font-serif text-[12px] text-paper-ink-muted transition-colors hover:border-paper-hairline-strong hover:text-paper-ink disabled:opacity-35"
                >
                  <span>上一叶</span>
                  <ChevronRight size={13.5} />
                </button>
              </div>
            )}
          </div>
        ) : (
          /* ----- 横排雅读模式 ----- */
          <div className={cn("mx-auto", cat.verseMode ? "max-w-[620px] text-center" : "max-w-[660px]")}>
            {/* 篇首：体裁朱印 + 宋体大题 + 朝代作者 */}
            <header className="flex flex-col items-center text-center">
              <div className="flex items-center gap-3">
                <SealStamp text={cat.seal} variant="solid" size="sm" />
                <h2 className="font-serif text-[28px] leading-snug font-semibold tracking-[0.08em] text-paper-ink sm:text-[34px]">
                  {work.title}
                </h2>
              </div>

              <p className="mt-3 font-serif text-[14.5px] tracking-[0.16em] text-paper-ink-muted">
                {colophon}
              </p>

              {/* 极细朱砂中轴分界线 */}
              <div className="mt-5 flex items-center gap-2.5">
                <span className="h-[1px] w-10 bg-paper-hairline-strong/80" />
                <span className="size-1.5 rotate-45 bg-[#b83b2a]/70" />
                <span className="h-[1px] w-10 bg-paper-hairline-strong/80" />
              </div>

              {work.subtitle && (
                <p className="mt-5 max-w-[560px] rounded-xl bg-paper-tint/75 px-4 py-2.5 font-serif text-[13.5px] leading-[2.2] text-paper-ink-muted">
                  <AnnotatedText text={work.subtitle} showPinyin={showPinyin} />
                </p>
              )}
            </header>

            {/* 正文诗节 / 古文段落 */}
            <div className={cn("mt-8 space-y-6", cat.verseMode ? "text-center" : "text-left")}>
              {stanzas.map((stanza, si) => (
                <div key={si} className={cn(cat.verseMode ? "space-y-3" : "space-y-4")}>
                  {stanza.map((line, li) => (
                    <VerseLine
                      key={`${si}-${li}`}
                      line={line}
                      lineKey={`${si}-${li}`}
                      reciteMode={reciteMode}
                      showPinyin={showPinyin}
                      revealed={revealedKeys.has(`${si}-${li}`)}
                      onToggle={() => toggleReveal(`${si}-${li}`)}
                      className={cn(
                        "font-serif text-paper-body",
                        cat.verseMode
                          ? "text-[20px] leading-[2.55] tracking-[0.12em] sm:text-[22px]"
                          : "indent-[2em] text-[17.5px] leading-[2.6] tracking-[0.05em] text-justify sm:text-[18.5px]",
                      )}
                    />
                  ))}
                </div>
              ))}
            </div>

            {/* 卷末朱砂印章落款 */}
            <div className="mt-9 flex items-center justify-center gap-3">
              <span className="h-[1px] w-12 bg-paper-hairline" />
              <SealStamp text="墨池" variant="outline" size="sm" />
              <span className="h-[1px] w-12 bg-paper-hairline" />
            </div>
          </div>
        )}

        {/* 背诵提示 */}
        {reciteMode && (
          <p className="mt-6 text-center font-serif text-[12px] tracking-wider text-paper-ink-subtle">
            背诵模式已开启 · 鼠标悬停或轻点雾化诗句即可显露真迹
          </p>
        )}

        {/* ========== 卷下：题眼名句 + 笺注赏析 + 印记标签 ========== */}
        {(work.highlight.trim() || work.notes.trim() || tags.length > 0) && (
          <section className="mx-auto mt-10 max-w-[660px] space-y-4 border-t border-paper-hairline/90 pt-7">
            {work.highlight.trim() && (
              <blockquote className="relative rounded-xl border border-paper-hairline/80 bg-paper-card/75 py-3.5 pr-4 pl-5">
                <span
                  aria-hidden
                  className="absolute top-3 bottom-3 left-0 w-[3px] rounded-r-full bg-[#b83b2a]"
                />
                <span className="block text-[11px] font-medium tracking-[0.14em] text-[#b83b2a]/85">
                  题眼名句
                </span>
                <p className="mt-1 font-serif text-[16.5px] leading-[1.85] tracking-[0.06em] text-paper-ink">
                  「{work.highlight.trim()}」
                </p>
              </blockquote>
            )}

            {work.notes.trim() && (
              <div className="rounded-xl border border-paper-hairline/80 bg-paper-tint/70 px-5 py-4">
                <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-medium tracking-[0.12em] text-paper-ink-muted">
                  <BookOpen size={13} className="text-[#b83b2a]/80" />
                  <span>笺注与赏析</span>
                </div>
                <p className="whitespace-pre-wrap font-serif text-[14.5px] leading-[1.95] text-paper-body">
                  {work.notes.trim()}
                </p>
              </div>
            )}

            <footer className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[12px] text-paper-ink-subtle">
              <div className="flex flex-wrap items-center gap-1.5">
                {tags.map((t) => (
                  <span key={t} className="paper-tag-chip">
                    # {t}
                  </span>
                ))}
              </div>
              <span className="font-mono text-[11px] tabular-nums">
                {cat.label} · {charCount} 字
              </span>
            </footer>
          </section>
        )}
      </div>

      {/* 打印与实时打印预览弹窗 */}
      <PoetryPrintPreviewModal
        open={printOpen}
        onOpenChange={setPrintOpen}
        work={work}
        initialLayout={work.layout}
        initialShowPinyin={showPinyin}
      />
    </article>
  );
}

function AnnotatedText({
  text,
  showPinyin,
}: {
  text: string;
  showPinyin: boolean;
}) {
  const tokens = React.useMemo(
    () => (showPinyin ? tokenizePoetryPinyin(text) : null),
    [showPinyin, text],
  );
  if (!showPinyin || !tokens) return <>{text}</>;
  return (
    <>
      {tokens.map((tok, i) =>
        tok.pinyin ? (
          <ruby key={i} className="poetry-ruby">
            {tok.text}
            <rp>(</rp>
            <rt>{tok.pinyin}</rt>
            <rp>)</rp>
          </ruby>
        ) : (
          <React.Fragment key={i}>{tok.text}</React.Fragment>
        ),
      )}
    </>
  );
}

function VerticalReciteText({
  text,
  showPinyin,
  revealed,
  onToggle,
}: {
  text: string;
  showPinyin: boolean;
  revealed: boolean;
  onToggle: () => void;
}) {
  const { prompt, hidden } = splitReciteClause(text);
  return (
    <>
      {prompt && <AnnotatedText text={prompt} showPinyin={showPinyin} />}
      <button
        type="button"
        onClick={onToggle}
        className={cn(
          "inline cursor-pointer rounded py-0.5 transition-all duration-300",
          revealed
            ? "bg-paper-highlight/45 text-paper-ink blur-none"
            : "bg-paper-tint/90 text-paper-body/25 blur-[5px] hover:text-paper-ink hover:blur-none",
        )}
      >
        <AnnotatedText text={hidden} showPinyin={showPinyin} />
      </button>
    </>
  );
}

function VerseLine({
  line,
  lineKey,
  reciteMode,
  showPinyin,
  revealed,
  onToggle,
  className,
}: {
  line: string;
  lineKey: string;
  reciteMode: boolean;
  showPinyin: boolean;
  revealed: boolean;
  onToggle: () => void;
  className?: string;
}) {
  if (!reciteMode) {
    return (
      <p className={className}>
        <AnnotatedText text={line} showPinyin={showPinyin} />
      </p>
    );
  }

  const { prompt, hidden } = splitReciteClause(line);
  return (
    <p key={lineKey} className={className}>
      {prompt && <AnnotatedText text={prompt} showPinyin={showPinyin} />}
      <button
        type="button"
        onClick={onToggle}
        className={cn(
          "inline cursor-pointer rounded px-1 transition-all duration-300",
          revealed
            ? "bg-paper-highlight/45 text-paper-ink blur-none"
            : "bg-paper-tint/90 text-paper-body/25 blur-[5px] hover:text-paper-ink hover:blur-none",
        )}
      >
        <AnnotatedText text={hidden} showPinyin={showPinyin} />
      </button>
    </p>
  );
}

function PaperIconBtn({
  children,
  onClick,
  title,
  active = false,
  activeClass,
  className,
}: {
  children: React.ReactNode;
  onClick: () => void;
  title: string;
  active?: boolean;
  activeClass?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className={cn(
        "flex size-7.5 items-center justify-center rounded-full transition-colors",
        active
          ? activeClass ?? "text-paper-accent"
          : "text-paper-ink-muted hover:bg-paper-tint hover:text-paper-ink",
        className,
      )}
    >
      {children}
    </button>
  );
}
