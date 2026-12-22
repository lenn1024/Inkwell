import type { MarkdownIt } from "markdown-it";
import { delimiterMarkIt } from "./delimiter-mark-it";

/**
 * markdown-it 内联插件：`==高亮==` → <mark data-paper-highlight="true">…</mark>
 *
 * 分隔符配对实现（与内置 ~~删除线~~ 同架构），`==高亮==` 与 `**加粗**`、
 * `++下划线++` 可任意嵌套；未配对的 `==` 保持字面文本。
 */
export function highlightIt(md: MarkdownIt): void {
  delimiterMarkIt(md, {
    name: "paper_highlight",
    marker: 0x3d, // '='
    markup: "==",
    tag: "mark",
    attrs: [["data-paper-highlight", "true"]],
  });
}
