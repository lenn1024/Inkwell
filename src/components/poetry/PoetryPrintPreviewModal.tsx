"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  AlignCenter,
  AlignVerticalJustifyStart,
  Printer,
  X,
} from "lucide-react";
import type { PoetryLayout, PoetryWorkRow } from "@/lib/poetry-core";
import {
  buildPoetryPrintHtml,
  PAPER_META,
  type PoetryPrintOptions,
  type PrintFontScale,
  type PrintPaperSize,
  type PrintPaperTone,
} from "./print-document";
import { cn } from "@/lib/utils";

/**
 * 收集当前页面已加载的 @font-face 规则与 Noto Serif SC 字体变量，
 * 注入打印预览 iframe，保证预览与打印/导出 PDF 均使用完全一致的典雅宋体。
 */
function collectPageFontInfo(): { fontFaceCss: string; serifFamily: string } {
  if (typeof window === "undefined") return { fontFaceCss: "", serifFamily: "" };
  const serifFamily =
    window.getComputedStyle(document.documentElement).getPropertyValue("--font-noto-serif-sc").trim() || "";

  const rules: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const cssRules = sheet.cssRules;
      if (!cssRules) continue;
      for (const rule of Array.from(cssRules)) {
        if (rule instanceof CSSFontFaceRule) {
          rules.push(rule.cssText);
        }
      }
    } catch {
      /* 跨域样式表跳过 */
    }
  }
  return {
    fontFaceCss: rules.length > 0 ? `<style>${rules.join("\n")}</style>` : "",
    serifFamily,
  };
}

export function PoetryPrintPreviewModal({
  open,
  onOpenChange,
  work,
  initialLayout,
  initialShowPinyin,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  work: PoetryWorkRow;
  initialLayout: PoetryLayout;
  initialShowPinyin: boolean;
}) {
  const iframeRef = React.useRef<HTMLIFrameElement | null>(null);
  const [paper, setPaper] = React.useState<PrintPaperSize>("a4-portrait");
  const [layout, setLayout] = React.useState<PoetryLayout>(initialLayout);
  const [paperTone, setPaperTone] = React.useState<PrintPaperTone>("white");
  const [showPinyin, setShowPinyin] = React.useState(initialShowPinyin);
  const [includeNotes, setIncludeNotes] = React.useState(true);
  const [showBorder, setShowBorder] = React.useState(true);
  const [fontScale, setFontScale] = React.useState<PrintFontScale>("md");
  const [fontInfo, setFontInfo] = React.useState<{ fontFaceCss: string; serifFamily: string }>({
    fontFaceCss: "",
    serifFamily: "",
  });

  // 每次打开同步当前展卷的横竖排与注音开关，并采集已加载字体
  React.useEffect(() => {
    if (!open) return;
    setLayout(initialLayout);
    setShowPinyin(initialShowPinyin);
    setFontInfo(collectPageFontInfo());
  }, [initialLayout, initialShowPinyin, open]);

  const options = React.useMemo<PoetryPrintOptions>(
    () => ({
      paper,
      layout,
      paperTone,
      showPinyin,
      includeNotes,
      showBorder,
      fontScale,
      serifFontFamily: fontInfo.serifFamily,
    }),
    [fontInfo.serifFamily, fontScale, includeNotes, layout, paper, paperTone, showBorder, showPinyin],
  );

  const html = React.useMemo(
    () => buildPoetryPrintHtml(work, options, fontInfo.fontFaceCss),
    [fontInfo.fontFaceCss, options, work],
  );

  function handlePrint() {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.focus();
    win.print();
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 animate-fade-in bg-black/65 backdrop-blur-[4px]" />
        <Dialog.Content
          aria-label="诗词歌赋打印预览"
          className="fixed inset-4 z-50 mx-auto flex max-w-[1200px] animate-panel-in flex-col overflow-hidden rounded-[20px] border border-hairline-strong bg-surface-3 outline-none sm:inset-6"
          style={{
            boxShadow: "var(--tl-shadow-overlay), inset 0 1px 0 var(--tl-overlay-highlight)",
          }}
        >
          {/* 顶栏 */}
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-hairline px-5 py-3.5">
            <div className="flex items-center gap-2.5">
              <span className="flex size-8 items-center justify-center rounded-lg bg-[#b83b2a]/14 text-[#b83b2a]">
                <Printer size={16} strokeWidth={1.85} />
              </span>
              <div>
                <Dialog.Title className="font-serif text-[15.5px] font-semibold text-ink">
                  打印预览 · 《{work.title}》
                </Dialog.Title>
                <p className="text-[11.5px] text-ink-tertiary">
                  所见即所得 · 在系统打印窗口中可直接打印或选择「存储为 PDF」
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrint}
                className="flex h-9 items-center gap-1.5 rounded-full bg-[#b83b2a] px-4 text-[13px] font-medium text-[#fdf7f2] shadow-[0_6px_18px_-5px_rgba(184,59,42,0.55)] transition-all hover:bg-[#a23223] active:scale-[0.985]"
              >
                <Printer size={14.5} strokeWidth={1.9} />
                立即打印 / 存为 PDF
              </button>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="关闭打印预览"
                  className="flex size-8 items-center justify-center rounded-full text-ink-tertiary transition-colors hover:bg-surface-2 hover:text-ink"
                >
                  <X size={16} />
                </button>
              </Dialog.Close>
            </div>
          </div>

          {/* 主体：左侧版式参数 + 右侧真实纸张预览画布 */}
          <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[276px_minmax(0,1fr)]">
            {/* 左侧参数控制面板 */}
            <aside className="flex flex-col gap-4 overflow-y-auto border-b border-hairline bg-surface/65 p-4 lg:border-r lg:border-b-0">
              {/* 纸张规格 */}
              <div>
                <p className="mb-2 text-[11.5px] font-semibold tracking-wide text-ink-subtle">纸张版式</p>
                <div className="grid grid-cols-3 gap-1.5 lg:grid-cols-1">
                  {(Object.keys(PAPER_META) as PrintPaperSize[]).map((key) => {
                    const meta = PAPER_META[key];
                    const active = paper === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setPaper(key)}
                        className={cn(
                          "flex items-center justify-between rounded-xl border px-3 py-2 text-left text-[12.5px] transition-all",
                          active
                            ? "border-[#b83b2a]/55 bg-[#b83b2a]/10 font-medium text-ink"
                            : "border-hairline bg-surface-2/50 text-ink-subtle hover:border-hairline-strong hover:text-ink",
                        )}
                      >
                        <span>{meta.label}</span>
                        <span className="hidden font-mono text-[10.5px] text-ink-tertiary lg:inline">
                          {meta.widthMm}×{meta.heightMm}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 排式 */}
              <div>
                <p className="mb-2 text-[11.5px] font-semibold tracking-wide text-ink-subtle">卷面排式</p>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setLayout("horizontal")}
                    className={cn(
                      "flex h-9 items-center justify-center gap-1.5 rounded-xl border text-[12px] font-medium transition-all",
                      layout === "horizontal"
                        ? "border-[#b83b2a]/55 bg-[#b83b2a]/10 text-ink"
                        : "border-hairline bg-surface-2/50 text-ink-subtle hover:text-ink",
                    )}
                  >
                    <AlignCenter size={13} />
                    横排雅读
                  </button>
                  <button
                    type="button"
                    onClick={() => setLayout("vertical")}
                    className={cn(
                      "flex h-9 items-center justify-center gap-1.5 rounded-xl border text-[12px] font-medium transition-all",
                      layout === "vertical"
                        ? "border-[#b83b2a]/55 bg-[#b83b2a]/10 text-ink"
                        : "border-hairline bg-surface-2/50 text-ink-subtle hover:text-ink",
                    )}
                  >
                    <AlignVerticalJustifyStart size={13} />
                    竖排古籍
                  </button>
                </div>
              </div>

              {/* 纸面底色 */}
              <div>
                <p className="mb-2 text-[11.5px] font-semibold tracking-wide text-ink-subtle">纸面底色</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: "white", label: "纯净白纸", dot: "#ffffff" },
                      { id: "rice", label: "温润宣纸", dot: "#f6efe0" },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setPaperTone(item.id)}
                      className={cn(
                        "flex h-9 items-center justify-center gap-2 rounded-xl border text-[12px] font-medium transition-all",
                        paperTone === item.id
                          ? "border-[#b83b2a]/55 bg-[#b83b2a]/10 text-ink"
                          : "border-hairline bg-surface-2/50 text-ink-subtle hover:text-ink",
                      )}
                    >
                      <span
                        className="size-3 rounded-full border border-black/20"
                        style={{ background: item.dot }}
                      />
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 字号 */}
              <div>
                <p className="mb-2 text-[11.5px] font-semibold tracking-wide text-ink-subtle">正文字号</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: "sm", label: "精巧" },
                      { id: "md", label: "标准" },
                      { id: "lg", label: "大字" },
                    ] as const
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setFontScale(s.id)}
                      className={cn(
                        "h-8 rounded-xl border text-[12px] font-medium transition-all",
                        fontScale === s.id
                          ? "border-[#b83b2a]/55 bg-[#b83b2a]/10 text-ink"
                          : "border-hairline bg-surface-2/50 text-ink-subtle hover:text-ink",
                      )}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 显示开关 */}
              <div className="space-y-2 border-t border-hairline pt-3">
                <p className="text-[11.5px] font-semibold tracking-wide text-ink-subtle">装帧与附注</p>
                <ToggleRow
                  label="疑难字朱砂注音"
                  checked={showPinyin}
                  onChange={setShowPinyin}
                />
                <ToggleRow
                  label="附印题眼名句与笺注"
                  checked={includeNotes}
                  onChange={setIncludeNotes}
                />
                <ToggleRow
                  label="古籍双线边栏与印章"
                  checked={showBorder}
                  onChange={setShowBorder}
                />
              </div>

              <p className="mt-auto rounded-xl border border-hairline bg-surface-2/50 p-3 text-[11.5px] leading-relaxed text-ink-tertiary">
                提示：竖排长文（如《洛神赋》《滕王阁序》）推荐选择「A4 横向」并勾选「背景图形」以保留温润宣纸底色与朱砂印章。
              </p>
            </aside>

            {/* 右侧真实纸张打印预览 iframe */}
            <div className="relative min-h-[380px] flex-1 bg-[#232220]">
              <iframe
                ref={iframeRef}
                title={`打印预览 - ${work.title}`}
                srcDoc={html}
                className="size-full border-0"
              />
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-1 py-1 text-[12.5px] text-ink-muted hover:text-ink">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 cursor-pointer rounded accent-[#b83b2a]"
      />
    </label>
  );
}
